# Production web and mobile cutover

Use `main` as the release source for the web app, signed mobile binaries, and mobile web updates. Serve production web and OTA from the existing app Vercel project. The signed iOS binary still goes through App Store Connect and TestFlight. Keep the current app identity and the pinned update hostname so existing installations can reach a compatible update.

Concept2 production write-scope approval has been reported. Before activation, record the approved production client and scope without storing credentials in this repository. The approval enables work on the production connection and publisher. The first live write is a separate release check.

## 1. Integrate the source

- Start from production `main` at `2aca454` and integrate the reviewed mobile source from `staging` at `0ce565f`. The branches had 226 staging-only and 35 main-only commits. Preserve current production coaching, session-scoped background sync, webhook ingestion, and the owner-scoped publication preview.
- Build and verify web and iOS from the same commit. The iOS archive must identify the exact `main` workflow commit as its source, and the TestFlight uploader must verify that source, IPA digest, bundle ID and build number.
- The integration candidate still uses Concept2 Development on native. Keep that capability available for controlled conformance testing. Production web and mobile credentials and write behavior change in steps 3 and 4.
- Supabase MCP showed 10 of the 16 incoming migration versions in the ledger. The integration now uses the recorded versions for account deletion (`20260923143845`) and the benchmark flag (`20260923182529`). The live personal-record foreign key already clears workout references on deletion.
- Four historical versions still lack ledger entries. The initial development auth and results tables exist. Later migrations superseded their functions. The published-result guard and PM5 fixture and publication function bodies match the live catalog after whitespace normalization. Live RLS and grants restrict the auth, results and fixture tables to backend access. The fixture constraint includes all three PM5 names and the manual edit trigger is enabled with the expected predicate. Reconcile the four versions in migration history separately. Replaying the historical DDL could replace newer functions.
- Run signed-in checks for login, workout history, import and manual save before promoting the web build.

## 2. Serve OTA from the production app project

- Serve the Capgo offer route and immutable bundle URLs from the root app deployment. Keep `updates.logbook.readyall.org` as an alias to the same project once the routes are verified. Preserve routing priority so OTA requests never receive the SPA fallback and the app's existing APIs continue to work.
- Reuse the current offer validation, signing keypair, version and compatibility rules. Publish an immutable signed bundle once for a reviewed commit. Store its bytes and manifest so ordinary web redeploys neither re-sign a released version nor drop a bundle in flight. Keep the signing key in the release environment.
- The app build and standalone build now stage the verified archive from the same release directory. The live standalone endpoint still offers `1.0.0-beta.5`. Preserve that artifact and release history through the hostname move. Use a new release version and a distinct native compatibility version when the production-configured app is ready, so an archived development bundle cannot replace its JavaScript.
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
