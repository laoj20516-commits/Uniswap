export declare function isTestEnv(): boolean;
export declare function isPlaywrightEnv(): boolean;
export declare function isDevEnv(): boolean;
export declare function isBetaEnv(): boolean;
export declare function isProdEnv(): boolean;
export declare function isRNDev(): boolean;
/**
 * Check if Browser Router is enabled
 * Automatically detects the deployment environment and adapts accordingly:
 * - Extension: Always uses Hash Router (fixed, no detection needed)
 * - Web Interface: Auto-detects static hosting (IPFS, GitHub Pages) vs server-based deployments
 *
 * Detection logic:
 * 1. Extension: Always returns false (uses Hash Router)
 * 2. Environment variable override (REACT_APP_USE_HASH_ROUTER, REACT_APP_USE_BROWSER_ROUTER)
 * 3. Detect static hosting environments (IPFS gateway, GitHub Pages, etc.)
 * 4. Default to Browser Router if server appears to support it
 */
export declare function isBrowserRouterEnabled(): boolean;
/**
 * Check if remote reporting/analytics is enabled
 * Uses unified configuration for consistent behavior across all environments (dev, beta, prod)
 * Also requires REACT_APP_ANALYTICS_ENABLED environment variable to be set to 'true'
 */
export declare function isRemoteReportingEnabled(): boolean;
/**
 * Read a `REACT_APP_*` value at runtime. Uses dynamic `process.env[key]` so callers stay compatible with
 * Babel `transform-inline-environment-variables` (static `process.env.REACT_APP_FOO` is frozen at compile time in some bundles).
 */
export declare function readReactAppEnvVar(key: string): string | undefined;
//# sourceMappingURL=env.web.d.ts.map