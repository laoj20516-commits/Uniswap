/**
 * Router preference persisted on the user slice and used in quote routing.
 * Lives in a dedicated module so `state/user/reducer` (and Cypress) do not import the full `state/routing/types` graph.
 */

/** Used internally for token → USDC display pricing; not a persisted user preference value. */
export const INTERNAL_ROUTER_PREFERENCE_PRICE = 'price' as const

export enum RouterPreference {
  X = 'uniswapx',
  API = 'api',
}
