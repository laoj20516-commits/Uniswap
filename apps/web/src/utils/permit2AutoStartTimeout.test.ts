import { PERMIT2_FLOW_PRECONDITION_MESSAGES } from 'utils/permit2FlowErrors'
import { racePermitFlowStartWithTimeout } from 'utils/permit2AutoStartTimeout'

describe('racePermitFlowStartWithTimeout', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('should resolve when start completes before timeout', async () => {
    const start = jest.fn(async () => {
      await Promise.resolve()
    })

    const pending = racePermitFlowStartWithTimeout(start, 5_000, 1_000)
    await jest.runAllTimersAsync()
    await expect(pending).resolves.toBeUndefined()
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('should not reject on timeout when start completes during submit grace', async () => {
    let resolveSubmit: (() => void) | undefined
    const start = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve
        }),
    )

    const pending = racePermitFlowStartWithTimeout(start, 1_000, 5_000)

    await jest.advanceTimersByTimeAsync(1_000)
    resolveSubmit?.()
    await jest.advanceTimersByTimeAsync(0)

    await expect(pending).resolves.toBeUndefined()
  })

  it('should reject with timeout when start is still pending after grace', async () => {
    const start = jest.fn(
      () =>
        new Promise<void>(() => {
          /* never settles */
        }),
    )

    // Same contract as production `await racePermitFlowStartWithTimeout(...)`: register the
    // rejection handler before macrotask timers settle the promise.
    const pending = racePermitFlowStartWithTimeout(start, 1_000, 500)
    void jest.advanceTimersByTimeAsync(1_500)
    return expect(pending).rejects.toThrow(
      PERMIT2_FLOW_PRECONDITION_MESSAGES.FLOW_START_TIMEOUT,
    )
  })

  it('should propagate start rejection without waiting for timeout', async () => {
    jest.useRealTimers()

    const start = jest.fn(() => Promise.reject(new Error('sign rejected')))

    await expect(racePermitFlowStartWithTimeout(start, 5_000, 1_000)).rejects.toThrow('sign rejected')
  })
})
