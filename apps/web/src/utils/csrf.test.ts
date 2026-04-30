import { clearCsrfToken, getCsrfToken, refreshToken, setCsrfToken } from 'utils/csrf'

const mockApiGet = jest.fn()
const mockCsrfClientGet = jest.fn()
const mockIsAxiosError = jest.fn()

jest.mock('utils/api', () => ({
  __esModule: true,
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
  },
}))

jest.mock('axios', () => ({
  __esModule: true,
  default: {
    create: () => ({
      get: (...args: unknown[]) => mockCsrfClientGet(...args),
    }),
    isAxiosError: (...args: unknown[]) => mockIsAxiosError(...args),
  },
}))

describe('csrf utils', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    clearCsrfToken()
  })

  it('returns token from cookie when present', async () => {
    document.cookie = 'csrf-token=cookie-token; path=/;'
    const token = await getCsrfToken()
    expect(token).toBe('cookie-token')
    expect(mockCsrfClientGet).not.toHaveBeenCalled()
  })

  it('fetches csrf token from /api/trading/csrf-token when cookie is missing', async () => {
    document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;'
    mockCsrfClientGet.mockResolvedValueOnce({ data: { token: 'server-token' } })

    const token = await getCsrfToken()

    expect(token).toBe('server-token')
    expect(mockCsrfClientGet).toHaveBeenCalledWith('/trading/csrf-token')
  })

  it('deduplicates concurrent getCsrfToken requests', async () => {
    document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;'
    let resolveRequest: ((value: { data: { token: string } }) => void) | undefined
    const pending = new Promise<{ data: { token: string } }>((resolve) => {
      resolveRequest = resolve
    })
    mockCsrfClientGet.mockReturnValueOnce(pending)

    const p1 = getCsrfToken()
    const p2 = getCsrfToken()
    resolveRequest?.({ data: { token: 'dedup-token' } })

    await expect(p1).resolves.toBe('dedup-token')
    await expect(p2).resolves.toBe('dedup-token')
    expect(mockCsrfClientGet).toHaveBeenCalledTimes(1)
  })

  it('retries main csrf fetch once on 401/403 axios error', async () => {
    document.cookie = 'csrf-token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;'
    mockIsAxiosError.mockReturnValue(true)
    mockCsrfClientGet
      .mockRejectedValueOnce({ response: { status: 401 }, message: 'unauthorized' })
      .mockResolvedValueOnce({ data: { token: 'retried-token' } })

    const token = await getCsrfToken()

    expect(token).toBe('retried-token')
    expect(mockCsrfClientGet).toHaveBeenCalledTimes(2)
  })

  it('refreshToken clears cached token and fetches a new one', async () => {
    setCsrfToken('old-token')
    mockCsrfClientGet.mockResolvedValueOnce({ data: { token: 'new-token' } })

    const token = await refreshToken()

    expect(token).toBe('new-token')
    expect(mockCsrfClientGet).toHaveBeenCalledWith('/trading/csrf-token')
  })
})
