import {
  SwapEventTimestampTracker,
  SwapEventType,
} from 'uniswap/src/features/transactions/swap/utils/SwapEventTimestampTracker'
import { setupFakeTimersWithStubbedPerformanceMark } from 'uniswap/src/test/utils'

describe('SwapEventTimestampTracker', () => {
  let fakeTimers: ReturnType<typeof setupFakeTimersWithStubbedPerformanceMark>

  beforeEach(() => {
    fakeTimers = setupFakeTimersWithStubbedPerformanceMark()
    SwapEventTimestampTracker.getInstance().resetForTesting()
  })

  afterEach(() => {
    fakeTimers.restore()
  })

  it('should create a new instance', () => {
    const instance = SwapEventTimestampTracker.getInstance()
    expect(instance).toBeInstanceOf(SwapEventTimestampTracker)
  })

  it('should return the same instance', () => {
    const instance1 = SwapEventTimestampTracker.getInstance()
    const instance2 = SwapEventTimestampTracker.getInstance()
    expect(instance1).toBe(instance2)
  })

  it('should set and get elapsed time', () => {
    jest.advanceTimersByTime(42)
    const instance = SwapEventTimestampTracker.getInstance()
    const elapsed = instance.setElapsedTime(SwapEventType.FirstSwapSuccess)
    expect(elapsed).toBe(42)
    expect(instance.getElapsedTime(SwapEventType.FirstSwapSuccess)).toEqual(42)
  })

  it('should get elapsed time between two events', () => {
    const instance = SwapEventTimestampTracker.getInstance()
    jest.advanceTimersByTime(10)
    const actionTime = instance.setElapsedTime(SwapEventType.FirstSwapAction)
    jest.advanceTimersByTime(25)
    const successTime = instance.setElapsedTime(SwapEventType.FirstSwapSuccess)
    expect(actionTime).toBe(10)
    expect(successTime).toBe(35)
    expect(
      instance.getElapsedTime(SwapEventType.FirstSwapSuccess, SwapEventType.FirstSwapAction),
    ).toEqual(25)
  })

  it('should return undefined if event type not set', () => {
    const instance = SwapEventTimestampTracker.getInstance()
    expect(instance.getElapsedTime(SwapEventType.FirstQuoteFetchStarted)).toBeUndefined()
  })
})
