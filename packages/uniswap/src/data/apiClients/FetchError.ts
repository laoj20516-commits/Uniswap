export class FetchError extends Error {
  response: Response
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  constructor({ response, data, cause }: { response: Response; data?: any; cause?: unknown }) {
    super(`Response status: ${response?.status ?? 'unknown'}`)
    this.name = 'FetchError'
    this.response = response
    this.data = data
    this.cause = cause
  }
}

/** Map axios/network failures into {@link FetchError} (Trading API clients use axios, not fetch). */
export function createFetchErrorFromAxios(err: unknown): FetchError {
  const axiosErr = err as {
    response?: { status: number; data?: unknown }
    code?: string
  }
  const status = axiosErr.response?.status ?? (axiosErr.code === 'ECONNABORTED' ? 504 : 0)
  const response = {
    status,
    ok: status >= 200 && status < 300,
  } as Response
  return new FetchError({
    response,
    data: axiosErr.response?.data,
    cause: err,
  })
}

export function isRateLimitFetchError(error: unknown): boolean {
  return (
    error instanceof FetchError &&
    !!error.response?.status &&
    // This checks for our backend non-standard rate limit error codes.
    error.response.status >= 412 &&
    error.response.status <= 429
  )
}

export function is404Error(error: unknown): boolean {
  return error instanceof FetchError && !!error.response?.status && error.response.status === 404
}
