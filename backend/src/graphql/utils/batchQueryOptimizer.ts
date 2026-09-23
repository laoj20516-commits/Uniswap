/**
 * Batch Query Optimizer
 *
 * Provides advanced batch querying optimizations including:
 * - Request deduplication
 * - Smart batching based on query complexity
 * - Concurrent request limiting
 * - Request merging for similar queries
 */

import type { ApolloClient, DocumentNode, NormalizedCacheObject } from '@apollo/client/core'
import { getLogger } from '../../utils/logger.js'

/**
 * Result structure for batch query operations
 * Matches the return type of deduplicateRequest function
 */
export interface BatchQueryResult<T> {
  /** Unique identifier for the request */
  id: string
  /** Query result data (undefined if error occurred) */
  data?: T
  /** Error object if request failed (undefined if successful) */
  error?: Error
  /** Whether the result was retrieved from cache */
  fromCache: boolean
}

type BatchData = unknown | unknown[]

/** Pending subgraph batch item: DocumentNode lives on `query`, not in `data`. */
export type SubgraphBatchRequest = BatchQueryResult<unknown> & {
  query?: DocumentNode
  variables?: Record<string, unknown>
}

/**
 * Configuration for batch query optimizer
 * Used internally by batchQueryOptimizer for request deduplication and merging
 */
export interface BatchQueryConfig {
  /** Maximum requests per batch */
  maxBatchSize: number
  /** Maximum concurrent batches */
  maxConcurrency: number
  /** Time window for deduplication in milliseconds */
  deduplicationWindow: number
  /** Whether to merge similar queries */
  mergeSimilar: boolean
}

const DEFAULT_CONFIG: Required<BatchQueryConfig> = {
  maxBatchSize: 20,
  maxConcurrency: 5,
  deduplicationWindow: 100,
  mergeSimilar: true,
}

const pendingRequests = new Map<string, Promise<BatchQueryResult<BatchData>>>()

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error))
}

function documentQueryName(data: unknown): string {
  if (!data || typeof data !== 'object') {
    return 'unknown'
  }
  const definitions = (data as { definitions?: Array<{ name?: { value?: string } }> }).definitions
  return definitions?.[0]?.name?.value || 'unknown'
}

function requestPriority(data: unknown): number {
  if (!data || typeof data !== 'object') {
    return 0
  }
  const priority = (data as { priority?: unknown }).priority
  return typeof priority === 'number' && Number.isFinite(priority) ? priority : 0
}

/**
 * Deduplicate requests - if the same request is made multiple times within a window,
 * return the same promise
 */
export function deduplicateRequest(
  key: string,
  fetchFn: () => Promise<BatchQueryResult<BatchData>>,
): Promise<BatchQueryResult<BatchData>> {
  const existing = pendingRequests.get(key)
  if (existing) {
    getLogger().debug(`Request deduplicated: ${key}`)
    return existing
  }

  const promise: Promise<BatchQueryResult<BatchData>> = fetchFn()
    .then(
      (result): BatchQueryResult<BatchData> => ({
        id: key,
        data: result.data,
        error: result.error,
        fromCache: result.fromCache,
      }),
    )
    .catch(
      (error: unknown): BatchQueryResult<BatchData> => ({
        id: key,
        error: toError(error),
        data: undefined,
        fromCache: false,
      }),
    )
    .finally(() => {
      setTimeout(() => {
        pendingRequests.delete(key)
      }, DEFAULT_CONFIG.deduplicationWindow)
    })

  pendingRequests.set(key, promise)
  return promise
}

/**
 * Merge similar queries that can be combined
 * e.g., multiple token queries can be merged into a single batch query
 *
 * Note: This function currently groups requests by query type but doesn't actually merge them.
 * The actual merging logic is handled in batchQuery.ts via mergeSimilarQueriesByQueryType
 * which operates on request objects with query properties, not BatchQueryResult objects.
 */
export function mergeSimilarQueries(
  requests: Array<BatchQueryResult<BatchData>>,
): Array<BatchQueryResult<BatchData>> {
  if (!DEFAULT_CONFIG.mergeSimilar) {
    return requests
  }

  const byQueryType = new Map<string, Array<BatchQueryResult<BatchData>>>()
  for (const request of requests) {
    const queryKey = documentQueryName(request.data)
    if (!byQueryType.has(queryKey)) {
      byQueryType.set(queryKey, [])
    }
    byQueryType.get(queryKey)!.push(request)
  }

  const mergedRequests: Array<BatchQueryResult<BatchData>> = []
  for (const [, group] of byQueryType) {
    mergedRequests.push(...group)
  }
  return mergedRequests
}

