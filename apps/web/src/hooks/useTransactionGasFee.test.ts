import { GasSpeed, useTransactionGasFee } from 'hooks/useTransactionGasFee'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { useTransactionGasFee as useSharedTransactionGasFee } from 'uniswap/src/features/gas/hooks'

jest.mock('uniswap/src/features/gas/hooks', () => ({
  useTransactionGasFee: jest.fn(),
}))

const mockedSharedGasFee = useSharedTransactionGasFee as jest.MockedFunction<
  typeof useSharedTransactionGasFee
>

describe('useTransactionGasFee', () => {
  afterEach(() => {
    mockedSharedGasFee.mockReset()
  })

  it('should skip shared gas query when tx has no chainId (GasFeeRequestSchema required)', async () => {
    mockedSharedGasFee.mockReturnValue({
      value: undefined,
      isLoading: false,
      error: null,
    })

    await renderHookAndFlush(() =>
      useTransactionGasFee({ to: '0x1111111111111111111111111111111111111111', data: '0x' }, GasSpeed.Normal),
    )

    expect(mockedSharedGasFee).toHaveBeenCalledWith(
      expect.objectContaining({ to: '0x1111111111111111111111111111111111111111' }),
      true,
    )
  })

  it('should use shared UniswapApiClient gas path when chainId is present', async () => {
    mockedSharedGasFee.mockReturnValue({
      value: '1',
      isLoading: false,
      error: null,
      params: {
        maxFeePerGas: '1',
        maxPriorityFeePerGas: '1',
        gasLimit: '21000',
      },
    })

    const tx = {
      chainId: 1,
      to: '0x1111111111111111111111111111111111111111',
      data: '0x',
    }

    const { result } = await renderHookAndFlush(() => useTransactionGasFee(tx, GasSpeed.Normal))

    expect(mockedSharedGasFee).toHaveBeenCalledWith(tx, false)
    expect(result.current.value).toBe('1')
    expect(result.current.params).toEqual({
      maxFeePerGas: '1',
      maxPriorityFeePerGas: '1',
      gasLimit: '21000',
    })
  })
})
