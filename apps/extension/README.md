# Uniswap Extension

## Developer Quickstart

### Running the extension locally

To run the extension, run the following from the top level of the monorepo:

```bash
yarn
yarn extension start
```

### Environment variables

You need to get the environment variables from 1password in order to get full functionality. Run the command `yarn extension env:local:download` to copy them to your root folder.

### Loading the extension into Chrome

1. Go to **chrome://extensions**
2. At the top right, turn on **Developer mode**
3. Click **Load unpacked**
4. Find and select the extension folder (apps/extension/dev)

## Local Passkey import (Extension ↔ localhost Web ↔ EW stub)

### Playwright `--load-extension` (automated)

From `apps/web` with a warm stack:

```bash
yarn playwright:e2e:stack:start   # terminal 1 — wait until frontend ready
yarn playwright:test:extension-passkey   # terminal 2 — ensure-dev + headed chromium-extension
```

This loads `apps/extension/dev`, discovers the Extension ID from the service worker, seeds a passkey via Web CreateWallet, then drives onboarding → popup Sign In → `ExportSeedPhrase`.

### Manual smoke

1. Start the local stack (Web `:3000` + backend stub), e.g. `yarn playwright:e2e:stack:start` from `apps/web`, or your usual CRA + backend.
2. On Web, complete **CreateWallet** once (Get started / passkey signup) so the stub store has a credential.
3. Build/load the unpacked Extension (`yarn extension start` or `yarn playwright:extension:ensure-dev` → load `apps/extension/dev`).
4. In Extension onboarding → Import with Passkey → popup should open `http://localhost:3000/auth/passkey/extension?request_id=…`.
5. Sign in with the same passkey; Extension receives the credential and runs `ExportSeedPhrase` against the local stub.

**Windows unpacked ID:** Chrome may assign an ID other than `TRUSTED_CHROME_EXTENSION_IDS.local` (`ceofpnbcmdjbibjjdniemjemmgaibeih`). Override via Feature Flag / gating `externally_connectable_extension.extensionId`, URL `?extensionIdOverride=<id>`, or add `chrome-extension://<your-id>` to `BACKEND_CORS_EXTRA_ORIGINS`. Absolute-path local builds that pin `ceofpnb…` (or the Windows path ID documented below) stay aligned with defaults. Non-prod backend CORS also allows any `chrome-extension://` origin for unpacked drift.

## Running the extension locally with an absolute path (for testing scantastic)

### Local stub closed loop (`SCANTASTIC_LOCAL_STUB=true`, default in `.env.defaults`)

Backend implements the full production protocol locally (`/uuid` → `/blob` → `/otp-state` → `/otp`). Unpacked Extension ID drift is fine — no absolute-path build required.

1. Restart backend (`yarn dev`) and confirm log: `Scantastic local stub registered at /v2/scantastic`.
2. Extension onboarding → **Import wallet from the app** → QR appears.
3. Mobile must hit the **same** backend process:
   - **Android emulator:** set `SCANTASTIC_API_URL_OVERRIDE=http://10.0.2.2:4000/v2/scantastic` (or `BACKEND_BASE_URL=http://10.0.2.2:4000`) in the mobile env used at bundle time.
   - **Physical device (same Wi‑Fi):** use `http://<LAN-IP>:4000/v2/scantastic` — backend startup logs include `lanHints`.
4. Scan QR → confirm sync → enter the 6-character OTP in the Extension → wallet import completes; mobile sees redeemed.

`SCANTASTIC_ENFORCE_IP_MATCH` defaults to `false` so emulator vs Extension source IPs do not false-trigger the production-style 401 IP mismatch.

### Upstream scantastic gateway (`SCANTASTIC_LOCAL_STUB=false`)

Our scantastic API requires a consistent origin header so the build must be loaded from an absolute path. This works because Chrome generates a consistent ID for the extension based on the path it was loaded from.

To run the extension, run the following from the top level of the monorepo:

Mac:

```bash
yarn
yarn extension start:absolute
```

Windows:

```bash
yarn
yarn extension start:absolute:windows
```

1. Go to **chrome://extensions**
2. At the top right, turn on **Developer mode**
3. Click **Load unpacked**
4. Find and select the extension folder with an absolute path (`/Users/Shared/stretch` on Mac and `C:/ProgramData/stretch` on Windows)
5. Your chrome extension url should be `chrome-extension://ceofpnbcmdjbibjjdniemjemmgaibeih` on Mac and `chrome-extension://ffogefanhjekjafbpofianlhkonejcoe` on Windows. The backend allows this origin and the ID will be consistently generated based off an absolute path that is consistent on all machines.

## Migrations

We use `redux-persist` to persist the Redux state between user sessions. Most of this state is shared between the mobile app and the extension. Please review the [Wallet Migrations README](../../packages/wallet/src/state//README.md) for details on how to write migrations when you add or remove anything from the Redux state structure.
