# Production web and mobile cutover

Use `main` as the release source for the web app, signed mobile binaries, and mobile web updates. Serve production web and OTA from the existing app Vercel project. The signed iOS binary still goes through App Store Connect and TestFlight. Keep the current app identity and the pinned update hostname so existing installations can reach a compatible update.

Concept2 production write-scope approval has been reported. Before activation, record the approved production client and scope without storing credentials in this repository. The approval enables work on the production connection and publisher. The first live write is a separate release check.

## 1. Integrate the source

- Start from production `main` at `2aca454` and integrate the reviewed mobile source from `staging` at `0ce565f`. The branches had 226 staging-only and 35 main-only commits. Preserve current production coaching, session-scoped background sync, webhook ingestion, and the owner-scoped publication preview.
- Build and verify web and iOS from the same commit. The iOS archive must identify the exact `main` workflow commit as its source, and the TestFlight uploader must verify that source, IPA digest, bundle ID and build number.
- The integration candidate still uses Concept2 Development on native. Keep that capability available for controlled conformance testing. Production web and mobile credentials and write behavior change in steps 3 and 4.
- Reconcile the 16 migration files introduced by the integration against live Supabase before applying any migrations. Live catalog queries found the development auth/results/publication tables, the published-workout edit guard, account deletion and `workout_logs.is_benchmark`. The exact repository versions for initial development auth/results, the published-result guard, PM5 projection fixtures, account deletion, and the benchmark column were absent from the live migration ledger. Account deletion and the benchmark column have live entries under different versions. Compare definitions and record the mapping before deciding whether a migration is missing.
- Verify production web, mobile and archive checks locally. Before merging, keep the standalone OTA project's automatic deployment from replacing the current offer with the candidate's halted manifest. Check live schema and require signed-in preview checks of login, workout history, import and manual save before promoting the web build.

## 2. Serve OTA from the production app project

- Serve the Capgo offer route and immutable bundle URLs from the root app deployment. Keep `updates.logbook.readyall.org` as an alias to the same project once the routes are verified. Preserve routing priority so OTA requests never receive the SPA fallback and the app's existing APIs continue to work.
- Reuse the current offer validation, signing keypair, version and compatibility rules. Publish an immutable signed bundle once for a reviewed commit. Store its bytes and manifest so ordinary web redeploys neither re-sign a released version nor drop a bundle in flight. Keep the signing key in the release environment.
- The live standalone endpoint still offers `1.0.0-beta.5`. Preserve that artifact and release history through the hostname move. Use a new release version and a distinct native compatibility version when the production-configured app is ready, so an archived development bundle cannot replace its JavaScript.
- Test a compatible offer, a blocked incompatible shell, download and checksum verification, installed activation, and rollback on an internal device. Move the alias and retire the standalone deployment path after these checks.

## 3. Connect production Concept2

- Implement server-side production OAuth for both web and mobile using the reviewed development callback and state patterns. Keep credentials on the server, bind the authorization to the signed-in athlete and the originating flow, and register the production HTTPS callback with Concept2. Use the native app-return bridge for the iPhone.
- Preserve existing production connections and sync. Verify account identity, token refresh/revocation, read access and the scope upgrade to `results:write`. Prompt for reauthorization where needed. Coordinate refresh between the publisher and the background importer so a rotating token is never overwritten by a stale worker.
- Switch the production web and native build to this server-owned flow only after their signed-in checks pass. Then remove client-side production credentials from delivery and coordinate any required credential rotation.

## 4. Publish and verify one production workout

- Reuse `preview-c2-publication` and the shared completed-workout mapper. Back up and audit the active legacy `publish-to-c2` function before replacing it. The development workflow is the reference for durable claim, confirmation, error handling and read-back.
- Add a production claim tied to the confirmed workout version and linked account. Record the exact provider result ID and reconcile it to the original LC workout, including when the webhook arrives first. Preserve the LC UUID and measured workout data. Hold uncertain outcomes for review so a timeout cannot trigger another POST.
- Expose explicit confirmation on an owned saved workout after preview. Use the internal release to authorize and publish one private completed RowErg result. Require the provider result ID, exact-ID read-back, the original LC workout ID, and a repeat sync that leaves one workout. Check current web import and mobile login again before expanding availability.
- Keep a server-side write disable path, retain the prior function and OTA artifact, and roll back app behavior without deleting a result already accepted by Concept2.
