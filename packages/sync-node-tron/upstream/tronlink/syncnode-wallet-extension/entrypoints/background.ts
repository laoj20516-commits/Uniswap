import {BROADCAST_ENABLED, REAL_WALLET_V3_IMPORT_ALLOWED} from '../src/lib/modes'

export default defineBackground(() => {
  // Do not import @tronlink/core here — SW would pull a multi‑MB crypto bundle and
  // stall extension registration under Playwright. Probe stays optional / Node-side.
  console.info(
    `[SyncNode Wallet] background ready · MOCK default · broadcast=${BROADCAST_ENABLED} · importAllowed=${REAL_WALLET_V3_IMPORT_ALLOWED} · not TronLink · TL02 not bundled in SW`,
  )
})
