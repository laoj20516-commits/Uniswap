/**
 * viem `call()` dynamically imports `utils/ccip` in its catch block (CCIP-read / revert handling).
 * When that runs for the first time after React Query cancellation or Jest teardown, loaders can throw
 * "import after environment torn down". Preloading ties CCIP into the static module graph for ENS flows.
 *
 * @see https://github.com/wevm/viem/blob/main/src/actions/public/call.ts (catch → import('../utils/ccip.js'))
 */
import { offchainLookupSignature } from 'viem/utils'

/** Exported so the binding is not dropped under `sideEffects: false` bundling. */
export const VIEM_CCIP_PRELOAD_FOR_ENS = offchainLookupSignature
