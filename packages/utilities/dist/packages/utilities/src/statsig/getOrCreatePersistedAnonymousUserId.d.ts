/**
 * Returns an existing id from localStorage, or creates one with `crypto.randomUUID()`, stores it, and returns it.
 * If storage is unavailable, uses an in-memory id for the current JS realm (session-scoped if the process reloads).
 */
export declare function getOrCreatePersistedAnonymousUserId(): string;
//# sourceMappingURL=getOrCreatePersistedAnonymousUserId.d.ts.map