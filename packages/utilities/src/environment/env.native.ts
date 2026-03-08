import DeviceInfo from 'react-native-device-info'

export const BUNDLE_ID = DeviceInfo.getBundleId()

export function isPlaywrightEnv(): boolean {
  return false
}

export function isTestEnv(): boolean {
  return !!process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test'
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
