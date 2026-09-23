import DeviceInfo from 'react-native-device-info';
export const BUNDLE_ID = DeviceInfo.getBundleId();
export function isPlaywrightEnv() {
    return false;
}
export function isUnitTestEnv() {
    return !!process.env.JEST_WORKER_ID || process.env.NODE_ENV === 'test';
}
export function isTestEnv() {
    return isUnitTestEnv() || isPlaywrightEnv();
}
export function isDevEnv() {
    return BUNDLE_ID.endsWith('.dev');
}
export function isBetaEnv() {
    return BUNDLE_ID.endsWith('.beta');
}
export function isProdEnv() {
    return BUNDLE_ID === 'com.uniswap.mobile';
}
export function isRNDev() {
    return __DEV__;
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
export function isBrowserRouterEnabled() {
    return false;
}
/**
 * Check if remote reporting/analytics is enabled
 * Uses unified configuration for consistent behavior across all environments (dev, beta, prod)
 * Also requires REACT_APP_ANALYTICS_ENABLED environment variable to be set to 'true'
 */
export function isRemoteReportingEnabled() {
    return process.env.REACT_APP_ANALYTICS_ENABLED === 'true';
}
/**
 * Read a `REACT_APP_*` value at runtime. Uses dynamic `process.env[key]` so callers stay compatible with
 * Babel `transform-inline-environment-variables` (static `process.env.REACT_APP_FOO` is frozen at compile time in some bundles).
 */
export function readReactAppEnvVar(key) {
    if (typeof process === 'undefined' || !process.env) {
        return undefined;
    }
    return process.env[key];
}
//# sourceMappingURL=env.native.js.map