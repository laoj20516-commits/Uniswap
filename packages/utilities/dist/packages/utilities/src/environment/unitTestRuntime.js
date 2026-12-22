/**
 * Detect Jest/Vitest / `NODE_ENV=test` without importing `env.web` / `env.native`
 * (those depend on platform resolution and can throw in odd entrypoints).
 *
 * Use this to skip SDK singletons (Statsig), noisy dev logs, etc. in unit tests.
 */
export function isUnitTestRuntime() {
    if (typeof process === 'undefined' || process.env == null) {
        return false;
    }
    const e = process.env;
    if (e.NODE_ENV === 'test') {
        return true;
    }
    if (typeof e.JEST_WORKER_ID === 'string' && e.JEST_WORKER_ID.length > 0) {
        return true;
    }
    if (e.VITEST === 'true') {
        return true;
    }
    return false;
}
//# sourceMappingURL=unitTestRuntime.js.map