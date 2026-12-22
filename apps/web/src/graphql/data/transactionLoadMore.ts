import type { MutableRefObject } from 'react'

export type LoadingMoreSlot = MutableRefObject<boolean>

export type TimestampedTransaction = {
  timestamp?: number | null
}

export function areLoadingMoreSlotsIdle(slots: LoadingMoreSlot[]): boolean {
  return slots.every((slot) => !slot.current)
}

export function clearLoadingMoreSlot(slot: LoadingMoreSlot): void {
  slot.current = false
}

/** Invoke `onComplete` when every protocol slot has finished (success, empty page, or network error). */
export function maybeFinishPagedLoad(slots: LoadingMoreSlot[], onComplete?: () => void): void {
  if (areLoadingMoreSlotsIdle(slots)) {
    onComplete?.()
  }
}

export function getLastTransactionTimestampCursor(
  transactions: ReadonlyArray<TimestampedTransaction | null | undefined> | undefined,
): number | undefined {
  if (!transactions?.length) {
    return undefined
  }
  for (let i = transactions.length - 1; i >= 0; i--) {
    const cursor = transactions[i]?.timestamp
    if (typeof cursor === 'number') {
      return cursor
    }
  }
  return undefined
}

export type FetchMoreUpdateQuery<TPrevious, TFetchMore = TPrevious> = (
  previousQueryResult: TPrevious,
  options: { fetchMoreResult?: TFetchMore },
) => TPrevious

/** Minimal Apollo `fetchMore` surface used by transaction pagination helpers. */
export type ApolloFetchMoreLike<TPrevious, TFetchMore = TPrevious> = (options: {
  variables?: Record<string, unknown>
  updateQuery?: FetchMoreUpdateQuery<TPrevious, TFetchMore>
}) => Promise<unknown>

export type ProtocolTransactionFetchMoreConfig<TPrevious, TFetchMore = TPrevious> = {
  slot: LoadingMoreSlot
  transactions?: ReadonlyArray<TimestampedTransaction | null | undefined>
  fetchMore: ApolloFetchMoreLike<TPrevious, TFetchMore>
  buildVariables: (cursor: number) => Record<string, unknown>
  updateQuery: FetchMoreUpdateQuery<TPrevious, TFetchMore>
}

/**
 * Mixed V2/V3/V4 batch entry: each slot keeps its own query type at the call site;
 * the runner erases to `unknown` because TypeScript cannot express a heterogeneous config tuple.
 */
export type MultiProtocolTransactionFetchMoreConfig = ProtocolTransactionFetchMoreConfig<
  unknown,
  unknown
>

/** Preserves per-protocol `fetchMore` / `updateQuery` typing at the hook call site. */
export function protocolTransactionFetchMoreConfig<TPrevious, TFetchMore>(
  config: ProtocolTransactionFetchMoreConfig<TPrevious, TFetchMore>,
): MultiProtocolTransactionFetchMoreConfig {
  return config as MultiProtocolTransactionFetchMoreConfig
}

/** Bridges Apollo `useQuery` `fetchMore` to {@link ApolloFetchMoreLike} at the hook boundary. */
export function asApolloTransactionFetchMore<TPrevious, TFetchMore = TPrevious>(
  fetchMore: unknown,
): ApolloFetchMoreLike<TPrevious, TFetchMore> {
  return fetchMore as ApolloFetchMoreLike<TPrevious, TFetchMore>
}

/**
 * Only paginate protocols that already returned at least one row (valid timestamp cursor).
 * Skips empty lists so we never send `cursor: undefined` on a follow-up page.
 *
 * @returns `true` when at least one protocol fetch started; `false` when nothing to page.
 */
export function runMultiProtocolTransactionFetchMore(
  configs: MultiProtocolTransactionFetchMoreConfig[],
  onComplete?: () => void,
): boolean {
  const activeSlots: LoadingMoreSlot[] = []

  for (const config of configs) {
    const cursor = getLastTransactionTimestampCursor(config.transactions)
    if (cursor === undefined) {
      continue
    }
    activeSlots.push(config.slot)
    config.slot.current = true
    runProtocolFetchMore(
      config.slot,
      activeSlots,
      config.fetchMore,
      {
        variables: config.buildVariables(cursor),
        updateQuery: (prev, options) => {
          const next = config.updateQuery(prev, options)
          clearLoadingMoreSlot(config.slot)
          maybeFinishPagedLoad(activeSlots, onComplete)
          return next
        },
      },
      onComplete,
    )
  }

  if (activeSlots.length === 0) {
    onComplete?.()
    return false
  }

  return true
}

/**
 * Apollo `fetchMore` rejects on network failure and may skip `updateQuery`, leaving loading guards stuck.
 * Always clear the slot in `finally`; call `maybeFinishPagedLoad` when all parallel fetches settle.
 */
export function runProtocolFetchMore<TPrevious, TFetchMore = TPrevious>(
  slot: LoadingMoreSlot,
  allSlots: LoadingMoreSlot[],
  fetchMore: ApolloFetchMoreLike<TPrevious, TFetchMore>,
  options: {
    variables?: Record<string, unknown>
    updateQuery?: FetchMoreUpdateQuery<TPrevious, TFetchMore>
  },
  onComplete?: () => void,
): void {
  void fetchMore(options)
    .catch(() => undefined)
    .finally(() => {
      if (slot.current) {
        clearLoadingMoreSlot(slot)
        maybeFinishPagedLoad(allSlots, onComplete)
      }
    })
}
