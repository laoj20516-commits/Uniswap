/**
 * Unified query object type for web URL parsing.
 * Keep this broad enough to accept UrlContext/qs outputs,
 * and narrow values at usage sites with runtime checks.
 */
export type QueryValue = null | undefined | string | number | boolean | object
export type QueryObject = Record<string, QueryValue>
