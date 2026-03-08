import { ArrakisHook, HooksLookup, Pool } from '../types/schema'

/**
 * Link Pool to ArrakisHook and/or EulerSwapHook when pool.hooks matches.
 * Call before pool.save() whenever a Pool is created or updated.
 * Does not save - caller must call pool.save() after.
 */
export function linkPoolToHooks(pool: Pool): void {
  const hooksAddress = pool.hooks

  // ArrakisHook: id = hook address, direct match
  const arrakisHook = ArrakisHook.load(hooksAddress)
  if (arrakisHook != null) {
    pool.arrakisHook = hooksAddress
  } else {
    pool.arrakisHook = null
  }

  // EulerSwapHook: lookup by hooks address (EulerSwapHook uses composite id)
  const hooksLookup = HooksLookup.load(hooksAddress)
  if (hooksLookup != null) {
    pool.eulerSwapHook = hooksLookup.eulerSwapHook
  } else {
    pool.eulerSwapHook = null
  }
}
