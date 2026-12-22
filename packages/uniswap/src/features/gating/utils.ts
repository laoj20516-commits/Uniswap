import { PrecomputedEvaluationsInterface } from '@statsig/js-client'
import { getOverrideAdapter } from 'uniswap/src/features/gating/sdk/statsig'

export function isStatsigReady(client: PrecomputedEvaluationsInterface): boolean {
  return client.loadingStatus === 'Ready'
}

type GateOverride = [string, boolean]
type ConfigOverride = [string, Record<string, unknown>]

/** Local overrides come from LocalOverrideAdapter (localStorage) and exist before the client is Ready. */
export function getOverrides(_client: PrecomputedEvaluationsInterface): {
  configOverrides: ConfigOverride[]
  gateOverrides: GateOverride[]
} {
  const statsigOverrides = getOverrideAdapter().getAllOverrides()

  const filterNumbers = (value: [string, unknown]): boolean => isNaN(parseInt(value[0], 10))
  const gateOverrides = Object.entries(statsigOverrides.gate).filter(filterNumbers)
  const configOverrides = Object.entries(statsigOverrides.dynamicConfig).filter(filterNumbers)

  return { configOverrides, gateOverrides }
}
