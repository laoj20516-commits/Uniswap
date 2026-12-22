import { renderHook } from 'test-utils/renderHookUnit'
import { CurrencyAmount, V2_FACTORY_ADDRESSES } from '@uniswap/sdk-core'
import IUniswapV2PairJson from '@uniswap/v2-core/build/IUniswapV2Pair.json'
import { Pair, computePairAddress } from '@laotl5342/v2-sdk'
import {
  PairState,
  computeV2PairStates,
  useV2Pair,
  useV2Pairs,
} from 'hooks/useV2Pairs'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { DAI, WETH } from 'uniswap/src/test/fixtures'
import { createMockV2GetReservesReadContractsSuccess } from 'test-utils/wagmiHookTestDoubles'
import { useReadContracts } from 'wagmi'

jest.mock('wagmi', () => ({
  useReadContracts: jest.fn(),
}))

const useReadContractsMock = jest.mocked(useReadContracts)

const WETH_DAI_PAIR_ADDRESS = computePairAddress({
  factoryAddress: V2_FACTORY_ADDRESSES[UniverseChainId.Mainnet],
  tokenA: WETH.wrapped,
  tokenB: DAI.wrapped,
})

describe('computeV2PairStates', () => {
  const tokens: [[typeof WETH.wrapped, typeof DAI.wrapped]] = [[WETH.wrapped, DAI.wrapped]]

  it('should return loading state when reserves are loading', () => {
    expect(computeV2PairStates(1, tokens, undefined, true)).toEqual([[PairState.LOADING, null]])
  })

  it('should return invalid state when tokens are missing', () => {
    expect(computeV2PairStates(1, [[undefined, DAI.wrapped]], [], false)).toEqual([
      [PairState.INVALID, null],
    ])
  })

  it('should return invalid state when both tokens are the same', () => {
    expect(computeV2PairStates(1, [[WETH.wrapped, WETH.wrapped]], [], false)).toEqual([
      [PairState.INVALID, null],
    ])
  })

  it('should return not exists when getReserves returns no result', () => {
    expect(computeV2PairStates(1, tokens, [{ result: undefined }], false)).toEqual([
      [PairState.NOT_EXISTS, null],
    ])
  })

  it('should return an existing pair sorted by token order', () => {
    const reserve0 = 1_000_000_000_000_000_000n
    const reserve1 = 2_000_000_000_000_000_000n

    const [pairState, pair] = computeV2PairStates(
      1,
      tokens,
      [{ result: [reserve0, reserve1, 1_700_000_000] }],
      false,
    )[0]

    expect(pairState).toBe(PairState.EXISTS)
    expect(pair).toBeTruthy()

    const [token0, token1] = WETH.wrapped.sortsBefore(DAI.wrapped)
      ? [WETH.wrapped, DAI.wrapped]
      : [DAI.wrapped, WETH.wrapped]

    expect(pair?.reserve0).toEqual(CurrencyAmount.fromRawAmount(token0, reserve0.toString()))
    expect(pair?.reserve1).toEqual(CurrencyAmount.fromRawAmount(token1, reserve1.toString()))
  })
})

describe('useV2Pairs', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useReadContractsMock.mockReturnValue(
      createMockV2GetReservesReadContractsSuccess([
        { result: [1_000_000_000_000_000_000n, 2_000_000_000_000_000_000n, 0] },
      ]),
    )
  })

  it('should read reserves with the shared IUniswapV2Pair ABI', () => {
    renderHook(() => useV2Pairs([[WETH, DAI]]), { strictMode: false })

    expect(useReadContractsMock).toHaveBeenCalledTimes(1)
    const { contracts } = useReadContractsMock.mock.calls.at(-1)![0] as {
      contracts: {
        abi: typeof IUniswapV2PairJson.abi
        functionName: string
        address: string
        chainId: number
      }[]
    }

    expect(contracts).toHaveLength(1)
    expect(contracts[0]?.abi).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'getReserves', type: 'function' })]),
    )
    expect(contracts[0]?.functionName).toBe('getReserves')
    expect(contracts[0]?.address).toBe(WETH_DAI_PAIR_ADDRESS)
    expect(contracts[0]?.chainId).toBe(UniverseChainId.Mainnet)
  })

  it('should map reserve reads into existing pairs', () => {
    const { result } = renderHook(() => useV2Pairs([[WETH, DAI]]))

    expect(result.current[0]?.[0]).toBe(PairState.EXISTS)
    expect(result.current[0]?.[1]).toBeInstanceOf(Pair)
  })

  it('should keep contract array length aligned when pair address is missing', () => {
    renderHook(() => useV2Pairs([[undefined, DAI]]))

    const { contracts } = useReadContractsMock.mock.calls[0][0] as {
      contracts: { address: string; abi: typeof IUniswapV2PairJson.abi; functionName: string }[]
    }

    expect(contracts).toHaveLength(1)
    expect(contracts[0]?.address).toBe('0x')
    expect(contracts[0]?.abi).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'getReserves', type: 'function' })]),
    )
    expect(contracts[0]?.functionName).toBe('getReserves')
  })
})

describe('useV2Pair', () => {
  it('should delegate to useV2Pairs for a single token pair', () => {
    useReadContractsMock.mockReturnValue(
      createMockV2GetReservesReadContractsSuccess([
        { result: [500_000_000_000_000_000n, 750_000_000_000_000_000n, 0] },
      ]),
    )

    const { result } = renderHook(() => useV2Pair(WETH, DAI))

    expect(result.current[0]).toBe(PairState.EXISTS)
    expect(result.current[1]).toBeTruthy()
  })
})
