import { runCancelableTradingApiRequest } from 'uniswap/src/data/apiClients/tradingApi/runCancelableTradingApiRequest'
import {
  CancelablePromise,
  CancelError,
} from 'uniswap/src/data/tradingApi/__generated__/core/CancelablePromise'

function createDeferredCancelablePromise<T>(): {
  promise: CancelablePromise<T>
  resolve: (value: T) => void
} {
  let resolveFn!: (value: T) => void
  const promise = new CancelablePromise<T>((resolve) => {
    resolveFn = resolve
  })
  return { promise, resolve: resolveFn }
}

describe('runCancelableTradingApiRequest', () => {
  it('should resolve when the request completes without a signal', async () => {
    const { promise, resolve } = createDeferredCancelablePromise<string>()
    resolve('ok')
    await expect(runCancelableTradingApiRequest(promise)).resolves.toBe('ok')
  })

  it('should reject with AbortError when signal is already aborted', async () => {
    const { promise } = createDeferredCancelablePromise<string>()
    const controller = new AbortController()
    controller.abort()

    await expect(runCancelableTradingApiRequest(promise, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
    expect(promise.isCancelled).toBe(true)
  })

  it('should cancel an in-flight request when the signal aborts', async () => {
    const { promise } = createDeferredCancelablePromise<string>()
    const controller = new AbortController()

    const pending = runCancelableTradingApiRequest(promise, controller.signal)
    controller.abort()

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(promise.isCancelled).toBe(true)
  })

  it('should map CancelError to AbortError for React Query', async () => {
    const promise = new CancelablePromise<string>((_resolve, reject) => {
      reject(new CancelError('Request aborted'))
    })

    await expect(runCancelableTradingApiRequest(promise)).rejects.toMatchObject({
      name: 'AbortError',
    })
  })
})
