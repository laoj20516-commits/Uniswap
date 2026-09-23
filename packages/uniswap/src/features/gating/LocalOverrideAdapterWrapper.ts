import { Storage, _getStorageKey } from '@statsig/client-core'
import { LocalOverrideAdapter } from '@statsig/js-local-overrides'
import { notifyLocalStatsigOverridesChanged } from 'uniswap/src/features/gating/localOverrideAdapterEvents'
import { getStatsigClient } from 'uniswap/src/features/gating/sdk/statsig'
import { getActiveRuntimeStatsigClient } from 'uniswap/src/features/gating/sdk/statsigActiveClientStore'
import { getStatsigClientUnitTestOverride } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore'

type OverrideStore = {
  gate: Record<string, boolean>
  dynamicConfig: Record<string, Record<string, unknown>>
  experiment: Record<string, Record<string, unknown>>
  layer: Record<string, Record<string, unknown>>
}

function parseStoredOverridePayload(raw: string | null): Partial<OverrideStore> | null {
  if (!raw) {
    return null
  }
  let data: Record<string, unknown>
  try {
    data = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return null
  }
  return data as Partial<OverrideStore>
}

// Workaround for @statsig 3.x.x refreshing client after applying overrides to get the result without reloading
// Should be removed after statsig add real time override apply functionality
// Adds refresh only to used LocalOverrideAdapter methods. Other methods need to be added if refresh is required.
export class LocalOverrideAdapterWrapper extends LocalOverrideAdapter {
  private readonly statsigSdkKey: string

  constructor(sdkKey: string) {
    super(sdkKey)
    this.statsigSdkKey = sdkKey
  }

  refreshStatsig(): void {
    const statsigClient =
      getActiveRuntimeStatsigClient() ?? getStatsigClientUnitTestOverride() ?? getStatsigClient()
    const statsigUser = statsigClient.getContext().user
    // eslint-disable-next-line @typescript-eslint/no-floating-promises
    statsigClient.updateUserAsync(statsigUser)
  }

  private afterLocalOverrideMutation(): void {
    notifyLocalStatsigOverridesChanged()
    this.refreshStatsig()
  }

  /** Re-read persisted overrides (e.g. another tab wrote localStorage) and refresh evaluations + DevFlags. */
  syncFromStorage(): void {
    this.reloadOverridesFromStorage()
    notifyLocalStatsigOverridesChanged()
    this.refreshStatsig()
  }

  private reloadOverridesFromStorage(): void {
    const storageKey = `statsig.local-overrides.${_getStorageKey(this.statsigSdkKey)}`
    const raw = Storage.getItem(storageKey)
    const o = parseStoredOverridePayload(raw)
    const next: OverrideStore = {
      gate: o?.gate && typeof o.gate === 'object' ? o.gate : {},
      dynamicConfig: o?.dynamicConfig && typeof o.dynamicConfig === 'object' ? o.dynamicConfig : {},
      experiment: o?.experiment && typeof o.experiment === 'object' ? o.experiment : {},
      layer: o?.layer && typeof o.layer === 'object' ? o.layer : {},
    }
    // Parent class keeps `_overrides` private; TS only allows assigning via `unknown`.
    ;(this as unknown as { _overrides: OverrideStore })._overrides = next
  }

  overrideGate(name: string, value: boolean): void {
    super.overrideGate(name, value)
    this.afterLocalOverrideMutation()
  }

  removeGateOverride(name: string): void {
    super.removeGateOverride(name)
    this.afterLocalOverrideMutation()
  }

  overrideDynamicConfig(name: string, value: Record<string, unknown>): void {
    super.overrideDynamicConfig(name, value)
    this.afterLocalOverrideMutation()
  }

  removeDynamicConfigOverride(name: string): void {
    super.removeDynamicConfigOverride(name)
    this.afterLocalOverrideMutation()
  }

  removeAllOverrides(): void {
    super.removeAllOverrides()
    this.afterLocalOverrideMutation()
  }

  removeExperimentOverride(name: string): void {
    super.removeExperimentOverride(name)
    this.afterLocalOverrideMutation()
  }

  overrideExperiment(name: string, value: Record<string, unknown>): void {
    super.overrideExperiment(name, value)
    this.afterLocalOverrideMutation()
  }

  overrideLayer(name: string, value: Record<string, unknown>): void {
    super.overrideLayer(name, value)
    this.afterLocalOverrideMutation()
  }

  removeLayerOverride(name: string): void {
    super.removeLayerOverride(name)
    this.afterLocalOverrideMutation()
  }
}
