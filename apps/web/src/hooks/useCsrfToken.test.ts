import { act, renderHook, waitFor } from '@testing-library/react'
import { useCsrfToken } from 'hooks/useCsrfToken'
import { clearCsrfToken, getCsrfToken } from 'utils/csrf'
import { mocked } from 'test-utils/mocked'

jest.mock('utils/csrf', () => ({
  getCsrfToken: jest.fn(),
  clearCsrfToken: jest.fn(),
}))

describe('useCsrfToken', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should load token on mount when getCsrfToken succeeds', async () => {
    mocked(getCsrfToken).mockResolvedValue('csrf-from-effect')

    const { result } = renderHook(() => useCsrfToken())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
    expect(result.current.token).toBe('csrf-from-effect')
    expect(result.current.error).toBeNull()
    expect(getCsrfToken).toHaveBeenCalledTimes(1)
  })

  it('should set error and clear token when getCsrfToken throws on mount', async () => {
    mocked(getCsrfToken).mockRejectedValue(new Error('network'))

    const { result } = renderHook(() => useCsrfToken())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
    expect(result.current.token).toBeNull()
    expect(result.current.error?.message).toBe('network')
  })

  it('should wrap non-Error rejections on mount', async () => {
    mocked(getCsrfToken).mockRejectedValue('bad')

    const { result } = renderHook(() => useCsrfToken())

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
    expect(result.current.error?.message).toBe('Failed to fetch CSRF token')
  })

  it('should return refreshed token and update state without waiting for re-render', async () => {
    mocked(getCsrfToken).mockResolvedValueOnce('first').mockResolvedValueOnce('second')

    const { result } = renderHook(() => useCsrfToken())

    await waitFor(() => expect(result.current.token).toBe('first'))

    let returned: string | null = null
    await act(async () => {
      returned = await result.current.refreshToken()
    })

    expect(clearCsrfToken).toHaveBeenCalled()
    expect(returned).toBe('second')
    await waitFor(() => expect(result.current.token).toBe('second'))
    expect(result.current.error).toBeNull()
  })

  it('should return null from refreshToken and set error when getCsrfToken fails', async () => {
    mocked(getCsrfToken).mockResolvedValueOnce('ok').mockRejectedValueOnce(new Error('refresh-fail'))

    const { result } = renderHook(() => useCsrfToken())

    await waitFor(() => expect(result.current.token).toBe('ok'))

    let returned: string | null = null
    await act(async () => {
      returned = await result.current.refreshToken()
    })

    expect(returned).toBeNull()
    expect(result.current.error?.message).toBe('refresh-fail')
    expect(result.current.token).toBeNull()
  })
})
