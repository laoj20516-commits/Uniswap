/**
 * Inputs for {@link isUnitTestEnvFrom}. Exported so Jest can assert Playwright vs unit-test
 * classification without mutating `JEST_WORKER_ID` inside the runner.
 */
export type UnitTestEnvInputs = {
    jestWorkerId?: string;
    nodeEnv?: string;
    isCypress?: boolean;
};
export declare function isUnitTestEnvFrom(inputs: UnitTestEnvInputs): boolean;
/**
 * In-process unit/component runners (Jest, Cypress) where Apollo cache redirects and provider
 * shortcuts would break mock isolation. Playwright E2E is **not** a unit-test env — it loads
 * the production app bundle and must match production GraphQL cache behavior.
 */
export declare function isUnitTestEnv(): boolean;
/**
 * Any automated test harness (unit tests + Playwright E2E). Use for telemetry off, permit
 * flow off, wagmi harness, etc. For production-parity Apollo cache, use `!isUnitTestEnv()`.
 */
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
 *
 * CRA/webpack `DefinePlugin` replaces the MemberExpression `process.env` with an object literal.
 * Do **not** gate on `typeof process === 'undefined'` before reading `process.env[key]` — that
 * short-circuits and skips the replaced object, so every `REACT_APP_*` read returns `undefined`
 * in the browser (Limit `/api/quote`, gateway DNS, Playwright flags, etc.).
 */
export declare function readReactAppEnvVar(key: string): string | undefined;
//# sourceMappingURL=env.web.d.ts.map