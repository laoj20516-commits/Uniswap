/**
 * Pagination Utilities
 *
 * Provides reusable functions for GraphQL connection pagination, cursor parsing,
 * and pagination validation. Used across all resolvers that implement GraphQL
 * connection pattern.
 *
 * @module pagination
 */

import type { Maybe } from '../../constants/chainAddresses.js'

/**
 * GraphQL PageInfo structure
 *
 * Note: Uses `undefined` instead of `null` to match GraphQL's `Maybe<string>` type
 */
export interface PageInfo {
  hasPreviousPage: boolean
  hasNextPage: boolean
  startCursor: string | undefined
  endCursor: string | undefined
}

/**
 * GraphQL Connection Edge structure
 */
export interface ConnectionEdge<T> {
  cursor: string
  node: T
}

/**
 * GraphQL Connection structure
 */
export interface Connection<T> {
  pageInfo: PageInfo
  edges: Array<ConnectionEdge<T>>
}

/**
 * Pagination arguments for forward pagination
 */
export interface ForwardPaginationArgs {
  after?: string | null
  first?: number | null
}

/**
 * Pagination arguments for backward pagination
 */
export interface BackwardPaginationArgs {
  before?: string | null
  last?: number | null
}

/**
 * Combined pagination arguments
 */
export interface PaginationArgs extends ForwardPaginationArgs, BackwardPaginationArgs {}

/**
 * Pagination calculation result
 */
export interface PaginationResult {
  startIndex: number
  endIndex: number
  limit: number
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: string | null
  endCursor: string | null
}

/**
 * Maximum allowed items per page
 */
export const MAX_PAGE_SIZE = 1000

/**
 * Default page size
 */
export const DEFAULT_PAGE_SIZE = 20

/**
 * Creates an empty GraphQL connection
 *
 * @returns Empty connection with no edges and no pagination
 *
 * @example
 * ```typescript
 * if (items.length === 0) {
 *   return createEmptyConnection()
 * }
 * ```
 */
export function createEmptyConnection<T>(): Connection<T> {
  return {
    pageInfo: {
      hasPreviousPage: false,
      hasNextPage: false,
      startCursor: undefined,
      endCursor: undefined,
    },
    edges: [],
  }
}

/**
 * Validates and normalizes pagination arguments
 *
 * Validates pagination arguments and returns normalized values:
 * - Ensures first/last are within valid range (1 to MAX_PAGE_SIZE)
 * - Defaults to DEFAULT_PAGE_SIZE if not provided
 * - Ensures only forward OR backward pagination is used (not both)
 *
 * @param args - Pagination arguments
 * @param defaultSize - Default page size (default: DEFAULT_PAGE_SIZE)
 * @returns Normalized pagination arguments
 *
 * @throws {Error} If pagination arguments are invalid
 *
 * @example
 * ```typescript
 * const { first, after } = validatePaginationArgs(args, 50)
 * ```
 */
export function validatePaginationArgs(
  args: PaginationArgs,
  defaultSize: number = DEFAULT_PAGE_SIZE
): {
  first: number | null
  last: number | null
  after: string | null
  before: string | null
} {
  const { first, last, after, before } = args

  // Validate that we're not using both forward and backward pagination
  if (first !== null && first !== undefined && last !== null && last !== undefined) {
    throw new Error('Cannot use both first and last pagination arguments')
  }

  if (after !== null && after !== undefined && before !== null && before !== undefined) {
    throw new Error('Cannot use both after and before pagination cursors')
  }

  // Normalize first
  let normalizedFirst: number | null = null
  if (first !== null && first !== undefined) {
    normalizedFirst = Math.max(1, Math.min(Math.floor(first), MAX_PAGE_SIZE))
  }

  // Normalize last
  let normalizedLast: number | null = null
  if (last !== null && last !== undefined) {
    normalizedLast = Math.max(1, Math.min(Math.floor(last), MAX_PAGE_SIZE))
  }

  // If neither first nor last provided, use default for forward pagination
  if (normalizedFirst === null && normalizedLast === null) {
    normalizedFirst = defaultSize
  }

  return {
    first: normalizedFirst,
    last: normalizedLast,
    after: after || null,
    before: before || null,
  }
}

/**
 * Parses pagination cursor to index
 *
 * Converts cursor string to numeric index for array slicing.
 * Cursors are typically string representations of array indices.
 *
 * @param cursor - Cursor string (e.g., "0", "20", "40")
 * @param defaultValue - Default index if cursor is invalid (default: 0)
 * @returns Numeric index
 *
 * @example
 * ```typescript
 * const startIndex = parsePaginationCursor(after, 0)
 * ```
 */
export function parsePaginationCursor(cursor: Maybe<string>, defaultValue: number = 0): number {
  if (!cursor) {
    return defaultValue
  }

  const parsed = parseInt(cursor, 10)
  if (isNaN(parsed) || parsed < 0) {
    return defaultValue
  }

  return parsed
}

