export declare const BUNDLE_ID: string;
export declare function isPlaywrightEnv(): boolean;
export declare function isTestEnv(): boolean;
export declare function isDevEnv(): boolean;
export declare function isBetaEnv(): boolean;
export declare function isProdEnv(): boolean;
export declare function isRNDev(): boolean;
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
export declare function isBrowserRouterEnabled(): boolean;
/**
 * Check if remote reporting/analytics is enabled
 * Uses unified configuration for consistent behavior across all environments (dev, beta, prod)
 * Also requires REACT_APP_ANALYTICS_ENABLED environment variable to be set to 'true'
 */
export declare function isRemoteReportingEnabled(): boolean;
//# sourceMappingURL=env.native.d.ts.map