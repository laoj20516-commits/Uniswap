export declare function isUnitTestEnv(): boolean;
export declare function isTestEnv(): boolean;
export declare function isPlaywrightEnv(): boolean;
export declare function isDevEnv(): boolean;
export declare function isBetaEnv(): boolean;
export declare function isProdEnv(): boolean;
export declare function isRNDev(): boolean;
/**
 * Check if Browser Router is enabled
 *
 * Platform-specific implementations:
 * - Web Interface: Auto-detects static hosting (IPFS, GitHub Pages) vs server-based deployments
 *   - Environment variable overrides (REACT_APP_USE_HASH_ROUTER, REACT_APP_USE_BROWSER_ROUTER)
 *   - Automatic detection of IPFS gateways, GitHub Pages, etc.
 *   - Defaults to Browser Router for server-based deployments
 * - Extension: Always returns false (fixed Hash Router, no auto-detection needed)
 *   - Extension apps directly use createHashRouter() and typically don't call this function
 *   - Returns false for consistency if ever called
 * - Native: Always returns false (not applicable, uses React Navigation)
 */
export declare function isBrowserRouterEnabled(): boolean;
/**
 * Check if remote reporting/analytics is enabled
 * Uses unified configuration for consistent behavior across all environments
 */
export declare function isRemoteReportingEnabled(): boolean;
/**
 * Read a `REACT_APP_*` value at runtime. Uses dynamic `process.env[key]` so callers stay compatible with
 * Babel `transform-inline-environment-variables` (static `process.env.REACT_APP_FOO` is frozen at compile time in some bundles).
 *
 * Prefer accessing `process.env[key]` directly (see `env.web.ts`): webpack DefinePlugin replaces
 * `process.env` as a MemberExpression; gating on `typeof process` skips the replacement.
 */
export declare function readReactAppEnvVar(key: string): string | undefined;
//# sourceMappingURL=env.d.ts.map