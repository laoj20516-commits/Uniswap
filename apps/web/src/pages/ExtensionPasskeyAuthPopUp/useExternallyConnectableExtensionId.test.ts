import { renderHook } from 'test-utils/renderHookUnit'
import { useExternallyConnectableExtensionId } from 'pages/ExtensionPasskeyAuthPopUp/useExternallyConnectableExtensionId'
import { setProcessEnvForTests } from 'utilities/src/environment/nodeProcessEnv'
import { TRUSTED_CHROME_EXTENSION_IDS } from 'utilities/src/environment/extensionId'
import { REACT_APP_GATING_USE_LOCAL_KEY } from 'utilities/src/environment/statsigGatingEnv'

jest.mock('uniswap/src/features/gating/hooks', () => ({
  useDynamicConfigValue: (
    _config: unknown,
    _key: unknown,
    defaultValue: string,
  ) => defaultValue,
}))

describe('useExternallyConnectableExtensionId', () => {
  const saved = process.env[REACT_APP_GATING_USE_LOCAL_KEY]
  const savedNodeEnv = process.env.NODE_ENV

  afterEach(() => {
    setProcessEnvForTests(REACT_APP_GATING_USE_LOCAL_KEY, saved)
    // @ts-expect-error test restore
    process.env.NODE_ENV = savedNodeEnv
  })

  it('should default to local extension ID in development', () => {
    // @ts-expect-error test override
    process.env.NODE_ENV = 'development'
    setProcessEnvForTests(REACT_APP_GATING_USE_LOCAL_KEY, undefined)

    const { result } = renderHook(() => useExternallyConnectableExtensionId())
    expect(result.current).toBe(TRUSTED_CHROME_EXTENSION_IDS.local)
  })

  it('should default to prod extension ID outside development when local gating is off', () => {
    // @ts-expect-error test override
    process.env.NODE_ENV = 'production'
    setProcessEnvForTests(REACT_APP_GATING_USE_LOCAL_KEY, '0')

    const { result } = renderHook(() => useExternallyConnectableExtensionId())
    expect(result.current).toBe(TRUSTED_CHROME_EXTENSION_IDS.prod)
  })
})
