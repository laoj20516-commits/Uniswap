import { Interface } from '@ethersproject/abi'
import { BigNumber } from '@ethersproject/bignumber'
import { formatBytes32String } from '@ethersproject/strings'
import { describe, expect, it } from '@jest/globals'
import { ChainId } from '@uniswap/sdk-core'

import { IMulticallProvider, Result } from '../../../src/providers/multicall-provider'
import { TokenProvider, USDT_MAINNET } from '../../../src/providers/token-provider'
import { IERC20Metadata__factory } from '../../../src/types/v3/factories/interfaces/IERC20Metadata__factory'

const AVT = '0x0d88ed6e74bbfd96b831231638b66c05571e824f'
const USDT = USDT_MAINNET.address.toLowerCase()

const STRING_IFACE = IERC20Metadata__factory.createInterface()
const BYTES32_IFACE = new Interface([
  {
    inputs: [],
    name: 'symbol',
    outputs: [{ internalType: 'bytes32', name: '', type: 'bytes32' }],
    stateMutability: 'view',
    type: 'function',
  },
])

/** Raw bytes32 return for symbol "AVT" (legacy ERC-20: left-aligned, null-padded right). */
function encodeBytes32SymbolRaw(symbol: string): string {
  return formatBytes32String(symbol)
}

/** ABI-encoded string return (offset + length + data), e.g. USDT. */
function encodeAbiStringSymbol(symbol: string): string {
  return STRING_IFACE.encodeFunctionResult('symbol', [symbol])
}

function asTupleResult<TReturn>(value: unknown): Result<TReturn> {
  return { success: true, result: value as TReturn }
}

/**
 * Simulates UniswapMulticallProvider after per-result decode isolation:
 * AVT string-ABI decode fails (raw bytes32 returnData preserved);
 * USDT string-ABI succeeds.
 */
class MixedSymbolMulticallStub implements IMulticallProvider {
  public async callSameFunctionOnMultipleContracts<TFunctionParams extends unknown[] | undefined, TReturn>({
    addresses,
    contractInterface,
    functionName,
  }: {
    addresses: string[]
    contractInterface: Interface
    functionName: string
    functionParams?: TFunctionParams
  }): Promise<{ blockNumber: BigNumber; results: Result<TReturn>[] }> {
    const fragment = contractInterface.getFunction(functionName)
    const isBytes32Abi = fragment.outputs?.[0]?.type === 'bytes32'

    const results: Result<TReturn>[] = addresses.map((address) => {
      const addr = address.toLowerCase()
      if (functionName === 'decimals') {
        return asTupleResult<TReturn>([addr === AVT.toLowerCase() ? 18 : 6])
      }

      if (functionName !== 'symbol') {
        return { success: false, returnData: '0x' }
      }

      if (addr === AVT.toLowerCase()) {
        const returnData = encodeBytes32SymbolRaw('AVT')
        if (isBytes32Abi) {
          return asTupleResult<TReturn>(BYTES32_IFACE.decodeFunctionResult('symbol', returnData))
        }
        return { success: false, returnData }
      }

      if (addr === USDT) {
        const returnData = encodeAbiStringSymbol('USDT')
        if (isBytes32Abi) {
          return asTupleResult<TReturn>(BYTES32_IFACE.decodeFunctionResult('symbol', returnData.slice(0, 66)))
        }
        return asTupleResult<TReturn>(STRING_IFACE.decodeFunctionResult('symbol', returnData))
      }

      return { success: false, returnData: '0x' }
    })

    return { blockNumber: BigNumber.from(20444945), results }
  }

  public async callSameFunctionOnContractWithMultipleParams(): Promise<never> {
    throw new Error('not used')
  }

  public async callMultipleFunctionsOnSameContract(): Promise<never> {
    throw new Error('not used')
  }
}

describe('TokenProvider bytes32 / string mixed batch', () => {
  it('resolves AVT (bytes32) and USDT (string) in one getTokens batch without whole-batch bytes32 fallback', async () => {
    const provider = new TokenProvider(ChainId.MAINNET, new MixedSymbolMulticallStub())
    const accessor = await provider.getTokens([AVT, USDT])

    const avt = accessor.getTokenByAddress(AVT)
    const usdt = accessor.getTokenByAddress(USDT)

    expect(avt).toBeDefined()
    expect(avt!.symbol).toBe('AVT')
    expect(avt!.decimals).toBe(18)

    expect(usdt).toBeDefined()
    expect(usdt!.symbol).toBe('USDT')
    expect(usdt!.decimals).toBe(6)
  })

  it('does not throw invalid bytes32 string when string and bytes32 tokens share a batch', async () => {
    const provider = new TokenProvider(ChainId.MAINNET, new MixedSymbolMulticallStub())
    await expect(provider.getTokens([AVT, USDT])).resolves.toBeDefined()
  })
})
