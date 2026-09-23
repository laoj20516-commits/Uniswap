import {
  connectRpcLongTimeout,
  connectRpcShortTimeout,
} from 'utilities/src/time/connect-rpc-timeout-constants.js'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS,
  MAX_REACT_QUERY_CACHE_TIME_MS,
  REACT_QUERY_GC_TIME_MS,
  currentTimeInSeconds,
  inXMinutesUnix,
  isStale,
  reactQueryGcTimeMs,
} from 'utilities/src/time/time'

function expectPositiveIntegerMs(ms: unknown): asserts ms is number {
  expect(typeof ms).toBe('number')
  expect(Number.isInteger(ms)).toBe(true)
  expect(ms).toBeGreaterThan(0)
}

jest.useFakeTimers()

describe('isStale', () => {
  it('returns true if lastUpdated is null', () => {
    expect(isStale(null, 1000)).toBe(true)
  })

  it('returns true if the lastUpdated timestamp is older than the staleTime', () => {
    const now = Date.now()
    jest.spyOn(Date, 'now').mockReturnValue(now)

    const lastUpdated = now - 2000
    const staleTime = 1000

    expect(isStale(lastUpdated, staleTime)).toBe(true)
  })

  it('returns false if the lastUpdated timestamp is newer than the staleTime', () => {
    const now = Date.now()
    jest.spyOn(Date, 'now').mockReturnValue(now)

    const lastUpdated = now - 500
    const staleTime = 1000

    expect(isStale(lastUpdated, staleTime)).toBe(false)
  })

  it('returns false if the lastUpdated timestamp is equal to the staleTime', () => {
    const now = Date.now()
    jest.spyOn(Date, 'now').mockReturnValue(now)

    const lastUpdated = now - 1000
    const staleTime = 1000

    expect(isStale(lastUpdated, staleTime)).toBe(false)
  })
})

describe('currentTimeInSeconds', () => {
  it('returns the current time in seconds', () => {
    const now = Date.now()
    jest.setSystemTime(now) // Ensures that dayjs and Date.now() return the same value

    expect(currentTimeInSeconds()).toBe(Math.floor(now / 1000))
  })
})

describe('CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS', () => {
  it('JSON milliseconds is a positive integer and matches the export', () => {
    const ms = connectRpcLongTimeout.milliseconds
    expectPositiveIntegerMs(ms)
    expect(CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS).toBe(ms)
  })
})

describe('CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS', () => {
  it('JSON milliseconds is a positive integer and matches the export', () => {
    const ms = connectRpcShortTimeout.milliseconds
    expectPositiveIntegerMs(ms)
    expect(CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS).toBe(ms)
  })
})

describe('inXMinutesUnix', () => {
  it('returns current time advanced by x minutes in seconds', () => {
    const now = Date.now()
    jest.setSystemTime(now) // Ensures that dayjs and Date.now() return the same value

    expect(inXMinutesUnix(5)).toBe(Math.floor((now + 5 * 60 * 1000) / 1000))
  })
})

describe('reactQueryGcTimeMs / REACT_QUERY_GC_TIME_MS', () => {
  it('should use zero gcTime under Jest so TanStack Query does not schedule long GC timers', () => {
    expect(REACT_QUERY_GC_TIME_MS).toBe(0)
    expect(reactQueryGcTimeMs(MAX_REACT_QUERY_CACHE_TIME_MS)).toBe(0)
    expect(reactQueryGcTimeMs(60_000)).toBe(0)
  })
})
