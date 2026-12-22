# Logbook Companion OTA delivery

This directory is the self-hosted Capgo-compatible update service for the LC mobile app. It follows the proven `scheduleboardv2/updates` deployment shape, with stricter trust and compatibility gates.

## Safety defaults

- `release.config.json` is committed with `enabled: false`. A normal build serves `channel_halted` and cannot update a device; `npm run updates:smoke:halted` proves the generated endpoint returns no bundle URL.
- New native shells pin `https://updates.training.readyall.org/updates/beta` and embed `.capgo_key_v2.pub`. Existing shells still check `https://updates.logbook.readyall.org/updates/beta`.
- Enabled releases require the ignored RSA private key through `OTA_PRIVATE_KEY_BASE64` or `OTA_PRIVATE_KEY_FILE`.
- Capgo v2 encryption authenticates the original bundle checksum with the private key and encrypts the bundle. The native plugin uses the embedded public key to reject altered or unsigned bundles.
- Bundles use immutable URLs: `/releases/<channel>/<version>/bundle.zip`.
- The endpoint rejects the wrong app ID, channel, platform, native version, build type, emulator, malformed current version, replay, downgrade, mutable URL, or missing authentication fields.
- The plugin uses `autoUpdate: "onlyDownload"`. In beta, Diagnostics reconciles verified downloaded bundles and installs one explicitly with `CapacitorUpdater.set()` only when no PM5 row or unsaved/ingesting capture is active. Do not queue from an iOS background callback.
- `notifyAppReady()` runs before network initialization. A bundle that cannot start JavaScript before the timeout rolls back natively.

## Trust key

- Public key: `.capgo_key_v2.pub` (committed; not secret).
- Private key: `.capgo_key_v2` (ignored, mode `600`; never print or commit).
- Public-key SHA-256 fingerprint: `ecdfe83ab9deee3bb0c74af3bc2bceeca90a5495f7a5e910f857a8fad7e36b97`.
- Rotating this key requires a new App Store/TestFlight native shell before bundles signed by the new key can be offered.

Keep the private key in the signing environment. Keep a second encrypted operator backup outside the repository; hosted environment variables are not a recoverable backup.

## Local checks

The channel remains halted unless explicitly forced:

```bash
npm run updates:test
npm run updates:build
```

Exercise and verify the enabled path locally without changing the committed halt switch:

```bash
OTA_FORCE_BUILD=true OTA_PRIVATE_KEY_FILE=.capgo_key_v2 npm run updates:build
npm run updates:verify
npm run updates:smoke
```

`updates:verify` independently checks the encrypted bundle SHA-256 and recovers the authenticated plaintext checksum with the committed public key. `updates:smoke` exercises the built API and proves a compatible shell receives the authenticated immutable offer while an incompatible shell receives no URL. Tests also prove rejection of changed bundle bytes and forged checksum authentication.

## Production app deployment

The root web build verifies and stages the signed archives in `updates/releases/beta/` under `dist/releases/beta/`. The app serves `/updates/beta` through `api/updates.mjs`. The standalone project uses the same archives and active version during the domain transition. Ordinary web builds require only the committed public key.

The active version is selected in `updates/active-release.json`. The signing configuration in `updates/release.config.json` only controls generation of a candidate. Set the active version to null to halt new offers while preserving downloads in progress.

## Publishing a beta update

1. Select the reviewed source commit. Bump the candidate version and sequence, check native compatibility, and build the signed candidate once using the local checks above.
2. Verify the candidate and copy its version directory from `updates/dist/releases/beta/` to a **new** directory under `updates/releases/beta/`. Keep previously published versions immutable.
3. Set the active beta version to the new folder name. Run `npm run build` and `npm run updates:smoke:web` to check the web output and root handler. Review the commit, checksum, compatibility and version before deploying.
4. Check the live offer and download on the pinned domain. On an idle TestFlight device, use Diagnostics to check, install, and verify the active version and build SHA after restart.

## OTA hostname cutover

Both hosts serve the update project during the rollout. New signed bundles use `https://updates.training.readyall.org`. Published bundles keep their recorded URLs, including the active `1.0.0-beta.5` bundle on `https://updates.logbook.readyall.org`.

1. Archive and install the branded native build with the new endpoint. Check Diagnostics on an existing build and the upgraded build to verify which endpoint each uses.
2. Build a branded bundle with a new version and release sequence. After promotion, verify that both endpoints offer that approved bundle. On an existing device and an upgraded device, download and install it from Diagnostics and verify the active bundle version and build SHA after restart.
3. Retire the old hostname only when no supported native build needs the old check endpoint and the active release and supported rollback paths no longer depend on old-host downloads. Preserve published artifacts at their existing URLs for as long as they are supported.

## Halting and rollback

### Immediate halt

Set `"beta": null` in `updates/active-release.json` and deploy. New checks receive `channel_halted`; already downloaded but unscheduled bundles remain inactive until LC safely schedules them. If a bundle must never activate, publish a corrective higher version promptly.

### Automatic boot-failure rollback

If the new bundle cannot execute `notifyAppReady()` before `appReadyTimeout`, the native updater marks it failed and restores the prior bundle/builtin assets. Test this with an internal canary bundle that fails before app startup acknowledgment.

### Operator rollback

Do not point the endpoint at a lower or reused version; replay/downgrade protection will reject it. Build the known-good commit as a **new higher semver and release sequence**, verify it, and deploy it as the current beta offer.

## Store boundary

OTA can change JavaScript/CSS/static assets only. Changes to Capacitor plugins, entitlements, permissions, native configuration, native dependencies, or the embedded public key require a new signed App Store/TestFlight binary.
