import { renderHook, waitFor } from '@testing-library/react'
import { isLocalAnvilForkEnabled } from 'uniswap/src/features/providers/localAnvilRpc'
import { useFundLocalAnvilWalletOnConnect } from 'hooks/useFundLocalAnvilWalletOnConnect'

const mockUseAccount = jest.fn()

jest.mock('hooks/useAccount', () => ({
  useAccount: () => mockUseAccount(),
}))

jest.mock('uniswap/src/features/providers/localAnvilRpc', () => ({
  isLocalAnvilForkEnabled: jest.fn(() => true),
}))

describe('useFundLocalAnvilWalletOnConnect', () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch')
    mockUseAccount.mockReturnValue({ address: undefined, isConnected: false })
    jest.mocked(isLocalAnvilForkEnabled).mockReturnValue(true)
  })

  afterEach(() => {
    fetchSpy.mockRestore()
  })

  it('should POST fund request when wallet connects on local Anvil fork', async () => {
    const address = '0xcFAb08489279A044819d8b83CAD1325114723c59'
    mockUseAccount.mockReturnValue({ address, isConnected: true })
    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ funded: true, skippedAlreadyFunded: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    renderHook(() => useFundLocalAnvilWalletOnConnect())

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/local/anvil/fund',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ address }),
        }),
      )
    })
  })

  it('should not fund when wallet is disconnected', async () => {
    mockUseAccount.mockReturnValue({
      address: '0xcFAb08489279A044819d8b83CAD1325114723c59',
      isConnected: false,
    })

    renderHook(() => useFundLocalAnvilWalletOnConnect())

    await waitFor(() => {
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })
})