/**
 * Calculates pagination indices and metadata
 *
 * Calculates start/end indices, pagination limits, and cursor information
 * based on pagination arguments and total item count.
 *
 * @param args - Pagination arguments
 * @param totalCount - Total number of items available
 * @param defaultSize - Default page size (default: DEFAULT_PAGE_SIZE)
 * @returns Pagination calculation result
 *
 * @example
 * ```typescript
 * const pagination = calculatePagination(args, items.length)
 * const pageItems = items.slice(pagination.startIndex, pagination.endIndex)
 * ```
 */
export function calculatePagination(
  args: PaginationArgs,
  totalCount: number,
  defaultSize: number = DEFAULT_PAGE_SIZE
): PaginationResult {
  const { first, last, after, before } = validatePaginationArgs(args, defaultSize)

  // Forward pagination
  if (first !== null) {
    const startIndex = parsePaginationCursor(after, 0)
    const limit = first
    const endIndex = Math.min(startIndex + limit, totalCount)
    const hasNextPage = endIndex < totalCount
    const hasPreviousPage = startIndex > 0

    return {
      startIndex,
      endIndex,
      limit,
      hasNextPage,
      hasPreviousPage,
      startCursor: hasPreviousPage ? String(Math.max(0, startIndex - limit)) : null,
      endCursor: hasNextPage ? String(endIndex) : null,
    }
  }

  // Backward pagination
  if (last !== null) {
    const endIndex = before ? parsePaginationCursor(before, totalCount) : totalCount
    const limit = last
    const startIndex = Math.max(0, endIndex - limit)
    const hasNextPage = endIndex < totalCount
    const hasPreviousPage = startIndex > 0

    return {
      startIndex,
      endIndex,
      limit,
      hasNextPage,
      hasPreviousPage,
      startCursor: hasPreviousPage ? String(Math.max(0, startIndex - limit)) : null,
      endCursor: hasNextPage ? String(endIndex) : null,
    }
  }

  // Fallback (should not happen after validation)
  const startIndex = 0
  const limit = defaultSize
  const endIndex = Math.min(limit, totalCount)

  return {
    startIndex,
    endIndex,
    limit,
    hasNextPage: endIndex < totalCount,
    hasPreviousPage: false,
    startCursor: null,
    endCursor: endIndex < totalCount ? String(endIndex) : null,
  }
}

/**
 * Creates a GraphQL connection from paginated items
 *
 * Transforms an array of items into a GraphQL connection with edges and pageInfo.
 * Handles cursor generation and pagination metadata.
 *
 * @param items - Array of items to paginate
 * @param args - Pagination arguments
 * @param defaultSize - Default page size (default: DEFAULT_PAGE_SIZE)
 * @returns GraphQL connection
 *
 * @example
 * ```typescript
 * const connection = createConnection(items, { first: 20, after: "0" })
 * ```
 */
export function createConnection<T>(
  items: T[],
  args: PaginationArgs,
  defaultSize: number = DEFAULT_PAGE_SIZE
): Connection<T> {
  if (items.length === 0) {
    return createEmptyConnection<T>()
  }

  const pagination = calculatePagination(args, items.length, defaultSize)
  const paginatedItems = items.slice(pagination.startIndex, pagination.endIndex)

  const edges: Array<ConnectionEdge<T>> = paginatedItems.map((item, index) => ({
    cursor: String(pagination.startIndex + index),
    node: item,
  }))

  return {
    pageInfo: {
      hasPreviousPage: pagination.hasPreviousPage,
      hasNextPage: pagination.hasNextPage,
      startCursor: pagination.startCursor ?? undefined,
      endCursor: pagination.endCursor ?? undefined,
    },
    edges,
  }
}

/**
 * Limits query result size to prevent excessive memory usage
 *
 * Enforces maximum result size to prevent performance issues with large queries.
 * Logs a warning if limit is exceeded.
 *
 * @param items - Array of items
 * @param maxSize - Maximum allowed size (default: MAX_PAGE_SIZE)
 * @param operation - Operation name for logging
 * @returns Limited array of items
 *
 * @example
 * ```typescript
 * const limitedResults = limitQueryResultSize(results, 1000, 'nftAssets')
 * ```
 */
/**
 * Limits query result size to prevent excessive memory usage
 *
 * Enforces maximum result size to prevent performance issues with large queries.
 * Logs a warning if limit is exceeded.
 *
 * @param items - Array of items
 * @param maxSize - Maximum allowed size (default: MAX_PAGE_SIZE)
 * @param operation - Operation name for logging
 * @returns Limited array of items
 *
 * @example
 * ```typescript
 * const limitedResults = limitQueryResultSize(results, 1000, 'nftAssets')
 * ```
 */
export function limitQueryResultSize<T>(
  items: T[],
  maxSize: number = MAX_PAGE_SIZE,
  operation?: string
): T[] {
  if (items.length <= maxSize) {
    return items
  }

  if (operation) {
    // Use dynamic import to avoid circular dependencies
    import('../../utils/logger.js').then(({ default: logger }) => {
      logger.warn(`${operation}: Query result size (${items.length}) exceeds maximum (${maxSize}), truncating`, {
        operation,
        resultSize: items.length,
        maxSize,
      })
    }).catch(() => {
      // Silently fail if logger import fails
    })
  }

  return items.slice(0, maxSize)
}

