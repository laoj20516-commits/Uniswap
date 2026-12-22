# SyncNode V2.5 — Integration Core (isolated starter)

This is a **new isolated core**, not a modification of the user's existing repository. Existing repository source was not available. Reference implementation only; not production ready.

## Run

```bash
node --version
npm test
npm run demo
```

## What is implemented

- Deterministic plan hash and strict approval equality check.
- Expiry, network, identity and permission-ID gates.
- Injected signer, broadcaster and receipt-reader interfaces.
- Dry-run by default, JSON evidence events, unit tests with mocks.

## Not implemented / not verified

- Real TronLink adapter, local backup recovery, vault, multisig, TronWeb transaction builder, Nile RPC calls, live signer, account permission update, Android device test, real txID.
- A successful mocked receipt is NOT a Nile receipt.

## Integration next steps

1. Supply current `packages/sync-node-tron` source (zip, excluding `.env`, secrets, keys, node_modules).
2. Inventory existing implementations and adapt these interfaces rather than replacing tested code.
3. Add TRON-specific transaction decoding, account permission comparison, on-chain permission ID and operation checks.
4. Run local integration tests against Nile RPC read-only endpoints.
5. Execute live transactions only after separately confirming exact plan and signer authority; collect actual txID, receipt and permission readback.

## Design notes

A browser button is a workflow trigger; actual signatures are produced by the authorized signer. Do not send recovered private keys to the HTTPS relay. Owner/Active permission updates should be separate approved plan types with complete before/after permission comparison.

## V2.5 interface merge (2026-11-06)

`src/integration/activation.js` adds `activateIndependentSigner(request, approval, services)` and `createWorkflowAdapters(...)` to connect the existing `src/core.js` workflow to external TRON integrations. The activation state becomes `STANDING_ACTIVE` **only** after a verified permission-update receipt, on-chain readback, and authorized signer execution verification.

Adapters are dependency-injected: `permissions`, `policy`, `ownerSigner`, `executor`, `receipts`, `signer`. No keys or wallet backups are stored or transmitted. The `targetHash` binds the complete permission target to the approval. Integrators must implement canonical permission comparisons, actual chain ID checks, owner signature verification, TRON receipt finality, and a safe Nile signer proof in the real application. Do not treat the mock tests as Nile evidence.

**Integration into existing monorepo:** copy `src/integration/activation.js` and `src/core.js` into a suitable `packages/sync-node-tron` integration package (or adapt ESM imports to its TypeScript module system). Implement the above adapters using the existing TronWeb/provider and permission reader. Preserve the current Owner/Witness/Active permissions when preparing a complete permission update. Do not automatically submit any permission update until the exact target configuration has been separately approved by the current Owner authority.

**Current status:** integration interfaces and mock tests are implemented. Original monorepo source and live Nile credentials/transaction receipts were not available, so no merge into the original source tree or Nile broadcast has been performed.
