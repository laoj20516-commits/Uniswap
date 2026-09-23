/**
 * Request-scoped batching for Token.project field resolvers.
 * Defers per-token batchQueryTokenProjects([one]) into one batch per GraphQL request tick.
 */

import type { GraphQLContext } from '../server.js'
import {
  batchQueryTokenProjects,
  type TokenInput,
  type TokenProjectBatchQueryOptions,
  type TokenProjectBatchResult,
} from './tokenProjectBatchService.js'

interface PendingEntry {
  token: TokenInput
  options: TokenProjectBatchQueryOptions
  resolve: (result: TokenProjectBatchResult) => void
  reject: (error: unknown) => void
}

const pendingByContext = new WeakMap<GraphQLContext, PendingEntry[]>()
const flushScheduled = new WeakMap<GraphQLContext, boolean>()

function resultKey(token: TokenInput): string {
  return `${token.chain}:${String(token.address || '').toLowerCase()}`
}

async function flushContext(context: GraphQLContext): Promise<void> {
  flushScheduled.set(context, false)
  const pending = pendingByContext.get(context)
  if (!pending?.length) {
    return
  }
  pendingByContext.set(context, [])

  const tokens = pending.map((entry) => entry.token)
  const options = pending[0]?.options ?? {}

  try {
    const results = await batchQueryTokenProjects(tokens, options)
    const resultMap = new Map<string, TokenProjectBatchResult>()
    for (const result of results) {
      resultMap.set(resultKey(result.tokenInput), result)
    }
    for (const entry of pending) {
      entry.resolve(
        resultMap.get(resultKey(entry.token)) ?? {
          project: undefined,
          tokenInput: entry.token,
          error: 'Query failed',
        },
      )
    }
  } catch (error) {
    for (const entry of pending) {
      entry.reject(error)
    }
  }
}

function scheduleFlush(context: GraphQLContext): void {
  if (flushScheduled.get(context)) {
    return
  }
  flushScheduled.set(context, true)
  setImmediate(() => {
    void flushContext(context)
  })
}

/**
 * Queue a Token.project lookup; coalesced with other fields in the same request.
 */
export function loadTokenProjectForRequest(
  context: GraphQLContext,
  token: TokenInput,
  options: TokenProjectBatchQueryOptions = {},
): Promise<TokenProjectBatchResult> {
  return new Promise((resolve, reject) => {
    let queue = pendingByContext.get(context)
    if (!queue) {
      queue = []
      pendingByContext.set(context, queue)
    }
    queue.push({ token, options, resolve, reject })
    scheduleFlush(context)
  })
}
