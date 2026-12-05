# Supabase Edge Functions

This project includes server-side functions under `supabase/functions`.

## `send-team-invite`

Sends a team invite email through Resend.

### Required Supabase secrets

Set these in your Supabase project before deploying:

- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL` (recommended: `invites@mail.readyall.org`)

Supabase provides these automatically in Edge Functions runtime:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

### Deploy

```bash
supabase functions deploy send-team-invite
```

### Local serve

```bash
supabase functions serve send-team-invite --env-file ./supabase/.env.local
```

And include at least:

```dotenv
RESEND_API_KEY=...
RESEND_FROM_EMAIL=invites@mail.readyall.org
```

## Admin signup and feedback notifications

`notify-user-signup` and `notify-feedback` are invoked by repository-owned
`pg_net` triggers. Deploy both with gateway JWT verification disabled; each
handler instead requires an exact bearer value from the dedicated
`ADMIN_NOTIFICATION_WEBHOOK_SECRET` Edge Function secret.

Store the same value in Vault under the name
`admin_notification_webhook_secret` before applying the notification migration.
The service-role key remains private to each function and is used only for
canonical database reads and delivery-ledger RPCs; it is never sent by a
database trigger.

The insert triggers first persist a `pending` delivery row, so a missing Vault
secret or failed `pg_net` dispatch remains discoverable and can be replayed.
Each handler claim receives a unique claim token; completion and failure RPCs
require that token so a stale worker cannot overwrite a newer retry attempt.

Required Edge Function secrets:

```dotenv
ADMIN_NOTIFICATION_WEBHOOK_SECRET=...
RESEND_API_KEY=...
ADMIN_NOTIFICATION_EMAIL=samdgammon@gmail.com
RESEND_FROM_EMAIL=notifications@mail.readyall.org
```

### Delivery ledger operations

Find work that was persisted but never dispatched:

```sql
select event_type, source_id, status, attempt_count, created_at
from public.admin_email_deliveries
where status = 'pending'
order by created_at;
```

Replay a pending row by POSTing its normal database-webhook envelope to the
matching function with the dedicated webhook bearer secret. The existing row
is claimed atomically; do not edit its status or claim token by hand.

Controlled production evidence on 2026-09-15: the signup smoke email was
confirmed in the recipient inbox with subject
`New Logbook Companion signup: Sam Gammon`, sender
`admins@mail.readyall.org`, and canonical account fields. Sender configuration
was not changed as part of the reliability hardening.

## Concept2 result webhook

The Concept2 webhook imports individual result adds and edits through the
existing sync worker. It honors the athlete's automatic-sync preference.
Concept2 deletions leave the local history intact. Delivery retries and
signatures are unspecified in the [Concept2 webhook documentation](https://log.concept2.com/developers/documentation/#webhooks).
The receiver returns a retryable HTTP response when the worker fails. App-open
and manual sync remain available for catch-up.

1. Apply the `protect_concept2_webhook_import` migration. It protects the
   verified account binding and commits the workout and power buckets in one
   transaction. Each Concept2 account has one webhook destination, matching
   the existing global uniqueness of imported Concept2 result IDs.
2. Deploy `run-c2-sync-batch` with its existing JWT configuration. It
   records the authenticated Concept2 account ID on the next regular sync for
   each linked athlete. If a test account is unmapped, run one regular sync and
   verify its Concept2 account ID was populated before testing delivery.
3. Set a dedicated `CONCEPT2_WEBHOOK_SECRET` Edge Function secret with 32 random
   bytes encoded as 64 lowercase hex characters. Deploy only `concept2-webhook`
   with gateway JWT verification disabled. Its URL suffix is a credential.
   Keep the full URL out of shared logs, screenshots, and source control.
   Restrict access to request logs. Rotate the secret and update the portal
   URL together if the credential is shared inadvertently.
4. In the Concept2 developer portal for the matching OAuth client, enter
   `https://<project-ref>.supabase.co/functions/v1/concept2-webhook/<secret>`.
   The worker fetches the result using the linked athlete's OAuth connection
   and verifies the returned result and owner IDs before writing the workout.
5. Close the app and upload a test result to Concept2. Confirm the webhook job
   completed and its workout row exists before opening the app again. Edit the
   result and confirm the same row updates while preserving local notes,
   manual RWN, and template links. A POST with a wrong secret should return
   401. Monitor `c2_sync_jobs` rows whose metadata trigger is
   `concept2-webhook` for failed or stalled imports.

Clearing the webhook URL in the Concept2 portal disables future push imports.
