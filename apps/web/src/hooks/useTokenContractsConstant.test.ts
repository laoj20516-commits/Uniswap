import { useTokenContractsConstant } from 'hooks/useTokenContractsConstant'
import { useWagmiReadContracts } from 'hooks/wagmiHooks'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { createMockWagmiReadContractsSuccess } from 'test-utils/wagmiHookTestDoubles'

jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiReadContracts: jest.fn(),
}))

const USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const WETH_OPTIMISM = '0x4200000000000000000000000000000000000006'

describe('useTokenContractsConstant', () => {
  beforeEach(() => {
    mocked(useWagmiReadContracts).mockReturnValue(createMockWagmiReadContractsSuccess(undefined))
  })

  it('returns an empty array without surfacing undefined when there are no tokens', async () => {
    const { result } = await renderHookAndFlush(() => useTokenContractsConstant([], 'symbol'))

    expect(result.current).toEqual([])
    expect(useWagmiReadContracts).toHaveBeenCalledWith({
      contracts: [],
    })
  })

  it('maps each token to a per-chain erc20 read with the requested function name', async () => {
    const wagmiResults = [{ result: 'USDC' }, { result: 'WETH' }]
    mocked(useWagmiReadContracts).mockReturnValue(createMockWagmiReadContractsSuccess(wagmiResults))

    await renderHookAndFlush(() =>
      useTokenContractsConstant([USDC_MAINNET, WETH_OPTIMISM], 'symbol'),
    )

    expect(useWagmiReadContracts).toHaveBeenCalledWith({
      contracts: [
        expect.objectContaining({
          address: USDC_MAINNET,
          functionName: 'symbol',
        }),
        expect.objectContaining({
          address: WETH_OPTIMISM,
          functionName: 'symbol',
        }),
      ],
    })
  })

  it('returns wagmi read contract data for non-empty token lists', async () => {
    const wagmiResults = [{ result: 'DAI' }]
    mocked(useWagmiReadContracts).mockReturnValue(createMockWagmiReadContractsSuccess(wagmiResults))

    const { result } = await renderHookAndFlush(() =>
      useTokenContractsConstant([USDC_MAINNET], 'decimals'),
    )

    expect(result.current).toEqual([
      { result: 'DAI', status: 'success', error: undefined },
    ])
  })

  it('forwards name and totalSupply field selectors to wagmi', async () => {
    mocked(useWagmiReadContracts).mockReturnValue(createMockWagmiReadContractsSuccess([{ result: 'Token' }]))

    await renderHookAndFlush(() => useTokenContractsConstant([USDC_MAINNET], 'name'))
    expect(useWagmiReadContracts).toHaveBeenLastCalledWith({
      contracts: [expect.objectContaining({ functionName: 'name' })],
    })

    await renderHookAndFlush(() => useTokenContractsConstant([USDC_MAINNET], 'totalSupply'))
    expect(useWagmiReadContracts).toHaveBeenLastCalledWith({
      contracts: [expect.objectContaining({ functionName: 'totalSupply' })],
    })
  })
})
