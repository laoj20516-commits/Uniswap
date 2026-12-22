# V2.5 explicit Owner migration (dynamic Owner)

Implemented in the existing four-part architecture; no second production Vault. Two **independent intakes** deliver the same Windows DROP dual files, then one Worker / Vault core.

**Runtime link:** iPhone **Safari PWA** ↔ Windows uses the existing **V2.4 HTTPS relay + QR pairing** (cross-network). USB is not a runtime channel. **Zero IPA**. Keystore end-to-end encryption is **ECDH deposit** to V2.5 (not the relay’s DeviceApproval path).

**Owner rule (frozen):** SyncNode is a multi-wallet dynamic system. **No built-in default Owner.** Any wallet requires an independent, explicit holder/admin designation before initialization.

## Dual intake (baseline)

| Entry | Environment | Official export | SyncNode receive | Audit `intakeSource` |
| --- | --- | --- | --- | --- |
| **A** | Windows Chrome TronLink extension | Export V3 Keystore file | Local accept → DROP (`--owner` required) | `LOCAL_EXTENSION` |
| **B** | iPhone TronLink + Safari PWA | Copy → Safari paste | Safari PWA ECDH deposit (Owner from `v24DeviceOwners`) | `IOS_TRONLINK` |

Both require official V3 Keystore. **Do not** treat TronLink LevelDB / IndexedDB / extension profile DB as a backup interface.

## Connection map (entry B)

| Hop | Channel | Purpose |
| --- | --- | --- |
| QR `{origin, code, workflowOrigin}` | Camera | Public Funnel path-routes `/enroll`/`/device`→V2.4, `/api`/`/workflow`→V2.5 |
| Pair / DeviceApproval poll | V2.4 HTTPS relay | Device P-256 identity; plan approval |
| `POST /api/owner-backup/target` | Device-signed | Safari fetches bound Owner (no client hardcode) |
| Deposit session/commit | V2.5 via Funnel `/api` + ECDH | Encrypted V3 + password → dual files |
| InitializeOnly | V2.5 + DeviceApproval + PASSWORD_V1（无 Passkey） | Decrypt, `deriveAddress(P)==plan Owner`, Vault READY；之后显式 V3 密码解锁 |

Optional config pin: `migrationOwner` in `V25_CONFIG` (explicit only). If omitted, Deposit resolves Owner from the device’s single `v24DeviceOwners` binding; Migration uses the holder session / approved plan Owner.

## User flows

### A — Windows local extension

1. TronLink Chrome extension: official Keystore export to a JSON file (not DB copy).
2. `accept-local-extension-backup.mjs … --owner <explicit>` — **owner flag required**, no default.
3. Sidecar records `intakeSource=LOCAL_EXTENSION`.
4. Continue InitializeOnly on `/workflow/` (DeviceApproval + 托管同意；无 Passkey；DROP 密码封存 PASSWORD_V1)。

### B — iPhone TronLink (HTTPS, no USB)

0. Safari opens Funnel `/pwa/` (Add to Home Screen optional).
1. Start V2.4 + V2.5; Funnel path-split.
2. `relay-pairing.mjs qr` → Safari PWA scans → WebCrypto P-256 enroll.
3. Admin/holder binds `v24DeviceOwners[deviceId] = [<this Owner>]` (exactly one when unpinned).
4. Safari calls `/api/owner-backup/target` → shows bound Owner → paste V3 → confirm → ECDH deposit.
5. Windows `/workflow/` holder session + InitializeOnly → DeviceApproval → PASSWORD_V1 Vault READY → 显式 V3 Keystore 密码解锁（15m）(no broadcast).

## Forbidden

| Item | Rule |
| --- | --- |
| Client hardcoded Owner | Deleted |
| Server default Owner | Deleted |
| Auto-bind to a fixed wallet | Deleted |
| Test/config silent fallback to a fixed wallet | Forbidden |
| Missing Owner configuration | Refuse initialization |
| Owner change | Re-authorize and re-verify |

## API / modules

- Shared writer: `owner-backup-writer.mjs` (`writeAuthorizedDualFiles`)
- Intake ids: `owner-backup-intake.mjs`
- Entry B: `POST /api/owner-backup/target|deposit/session|commit` (`owner-backup-deposit.mjs`)
- Pairing QR: `pairing-qr.mjs` / `relay-pairing.mjs`
- Migration / Vault: plan Owner is authoritative for Worker + KeyVault

## Validation

Connectivity: `node --test test/pwa-safari-onboarding.test.mjs test/pair-deposit-connectivity.test.mjs` in `packages/syncnode-v2.4`. Deposit unit tests must pass an **explicit** Owner fixture — never rely on a product default.
