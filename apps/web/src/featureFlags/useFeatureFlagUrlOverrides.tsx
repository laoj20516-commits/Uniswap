import { useLayoutEffect, useMemo } from 'react'
import { useUrlContext } from 'uniswap/src/contexts/UrlContext'
import {
  DynamicConfigs,
  ExternallyConnectableExtensionConfigKey,
} from 'uniswap/src/features/gating/configs'
import { useStatsigClientStatus } from 'uniswap/src/features/gating/hooks'
import { getOverrideAdapter } from 'uniswap/src/features/gating/sdk/statsig'
import { isPlaywrightEnv, isProdEnv } from 'utilities/src/environment/env'

function splitOverrideQueryValues(value: unknown): string[] {
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry) =>
      typeof entry === 'string'
        ? entry
            .split(',')
            .map((part) => part.trim())
            .filter(Boolean)
        : [],
    )
  }
  return []
}

export function useFeatureFlagUrlOverrides() {
  const { useParsedQueryString } = useUrlContext()
  const { isStatsigUninitialized } = useStatsigClientStatus()
  const parsedQs = useParsedQueryString()
  const isProduction = isProdEnv() && window.location.hostname !== 'localhost'

  const extensionIdOverride = useMemo(() => {
    const raw = parsedQs.extensionIdOverride
    return typeof raw === 'string' ? raw.trim() : ''
  }, [parsedQs.extensionIdOverride])

  const hasUrlOverrides = useMemo(() => {
    return (
      splitOverrideQueryValues(parsedQs.featureFlagOverride).length > 0 ||
      splitOverrideQueryValues(parsedQs.featureFlagOverrideOff).length > 0 ||
      splitOverrideQueryValues(parsedQs.experimentOverride).length > 0 ||
      extensionIdOverride.length > 0
    )
  }, [parsedQs, extensionIdOverride])

  useLayoutEffect(() => {
    const featureFlagOverrides = splitOverrideQueryValues(parsedQs.featureFlagOverride)
    const featureFlagOverridesOff = splitOverrideQueryValues(parsedQs.featureFlagOverrideOff)
    const experimentOverrides = splitOverrideQueryValues(parsedQs.experimentOverride)
    // DevFlagsBox URL harness: apply before first paint so navbar gates (embedded_wallet) match `?featureFlagOverride=`.
    const canApply =
      !isProduction &&
      (hasUrlOverrides || isPlaywrightEnv() || process.env.REACT_APP_PLAYWRIGHT_E2E === '1' || !isStatsigUninitialized)
    if (!canApply) {
      return
    }
    featureFlagOverrides.forEach((gate) => getOverrideAdapter().overrideGate(gate, true))
    featureFlagOverridesOff.forEach((gate) => getOverrideAdapter().overrideGate(gate, false))
    experimentOverrides.forEach((experiment) => {
      const [experimentName, groupName] = experiment.split(':')
      getOverrideAdapter().overrideDynamicConfig(experimentName, { group: groupName })
    })
    // Persist so Extension Passkey popup (`/auth/passkey/extension`) inherits the unpacked ID.
    if (extensionIdOverride) {
      getOverrideAdapter().overrideDynamicConfig(DynamicConfigs.ExternallyConnectableExtension, {
        [ExternallyConnectableExtensionConfigKey.ExtensionId]: extensionIdOverride,
      })
    }
  }, [parsedQs, isProduction, isStatsigUninitialized, hasUrlOverrides, extensionIdOverride])
}
