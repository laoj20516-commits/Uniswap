import {
  Layers,
  PriceUxUpdateProperties,
  SwapPresetsProperties,
} from 'uniswap/src/features/gating/experiments'

export interface InitializeRequest {
  user?: {
    userID?: string
    customIDs?: {
      address?: string
    }
    statsigEnvironment?: {
      tier?: string
    }
  }
  hash?: string
  deltasResponseRequested?: boolean
}

interface CheckGateResponse {
  name: string
  value: boolean
  rule_id: string
}

interface DynamicConfigResponse {
  value: Record<string, unknown>
  name: string
  ruleID: string
  secondaryExposures: unknown[]
}

interface LayerConfigResponse {
  value: Record<string, unknown>
  name: string
  ruleID: string
  secondaryExposures: unknown[]
}

interface InitializeResponse {
  feature_gates: Record<string, CheckGateResponse>
  dynamic_configs: Record<string, DynamicConfigResponse>
  layer_configs: Record<string, LayerConfigResponse>
  has_updates: boolean
  time: number
}

/**
 * Lightweight local initialize payload for web test network stubs.
 * Layer defaults mirror {@link CurrencyInputPanel} experiment fallbacks so swap-page
 * gates resolve synchronously in Jest (output presets enabled, input presets disabled).
 */
export function buildLocalStatsigInitializeResponse(_body: InitializeRequest): InitializeResponse {
  return {
    feature_gates: {},
    dynamic_configs: {},
    layer_configs: {
      [Layers.SwapPage]: {
        name: Layers.SwapPage,
        ruleID: 'local-rule',
        value: {
          [SwapPresetsProperties.InputEnabled]: false,
          [SwapPresetsProperties.OutputEnabled]: true,
          [PriceUxUpdateProperties.UpdatedPriceUX]: false,
        },
        secondaryExposures: [],
      },
    },
    has_updates: true,
    time: Math.floor(Date.now() / 1000),
  }
}
