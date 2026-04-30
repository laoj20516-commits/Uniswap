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

interface InitializeResponse {
  feature_gates: Record<string, CheckGateResponse>
  dynamic_configs: Record<string, DynamicConfigResponse>
  layer_configs: Record<string, unknown>
  has_updates: boolean
  time: number
}

/**
 * Lightweight local initialize payload for web test network stubs.
 * Keeps the response shape stable without importing backend sources into web typecheck.
 */
export function buildLocalStatsigInitializeResponse(_body: InitializeRequest): InitializeResponse {
  return {
    feature_gates: {},
    dynamic_configs: {},
    layer_configs: {},
    has_updates: true,
    time: Math.floor(Date.now() / 1000),
  }
}
