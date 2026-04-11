/**
 * Detect Jest/Vitest / `NODE_ENV=test` without importing `env.web` / `env.native`
 * (those depend on platform resolution and can throw in odd entrypoints).
 *
 * Use this to skip SDK singletons (Statsig), noisy dev logs, etc. in unit tests.
 */
export declare function isUnitTestRuntime(): boolean;
//# sourceMappingURL=unitTestRuntime.d.ts.map