/**
 * Execute batch requests with concurrency control
 */
export async function executeBatch(
  requests: Array<BatchQueryResult<unknown>>,
  executeFn: (batch: Array<BatchQueryResult<unknown>>) => Promise<Array<BatchQueryResult<unknown>>>,
  config: Partial<BatchQueryConfig> = {},
): Promise<Array<BatchQueryResult<unknown>>> {
  const opts = { ...DEFAULT_CONFIG, ...config }

  if (requests.length === 0) {
    return []
  }

  const processedRequests = mergeSimilarQueries(requests)
  processedRequests.sort((a, b) => requestPriority(b.data) - requestPriority(a.data))

  const batches: Array<Array<BatchQueryResult<unknown>>> = []
  for (let i = 0; i < processedRequests.length; i += opts.maxBatchSize) {
    batches.push(processedRequests.slice(i, i + opts.maxBatchSize))
  }

  getLogger().debug(`Executing ${processedRequests.length} requests in ${batches.length} batches`, {
    maxBatchSize: opts.maxBatchSize,
    maxConcurrency: opts.maxConcurrency,
  })

  const results: Array<BatchQueryResult<unknown>> = []
  for (let i = 0; i < batches.length; i += opts.maxConcurrency) {
    const concurrentBatches = batches.slice(i, i + opts.maxConcurrency)
    const batchPromises = concurrentBatches.map((batch) => executeFn(batch))

    try {
      const batchResults = await Promise.all(batchPromises)
      results.push(...batchResults.flat())
    } catch (error: unknown) {
      getLogger().error(`Error executing batches ${i}-${i + concurrentBatches.length}:`, error)
      for (const batch of concurrentBatches) {
        for (const request of batch) {
          results.push({
            id: request.id,
            error: toError(error),
            data: undefined,
            fromCache: false,
          })
        }
      }
    }
  }

  const resultMap = new Map<string, BatchQueryResult<unknown>>()
  for (const result of results) {
    resultMap.set(result.id, result)
  }

  return requests.map(
    (request) =>
      resultMap.get(request.id) || {
        id: request.id,
        error: new Error('Request not executed'),
        data: undefined,
        fromCache: false,
      },
  )
}

/**
 * Smart batching for subgraph queries
 * Groups queries by chain and protocol version for efficient execution
 */
export async function batchSubgraphQueries(
  chainClient: ApolloClient<NormalizedCacheObject>,
  requests: Array<SubgraphBatchRequest>,
  options: {
    maxBatchSize?: number
    timeout?: number
  } = {},
): Promise<Array<BatchQueryResult<BatchData>>> {
  const maxBatchSize = options.maxBatchSize ?? DEFAULT_CONFIG.maxBatchSize
  const timeout = options.timeout ?? 30000
  const results: Array<BatchQueryResult<BatchData>> = []

  for (let i = 0; i < requests.length; i += maxBatchSize) {
    const batch = requests.slice(i, i + maxBatchSize)
    const batchPromises = batch.map((req) => {
      const query =
        req.query ??
        (req.data && typeof req.data === 'object' && 'kind' in (req.data as object)
          ? (req.data as DocumentNode)
          : undefined)
      const variables = req.variables

      if (!query) {
        return Promise.resolve({
          id: req.id,
          error: new Error('Missing GraphQL DocumentNode for subgraph batch request'),
          data: undefined,
          fromCache: false,
        } satisfies BatchQueryResult<BatchData>)
      }

      return Promise.race([
        chainClient.query({
          query,
          variables,
          fetchPolicy: 'network-only',
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Query timeout')), timeout),
        ),
      ]).then(
        (result): BatchQueryResult<BatchData> => ({
          id: req.id,
          data: result.data,
          error: undefined,
          fromCache: false,
        }),
        (error: unknown): BatchQueryResult<BatchData> => ({
          id: req.id,
          error: toError(error),
          data: undefined,
          fromCache: false,
        }),
      )
    })

    try {
      const batchResults = await Promise.all(batchPromises)
      results.push(...batchResults)
    } catch (error: unknown) {
      getLogger().error(`Batch query failed:`, error)
      for (const req of batch) {
        if (!results.find((r) => r.id === req.id)) {
          results.push({
            id: req.id,
            error: toError(error),
            data: undefined,
            fromCache: false,
          })
        }
      }
    }
  }

  return results
}

/**
 * Clear pending requests (useful for cleanup or testing)
 */
export function clearPendingRequests(): void {
  const size = pendingRequests.size
  pendingRequests.clear()
  getLogger().debug(`Cleared ${size} pending requests`)
}
