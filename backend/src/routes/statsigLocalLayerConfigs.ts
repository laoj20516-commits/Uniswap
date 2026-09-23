/**
 * Local Statsig layer payloads for `initialize` and `get_layer`.
 * Values align with `packages/uniswap/src/features/gating/experiments.ts` (Layers.SwapPage +
 * {@link SwapPresetsProperties} / {@link PriceUxUpdateProperties}) and swap-page UI fallbacks.
 */

/** Must match `Layers.SwapPage` in `packages/uniswap/src/features/gating/experiments.ts`. */
export const SWAP_PAGE_LAYER_NAME = 'swap-page' as const

/** Default swap-page experiment params (output presets on, input presets off). */
export const SWAP_PAGE_LAYER_DEFAULTS = {
  inputEnabled: false,
  outputEnabled: true,
  updatedPriceUX: false,
} as const

export interface LocalStatsigLayerResponse {
  value: Record<string, unknown>
  name: string
  ruleID: string
  idType?: string
  secondaryExposures: unknown[]
}

export function buildLocalSwapPageLayerResponse(userID?: string): LocalStatsigLayerResponse {
  return {
    name: SWAP_PAGE_LAYER_NAME,
    ruleID: 'local-rule',
    value: { ...SWAP_PAGE_LAYER_DEFAULTS },
    idType: userID ? 'userID' : undefined,
    secondaryExposures: [],
  }
}

export function buildLocalStatsigLayerConfigs(userID?: string): Record<string, LocalStatsigLayerResponse> {
  return {
    [SWAP_PAGE_LAYER_NAME]: buildLocalSwapPageLayerResponse(userID),
  }
}

/** `get_layer` and unknown layers: known layers return defaults; others return empty value (Statsig-shaped). */
export function resolveLocalStatsigLayerResponse(
  layerName: string,
  userID?: string,
): LocalStatsigLayerResponse {
  if (layerName === SWAP_PAGE_LAYER_NAME) {
    return buildLocalSwapPageLayerResponse(userID)
  }
  return {
    name: layerName,
    ruleID: 'local-rule',
    value: {},
    idType: userID ? 'userID' : undefined,
    secondaryExposures: [],
  }
}
