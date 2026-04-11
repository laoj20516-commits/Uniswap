/**
 * Reference suite: `StatsigTestProvider` with `enableStatsigEventLogging` + `installStatsigNock` so the real
 * Statsig JS client can queue/flush without tripping `disableNetConnect()` or `[Statsig] Failed to flush events`.
 *
 * Use **`@testing-library/react` `render` here**, not `test-utils/render`, to avoid nesting two
 * `StatsigTestProvider`s (the default RTL wrapper already mounts one with logging off).
 */
import { render, screen } from '@testing-library/react'
import {
  FeatureFlags,
  FeatureFlagClient,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import {
  installStatsigNock,
  statsigNockExtraProxyOriginsFromEnv,
} from 'test-utils/statsigTestNetwork'

function ReadDatadogFlag() {
  const enabled = useFeatureFlag(FeatureFlags.Datadog)
  return <span data-testid="datadog-flag">{enabled ? 'on' : 'off'}</span>
}

describe('StatsigTestProvider enableStatsigEventLogging + installStatsigNock (full pipeline)', () => {
  let restoreNock: () => void

  beforeAll(() => {
    restoreNock = installStatsigNock({
      extraProxyOrigins: statsigNockExtraProxyOriginsFromEnv(),
    })
  })

  afterAll(() => {
    restoreNock()
  })

  it('uses bootstrap gateValues and survives unmount (flush)', () => {
    const gate = getFeatureFlagName(FeatureFlags.Datadog, FeatureFlagClient.Web)
    const { unmount } = render(
      <StatsigTestProvider enableStatsigEventLogging gateValues={{ [gate]: false }}>
        <ReadDatadogFlag />
      </StatsigTestProvider>,
    )
    expect(screen.getByTestId('datadog-flag')).toHaveTextContent('off')
    unmount()
  })

  it('can turn a gate on via gateValues', () => {
    const gate = getFeatureFlagName(FeatureFlags.Datadog, FeatureFlagClient.Web)
    render(
      <StatsigTestProvider enableStatsigEventLogging gateValues={{ [gate]: true }}>
        <ReadDatadogFlag />
      </StatsigTestProvider>,
    )
    expect(screen.getByTestId('datadog-flag')).toHaveTextContent('on')
  })
})
