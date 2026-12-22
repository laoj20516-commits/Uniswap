import {
  areLoadingMoreSlotsIdle,
  clearLoadingMoreSlot,
  getLastTransactionTimestampCursor,
  maybeFinishPagedLoad,
  protocolTransactionFetchMoreConfig,
  runMultiProtocolTransactionFetchMore,
  runProtocolFetchMore,
  type LoadingMoreSlot,
} from 'graphql/data/transactionLoadMore'

function slot(initial = false): LoadingMoreSlot {
  return { current: initial }
}

describe('transactionLoadMore', () => {
  it('should call onComplete when all loading slots are idle', () => {
    const onComplete = jest.fn()
    maybeFinishPagedLoad([slot(false), slot(false)], onComplete)
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('should not call onComplete while any slot is still loading', () => {
    const onComplete = jest.fn()
    maybeFinishPagedLoad([slot(false), slot(true)], onComplete)
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('should clear slot and finish when fetchMore rejects', async () => {
    const s1 = slot(true)
    const s2 = slot(true)
    const onComplete = jest.fn()
    const fetchMore = jest.fn().mockRejectedValue(new Error('network'))

    runProtocolFetchMore(s1, [s1, s2], fetchMore, { variables: { cursor: 1 } }, onComplete)

    await Promise.resolve()
    await Promise.resolve()

    expect(fetchMore).toHaveBeenCalled()
    expect(s1.current).toBe(false)
    expect(onComplete).not.toHaveBeenCalled()

    clearLoadingMoreSlot(s2)
    maybeFinishPagedLoad([s1, s2], onComplete)
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('should not double-finish when updateQuery already cleared the slot', async () => {
    const s1 = slot(true)
    const onComplete = jest.fn()
    const fetchMore = jest.fn().mockResolvedValue({})

    runProtocolFetchMore(
      s1,
      [s1],
      fetchMore,
      {
        updateQuery: (prev) => {
          clearLoadingMoreSlot(s1)
          maybeFinishPagedLoad([s1], onComplete)
          return prev
        },
      },
      onComplete,
    )

    await Promise.resolve()
    await Promise.resolve()

    expect(s1.current).toBe(false)
    expect(onComplete).toHaveBeenCalledTimes(1)
  })

  it('areLoadingMoreSlotsIdle should reflect slot state', () => {
    expect(areLoadingMoreSlotsIdle([slot(false), slot(false)])).toBe(true)
    expect(areLoadingMoreSlotsIdle([slot(true), slot(false)])).toBe(false)
  })

  it('getLastTransactionTimestampCursor should return undefined for empty lists', () => {
    expect(getLastTransactionTimestampCursor([])).toBeUndefined()
    expect(getLastTransactionTimestampCursor(undefined)).toBeUndefined()
  })

  it('getLastTransactionTimestampCursor should use the last row timestamp', () => {
    expect(getLastTransactionTimestampCursor([{ timestamp: 1 }, { timestamp: 99 }])).toBe(99)
  })

  it('runMultiProtocolTransactionFetchMore should only fetch protocols with a cursor', () => {
    const active = slot(false)
    const empty = slot(false)
    const fetchActive = jest.fn().mockResolvedValue({})
    const fetchEmpty = jest.fn().mockResolvedValue({})
    const onComplete = jest.fn()

    const started = runMultiProtocolTransactionFetchMore(
      [
        protocolTransactionFetchMoreConfig({
          slot: active,
          transactions: [{ timestamp: 42 }],
          fetchMore: fetchActive,
          buildVariables: (cursor) => ({ cursor }),
          updateQuery: (prev) => prev,
        }),
        protocolTransactionFetchMoreConfig({
          slot: empty,
          transactions: [],
          fetchMore: fetchEmpty,
          buildVariables: (cursor) => ({ cursor }),
          updateQuery: (prev) => prev,
        }),
      ],
      onComplete,
    )

    expect(started).toBe(true)
    expect(fetchActive).toHaveBeenCalledWith(
      expect.objectContaining({ variables: { cursor: 42 } }),
    )
    expect(fetchEmpty).not.toHaveBeenCalled()
    expect(active.current).toBe(true)
    expect(empty.current).toBe(false)
  })

  it('runMultiProtocolTransactionFetchMore should complete immediately when nothing to page', () => {
    const onComplete = jest.fn()
    const started = runMultiProtocolTransactionFetchMore(
      [
        protocolTransactionFetchMoreConfig({
          slot: slot(false),
          transactions: [],
          fetchMore: jest.fn(),
          buildVariables: (cursor) => ({ cursor }),
          updateQuery: (prev) => prev,
        }),
      ],
      onComplete,
    )
    expect(started).toBe(false)
    expect(onComplete).toHaveBeenCalledTimes(1)
  })
})
