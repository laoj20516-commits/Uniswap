/**
 * Batch Query Optimizer
 *
 * Provides advanced batch querying optimizations including:
 * - Request deduplication
 * - Smart batching based on query complexity
 * - Concurrent request limiting
 * - Request merging for similar queries
 */

import { getLogger } from '../../utils/logger.js'
import type { ApolloClient, NormalizedCacheObject } from '@apollo/client/core'
import type { DocumentNode } from '@apollo/client/core'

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
  deduplicationWindow: 100, // 100ms window for deduplication
  mergeSimilar: true,
}

// Pending requests map: <requestKey, Promise<result>>
const pendingRequests = new Map<string, Promise<BatchQueryResult<unknown | unknown[]>>>()

// Request queue with priority
/**
 * Deduplicate requests - if the same request is made multiple times within a window,
 * return the same promise
 */
export function deduplicateRequest(
  key: string,
  fetchFn: () => Promise<BatchQueryResult<unknown | unknown[]>>
): Promise<BatchQueryResult<unknown | unknown[]>> {
  // Check if there's already a pending request for this key
  const existing = pendingRequests.get(key)
  if (existing) {
    getLogger().debug(`Request deduplicated: ${key}`)
    return existing
  }

  // Create new request
  const promise: Promise<BatchQueryResult<unknown | unknown[]>> = fetchFn().then((result) => {
    return {
      id: key,
      data: result.data as unknown as  BatchQueryResult<unknown | unknown[]>['data'],
      error: result.error as BatchQueryResult<unknown | unknown[]>['error'] | undefined,
      fromCache: result.fromCache,
    }
  }).catch((error) => {
    return {
      id: key,
      error: error instanceof Error ? (error as unknown as BatchQueryResult<unknown | unknown[]>['error']) : (new Error(String(error)) as unknown as BatchQueryResult<unknown | unknown[]>['error']),
      data: undefined as unknown as BatchQueryResult<unknown | unknown[]>['data'],
      fromCache: false as unknown as BatchQueryResult<unknown | unknown[]>['fromCache'] | false,
    }
  }).finally(() => {
    // Clean up after request completes (with small delay for deduplication window)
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
  requests: Array<BatchQueryResult<unknown | unknown[]>>
): Array<BatchQueryResult<unknown | unknown[]>> {
  if (!DEFAULT_CONFIG.mergeSimilar) {
    return requests
  }

  // Group by query type (extracted from request.data if it's a DocumentNode)
  const byQueryType = new Map<string, Array<BatchQueryResult<unknown | unknown[]>>>()
  for (const request of requests) {
    // Try to extract query name from request.data if it's a DocumentNode
    // Note: BatchQueryResult.data may contain various types, not necessarily DocumentNode
    const queryKey = (request.data as unknown as { definitions?: { name?: { value?: string } }[] })?.definitions?.[0]?.name?.value || 'unknown'
    if (!byQueryType.has(queryKey)) {
      byQueryType.set(queryKey, [])
    }
    byQueryType.get(queryKey)!.push(request)
  }

  // For now, just return original requests grouped by query type
  // Actual merging would require restructuring BatchQueryResult to include query DocumentNode
  // which is handled differently in batchQuery.ts
  const mergedRequests: Array<BatchQueryResult<unknown | unknown[]>> = []
  for (const [, requests] of byQueryType) {
    mergedRequests.push(...requests)
  }
  return mergedRequests
}

/**
 * Execute batch requests with concurrency control
 */
export async function executeBatch(
  requests: Array<BatchQueryResult<unknown>>,
  executeFn: (batch: Array<BatchQueryResult<unknown>>) => Promise<Array<BatchQueryResult<unknown>>>,
  config: Partial<BatchQueryConfig> = {}
): Promise<Array<BatchQueryResult<unknown>>> {
  const opts = { ...DEFAULT_CONFIG, ...config }

  if (requests.length === 0) {
    return []
  }

  // Merge similar queries if enabled
  const processedRequests = mergeSimilarQueries(requests)

  // Sort by priority (higher first)
  processedRequests.sort((a, b) => ((b.data as unknown as { priority?: number } | undefined)?.priority || 0) - ((a.data as unknown as { priority?: number } | undefined)?.priority || 0))

  // Split into batches
  const batches: Array<Array<BatchQueryResult<unknown>>> = []
  for (let i = 0; i < processedRequests.length; i += opts.maxBatchSize) {
    batches.push(processedRequests.slice(i, i + opts.maxBatchSize))
  }

  getLogger().debug(`Executing ${processedRequests.length} requests in ${batches.length} batches`, {
    maxBatchSize: opts.maxBatchSize,
    maxConcurrency: opts.maxConcurrency,
  })

  // Execute batches with concurrency limit
  const results: Array<BatchQueryResult<unknown>> = []
  for (let i = 0; i < batches.length; i += opts.maxConcurrency) {
    const concurrentBatches = batches.slice(i, i + opts.maxConcurrency)
    const batchPromises = concurrentBatches.map((batch) => executeFn(batch))

    try {
      const batchResults = await Promise.all(batchPromises)
      results.push(...batchResults.flat())
    } catch (error) {
      getLogger().error(`Error executing batches ${i}-${i + concurrentBatches.length}:`, error)
      // Mark all requests in failed batches as errored
      for (const batch of concurrentBatches) {
        for (const request of batch) {
          results.push({
            id: request.id,
            error: error instanceof Error ? error : new Error(String(error)),
            data: undefined as unknown as BatchQueryResult<unknown>['data'],
            fromCache: false,
          })
        }
      }
    }
  }

  // Map results back to original request order
  const resultMap = new Map<string, BatchQueryResult<unknown>>()
  for (const result of results) {
    resultMap.set(result.id, result)
  }

  return requests.map((request) => resultMap.get(request.id) || {
    id: request.id,
    error: (new Error('Request not executed') as unknown as BatchQueryResult<unknown>['error']),
    data: undefined as unknown as BatchQueryResult<unknown>['data'],
    fromCache: false,
  })
}

/**
 * Smart batching for subgraph queries
 * Groups queries by chain and protocol version for efficient execution
 */
export async function batchSubgraphQueries(
  chainClient: ApolloClient<NormalizedCacheObject>,
  requests: Array<BatchQueryResult<unknown>>,
  options: {
    maxBatchSize?: number
    timeout?: number
  } = {}
): Promise<Array<BatchQueryResult<unknown | unknown[]>>> {
  const { maxBatchSize = DEFAULT_CONFIG.maxBatchSize, timeout = 30000 } = { maxBatchSize: DEFAULT_CONFIG.maxBatchSize as number, timeout: 30000 as number, ...options }
  const results: Array<BatchQueryResult<unknown | unknown[]>> = []

  // Execute in batches
  for (let i = 0; i < requests.length; i += maxBatchSize) {
    const batch = requests.slice(i, i + maxBatchSize)
    const batchPromises = batch.map((req) =>
      Promise.race([
        chainClient.query({
          query: req.data as unknown as DocumentNode,
          variables: (req.data as unknown as { variables?: Record<string, unknown> } | undefined)?.variables as Record<string, unknown> | undefined,
          fetchPolicy: 'network-only',
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Query timeout')), timeout)
        ),
      ]).then(
        (result) => ({
          id: req.id,
          data: result.data as unknown as BatchQueryResult<unknown | unknown[]>['data'],
          error: undefined as unknown as BatchQueryResult<unknown | unknown[]>['error'],
          fromCache: false as unknown as BatchQueryResult<unknown | unknown[]>['fromCache'] | false,
        }),
        (error) => ({
          id: req.id,
          error: error instanceof Error ? (error as unknown as BatchQueryResult<unknown | unknown[]>['error']) : (new Error(String(error)) as unknown as BatchQueryResult<unknown | unknown[]>['error']),
          data: undefined as unknown as BatchQueryResult<unknown | unknown[]>['data'],
          fromCache: false as unknown as BatchQueryResult<unknown | unknown[]>['fromCache'] | false,
        })
      )
    )

    try {
      const batchResults = await Promise.all(batchPromises)
      results.push(...batchResults.map((result) => ({
        id: result.id,
        data: result.data as unknown as BatchQueryResult<unknown | unknown[]>['data'] | undefined,
        error: result.error as BatchQueryResult<unknown | unknown[]>['error'] | undefined,
        fromCache: result.fromCache as BatchQueryResult<unknown | unknown[]>['fromCache'] | false,
      })))
    } catch (error) {
      getLogger().error(`Batch query failed:`, error)
      // Mark remaining requests as errored
      for (const req of batch) {
        if (!results.find((r) => r.id === req.id)) {
          results.push({
            id: req.id,
            error: error instanceof Error ? error : (new Error(String(error)) as unknown as BatchQueryResult<unknown | unknown[]>['error']),
            data: undefined as unknown as BatchQueryResult<unknown | unknown[]>['data'],
            fromCache: false as unknown as BatchQueryResult<unknown | unknown[]>['fromCache'] | false,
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

