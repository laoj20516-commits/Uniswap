import { cleanup, render } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { Text } from 'react-native'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag, useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import {
  getCachedBootstrappedStatsigClient,
  getCachedBootstrappedStatsigClientKeys,
} from 'uniswap/src/features/gating/sdk/bootstrappedStatsigClientCache'
import { createJestBootstrappedStatsigClient } from 'uniswap/src/features/gating/sdk/createJestBootstrappedStatsigClient'
import { getStatsigClient } from 'uniswap/src/features/gating/sdk/statsig'
import { getBootstrapStatsigClientConstructor } from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import {
  primeStatsigGatesForUnitTest,
  resetStatsigUnitTestClient,
} from 'uniswap/src/features/gating/test/primeStatsigGatesForUnitTest'
import { getOrCreatePersistedAnonymousUserId } from 'utilities/src/statsig/getOrCreatePersistedAnonymousUserId'

const UNISWAPX_GATE = getFeatureFlagName(FeatureFlags.UniswapX)
const JEST_USER = { userID: getOrCreatePersistedAnonymousUserId() }

function UniswapXFlagText({ testID }: { testID: string }): ReactElement {
  const on = useFeatureFlag(FeatureFlags.UniswapX)
  return <Text testID={testID}>{on ? 'on' : 'off'}</Text>
}

describe('Statsig Jest bootstrap integration (StatsigTestProvider + createJestBootstrappedStatsigClient + prime)', () => {
  afterEach(async () => {
    cleanup()
    await resetStatsigUnitTestClient()
  })

  it('should create a distinct bootstrapped client per gate config (derived SDK key)', async () => {
    const a = createJestBootstrappedStatsigClient(JEST_USER, { [UNISWAPX_GATE]: true }, {})
    const b = createJestBootstrappedStatsigClient(JEST_USER, { [UNISWAPX_GATE]: false }, {})
    expect(a).not.toBe(b)
    expect(a.checkGate(UNISWAPX_GATE, {})).toBe(true)
    expect(b.checkGate(UNISWAPX_GATE, {})).toBe(false)
    await resetStatsigUnitTestClient()
  })

  it('should reuse the same client reference when gate config is unchanged', () => {
    const first = createJestBootstrappedStatsigClient(JEST_USER, { [UNISWAPX_GATE]: true }, {})
    const second = createJestBootstrappedStatsigClient(JEST_USER, { [UNISWAPX_GATE]: true }, {})
    expect(first).toBe(second)
  })

  it('should reuse the global Statsig singleton after Jest reset for the same bootstrap config', async () => {
    const first = createJestBootstrappedStatsigClient(JEST_USER, {}, {})
    await resetStatsigUnitTestClient()
    const second = createJestBootstrappedStatsigClient(JEST_USER, {}, {})
    expect(second).toBe(first)
  })

  it('should evaluate useFeatureFlag synchronously on first paint when gates are passed via StatsigTestProvider', () => {
    const { getByTestId } = render(
      <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: true }}>
        <UniswapXFlagText testID="sync-flag" />
      </StatsigTestProvider>,
    )
    expect(getByTestId('sync-flag').props.children).toBe('on')
  })

  it('should isolate nested StatsigTestProvider so inner hooks see inner gates and outer hooks see outer gates', () => {
    const { getByTestId } = render(
      <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: false }}>
        <UniswapXFlagText testID="outer" />
        <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: true }}>
          <UniswapXFlagText testID="inner" />
        </StatsigTestProvider>
      </StatsigTestProvider>,
    )
    expect(getByTestId('outer').props.children).toBe('off')
    expect(getByTestId('inner').props.children).toBe('on')
  })

  it('should let primeStatsigGatesForUnitTest and StatsigTestProvider disagree: hooks use RTL tree, getFeatureFlag uses primed getStatsigClient', () => {
    primeStatsigGatesForUnitTest({ [UNISWAPX_GATE]: true })
    expect(getStatsigClient().checkGate(UNISWAPX_GATE, {})).toBe(true)
    expect(getFeatureFlag(FeatureFlags.UniswapX)).toBe(true)

    const { getByTestId } = render(
      <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: false }}>
        <UniswapXFlagText testID="tree" />
      </StatsigTestProvider>,
    )

    expect(getByTestId('tree').props.children).toBe('off')
    expect(getFeatureFlag(FeatureFlags.UniswapX)).toBe(true)
  })

  it('should not shutdown cached clients when StatsigTestProvider unmounts', async () => {
    const BootstrapCtor = getBootstrapStatsigClientConstructor()
    const shutdownSpy = jest
      .spyOn(BootstrapCtor.prototype, 'shutdown')
      .mockImplementation(() => Promise.resolve())

    const { unmount, getByTestId } = render(
      <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: false }}>
        <UniswapXFlagText testID="lifecycle" />
      </StatsigTestProvider>,
    )
    expect(getByTestId('lifecycle').props.children).toBe('off')
    unmount()
    expect(shutdownSpy).not.toHaveBeenCalled()
    shutdownSpy.mockRestore()
    await resetStatsigUnitTestClient()
  })

  it('should shutdown cached bootstrapped clients when resetStatsigUnitTestClient runs', async () => {
    render(
      <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: false }}>
        <UniswapXFlagText testID="reset-lifecycle" />
      </StatsigTestProvider>,
    )

    const keys = getCachedBootstrappedStatsigClientKeys()
    expect(keys.length).toBeGreaterThanOrEqual(1)
    const shutdownSpies = keys.map((key) =>
      jest.spyOn(getCachedBootstrappedStatsigClient(key)!, 'shutdown').mockResolvedValue(undefined),
    )

    await resetStatsigUnitTestClient()
    shutdownSpies.forEach((spy) => expect(spy).toHaveBeenCalled())
    shutdownSpies.forEach((spy) => spy.mockRestore())
  })

  it('should shutdown all cached clients for nested provider configs on reset', async () => {
    render(
      <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: false }}>
        <UniswapXFlagText testID="outer-lc" />
        <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: true }}>
          <UniswapXFlagText testID="inner-lc" />
        </StatsigTestProvider>
      </StatsigTestProvider>,
    )

    const keys = getCachedBootstrappedStatsigClientKeys()
    expect(keys.length).toBeGreaterThanOrEqual(2)
    const shutdownSpies = keys.map((key) =>
      jest.spyOn(getCachedBootstrappedStatsigClient(key)!, 'shutdown').mockResolvedValue(undefined),
    )

    await resetStatsigUnitTestClient()
    shutdownSpies.forEach((spy) => expect(spy).toHaveBeenCalled())
    shutdownSpies.forEach((spy) => spy.mockRestore())
  })

  it('should not leak outer gate state into a new mount after unmount (fresh client per tree)', () => {
    const first = render(
      <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: false }}>
        <UniswapXFlagText testID="a" />
      </StatsigTestProvider>,
    )
    expect(first.getByTestId('a').props.children).toBe('off')
    first.unmount()

    const second = render(
      <StatsigTestProvider gateValues={{ [UNISWAPX_GATE]: true }}>
        <UniswapXFlagText testID="b" />
      </StatsigTestProvider>,
    )
    expect(second.getByTestId('b').props.children).toBe('on')
    second.unmount()
  })
})
