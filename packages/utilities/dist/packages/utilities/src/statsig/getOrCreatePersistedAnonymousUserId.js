/**
 * Browser-persisted anonymous id for product SDKs (e.g. Statsig) when no analytics device id exists.
 *
 * Statsig `StatsigUser.userID` is optional (`@statsig/client-core`); the JS client also maintains an
 * internal `stableID`. We still set a per-browser `userID` when missing so evaluation/cache keys are
 * stable and we never collapse everyone onto one placeholder string.
 */
const STORAGE_KEY = 'uniswap_interface_anonymous_user_id_v1';
let memoryFallback;
function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `anon_${Date.now()}_${Math.random().toString(36).slice(2, 14)}`;
}
function readStoredId(storage) {
    try {
        const v = storage.getItem(STORAGE_KEY);
        return v && v.length >= 8 ? v : null;
    }
    catch {
        return null;
    }
}
function tryPersist(storage, id) {
    try {
        storage.setItem(STORAGE_KEY, id);
        return true;
    }
    catch {
        return false;
    }
}
/**
 * Returns an existing id from localStorage, or creates one with `crypto.randomUUID()`, stores it, and returns it.
 * If storage is unavailable, uses an in-memory id for the current JS realm (session-scoped if the process reloads).
 */
export function getOrCreatePersistedAnonymousUserId() {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
        try {
            const storage = globalThis.localStorage;
            const existing = readStoredId(storage);
            if (existing) {
                return existing;
            }
            const created = generateId();
            tryPersist(storage, created);
            return created;
        }
        catch {
            // private mode / denied storage
        }
    }
    if (!memoryFallback) {
        memoryFallback = generateId();
    }
    return memoryFallback;
}
//# sourceMappingURL=getOrCreatePersistedAnonymousUserId.js.map