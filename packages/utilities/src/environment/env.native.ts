import DeviceInfo from 'react-native-device-info'

export const BUNDLE_ID = DeviceInfo.getBundleId()

export function isPlaywrightEnv(): boolean {
  return false
}

export function isUnitTestEnv(): boolean {
  return !!process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test'
}

export function isTestEnv(): boolean {
  return isUnitTestEnv() || isPlaywrightEnv()
}

export function isDevEnv(): boolean {
  return BUNDLE_ID.endsWith('.dev')
}

export function isBetaEnv(): boolean {
  return BUNDLE_ID.endsWith('.beta')
}

export function isProdEnv(): boolean {
  return BUNDLE_ID === 'com.uniswap.mobile'
}

export function isRNDev(): boolean {
  return __DEV__
}

/**
 * Check if Browser Router is enabled
 *
 * Not applicable for React Native - always returns false
 *
 * React Native uses React Navigation for routing, not Browser Router or Hash Router.
 * Browser Router and Hash Router are Web-specific routing solutions that rely on
 * browser URL management, which doesn't exist in native mobile apps.
 *
 * This function exists for API consistency across platforms, but the return value
 * is not used in React Native applications.
 */
export function isBrowserRouterEnabled(): boolean {
  return false
}

/**
 * Check if remote reporting/analytics is enabled
 * Uses unified configuration for consistent behavior across all environments (dev, beta, prod)
 * Also requires REACT_APP_ANALYTICS_ENABLED environment variable to be set to 'true'
 */
export function isRemoteReportingEnabled(): boolean {
  return process.env.REACT_APP_ANALYTICS_ENABLED === 'true'
}

/**
 * Read a `REACT_APP_*` value at runtime. Uses dynamic `process.env[key]` so callers stay compatible with
 * Babel `transform-inline-environment-variables` (static `process.env.REACT_APP_FOO` is frozen at compile time in some bundles).
 */
export function readReactAppEnvVar(key: string): string | undefined {
  if (typeof process === 'undefined' || !process.env) {
    return undefined
  }
  return (process.env as Record<string, string | undefined>)[key]
}
