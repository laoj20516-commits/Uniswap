import { waitFor } from '@testing-library/react'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import { useUnitagsUsernameQuery } from 'uniswap/src/data/apiClients/unitagsApi/useUnitagsUsernameQuery'
import { renderHookWithProviders } from 'uniswap/src/test/render'

const mockFetchUsername = jest.fn()

jest.mock('uniswap/src/data/apiClients/unitagsApi/UnitagsApiClient', () => ({
  fetchUsername: (...args: unknown[]): Promise<unknown> => mockFetchUsername(...args),
}))

describe('useUnitagsUsernameQuery', () => {
  beforeEach(() => {
    mockFetchUsername.mockReset()
  })

  it('should pass AbortSignal to fetchUsername', async () => {
    mockFetchUsername.mockResolvedValueOnce({ available: true, requiresEnsMatch: false })

    const { result } = renderHookWithProviders(() =>
      useUnitagsUsernameQuery({ params: { username: 'alice' } }),
    )

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true)
    })

    expect(mockFetchUsername).toHaveBeenCalledWith(
      { username: 'alice' },
      expect.any(AbortSignal),
    )
  })

  it('should retry when fetch fails with axios-timeout FetchError (504)', async () => {
    mockFetchUsername
      .mockRejectedValueOnce(
        new FetchError({
          response: { status: 504, ok: false } as Response,
        }),
      )
      .mockResolvedValueOnce({ available: true, requiresEnsMatch: false })

    const { result } = renderHookWithProviders(() =>
      useUnitagsUsernameQuery({ params: { username: 'bob' } }),
    )

    await waitFor(
      () => {
        expect(result.current.isSuccess).toBe(true)
      },
      { timeout: 5_000 },
    )
    expect(result.current.data?.available).toBe(true)
  })
})
