/**
 * TL02 bridge metadata for UI — does NOT import @tronlink/core into the popup bundle.
 * Heavy core probing stays in background (see entrypoints/background.ts).
 */
import {BROADCAST_ENABLED, REAL_WALLET_V3_IMPORT_ALLOWED} from './modes'

export type CoreBridgeStatus =
  | {ok: true; packageName: string; note: string}
  | {ok: false; reason: string}

export function describeTl02ForUi(): CoreBridgeStatus {
  return {
    ok: true,
    packageName: '@tronlink/core',
    note: `TL02 linked via file:../tronlink-extension-core (Apache-2.0). Broadcast=${BROADCAST_ENABLED}; importAllowed=${REAL_WALLET_V3_IMPORT_ALLOWED}. Popup does not load core WASM/crypto bundle.`,
  }
}

/** Real signing path is intentionally not exposed until product gates flip. */
export function refuseProductionSign(): never {
  throw new Error(
    'Production sign refused: frontend cannot substitute holder approval / DeviceApproval. FINAL_RELEASE BLOCKED.',
  )
}
