/**
 * Unified query object type for web URL parsing.
 * Keep this broad enough to accept UrlContext/qs outputs,
 * and narrow values at usage sites with runtime checks.
 */
export type QueryValue = unknown
export type QueryObject = Record<string, QueryValue>

