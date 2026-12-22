/**
 * JSON-RPC `eth_call` stubs for Uniswap V3 NonfungiblePositionManager + Interface Multicall.
 * Used by {@link jestLocalhostApiNocks} (Nock on `/api/rpc`, not `jest.mock` of the hook).
 */
import { defaultAbiCoder } from '@ethersproject/abi'
import { BigNumber } from '@ethersproject/bignumber'
import { FeeAmount } from '@laotl5342/v3-sdk'
import { MULTICALL_ADDRESSES, NONFUNGIBLE_POSITION_MANAGER_ADDRESSES } from '@uniswap/sdk-core'
import NFTPositionManagerJSON from '@uniswap/v3-periphery/artifacts/contracts/NonfungiblePositionManager.sol/NonfungiblePositionManager.json'
import UniswapInterfaceMulticallJSON from '@uniswap/v3-periphery/artifacts/contracts/lens/UniswapInterfaceMulticall.sol/UniswapInterfaceMulticall.json'
import IUniswapV3PoolStateJSON from '@uniswap/v3-core/artifacts/contracts/interfaces/pool/IUniswapV3PoolState.sol/IUniswapV3PoolState.json'
import { Interface } from 'ethers/lib/utils'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { WETH9 } from '@uniswap/sdk-core'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  type Address,
  type Hex,
  decodeFunctionData,
  encodeFunctionResult,
  erc20Abi,
  getAddress,
} from 'viem'

const NPM_ABI = NFTPositionManagerJSON.abi
const npmEthersInterface = new Interface(NPM_ABI)
const INTERFACE_MULTICALL_ABI = UniswapInterfaceMulticallJSON.abi
const interfaceMulticallEthersInterface = new Interface(INTERFACE_MULTICALL_ABI)
const POOL_STATE_ABI = IUniswapV3PoolStateJSON.abi
const poolStateEthersInterface = new Interface(POOL_STATE_ABI)

export type JestNpmPositionStubScenario = 'zero-balance' | 'one-mainnet-position'

let activeScenario: JestNpmPositionStubScenario = 'zero-balance'

export function setJestNpmPositionStubScenario(scenario: JestNpmPositionStubScenario): void {
  activeScenario = scenario
}

export function resetJestNpmPositionStubScenario(): void {
  activeScenario = 'zero-balance'
}

function resolveNpmAddress(chainId: number): Address | undefined {
  const raw = NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[chainId as UniverseChainId]
  return raw ? getAddress(raw) : undefined
}

function resolveInterfaceMulticallAddress(chainId: number): Address | undefined {
  const raw = MULTICALL_ADDRESSES[chainId as UniverseChainId]
  return raw ? getAddress(raw) : undefined
}

function encodeNpmBalanceOf(scenario: JestNpmPositionStubScenario, chainId: number): Hex {
  const balance =
    scenario === 'one-mainnet-position' && chainId === UniverseChainId.Mainnet
      ? BigNumber.from(1)
      : BigNumber.from(0)
  return npmEthersInterface.encodeFunctionResult('balanceOf', [balance]) as Hex
}

function encodeMainnetPositionResult(): Hex {
  return defaultAbiCoder.encode(
    [
      'uint96',
      'address',
      'address',
      'address',
      'uint24',
      'int24',
      'int24',
      'uint128',
      'uint256',
      'uint256',
      'uint128',
      'uint128',
    ],
    [
      0,
      '0x0000000000000000000000000000000000000000',
      USDC_MAINNET.address,
      WETH9[UniverseChainId.Mainnet].address,
      FeeAmount.MEDIUM,
      -60,
      60,
      BigNumber.from(9000),
      BigNumber.from(0),
      BigNumber.from(0),
      BigNumber.from(0),
      BigNumber.from(0),
    ],
  ) as Hex
}

const MAINNET_SLOT0 = {
  sqrtPriceX96: 1851127709498178402383049949138810n,
  tick: 201189,
  observationIndex: 0,
  observationCardinality: 1,
  observationCardinalityNext: 1,
  feeProtocol: 0,
  unlocked: true,
} as const

function encodeNpmMulticallInner(calldata: Hex, scenario: JestNpmPositionStubScenario, chainId: number): Hex {
  try {
    const inner = npmEthersInterface.parseTransaction({ data: calldata })
    if (inner.name === 'tokenOfOwnerByIndex') {
      if (scenario === 'one-mainnet-position' && chainId === UniverseChainId.Mainnet) {
        return defaultAbiCoder.encode(['uint256'], [BigNumber.from(1)]) as Hex
      }
      return defaultAbiCoder.encode(['uint256'], [BigNumber.from(0)]) as Hex
    }
    if (inner.name === 'positions') {
      if (scenario === 'one-mainnet-position' && chainId === UniverseChainId.Mainnet) {
        return encodeMainnetPositionResult()
      }
      return '0x'
    }
    if (inner.name === 'collect') {
      return defaultAbiCoder.encode(
        ['uint256', 'uint256'],
        [BigNumber.from(0), BigNumber.from(0)],
      ) as Hex
    }
  } catch {
    /* not an NPM inner call */
  }
  return '0x'
}

function encodeNpmMulticall(data: Hex, scenario: JestNpmPositionStubScenario, chainId: number): Hex {
  try {
    const decoded = npmEthersInterface.parseTransaction({ data })
    if (decoded.name !== 'multicall') {
      return '0x'
    }
    const calldatas = decoded.args[0] as string[]
    const results = calldatas.map((calldata) =>
      encodeNpmMulticallInner(calldata as Hex, scenario, chainId),
    )
    return defaultAbiCoder.encode(['bytes[]'], [results]) as Hex
  } catch {
    return '0x'
  }
}

function encodeMainnetErc20MetadataReturn(
  target: Address,
  functionName: 'name' | 'symbol' | 'decimals',
): { success: boolean; returnData: Hex } | undefined {
  const usdc = getAddress(USDC_MAINNET.address)
  const weth = getAddress(WETH9[UniverseChainId.Mainnet].address)
  const normalized = target.toLowerCase()
  if (normalized === usdc.toLowerCase()) {
    if (functionName === 'decimals') {
      return {
        success: true,
        returnData: encodeFunctionResult({ abi: erc20Abi, functionName: 'decimals', result: 6 }),
      }
    }
    if (functionName === 'symbol') {
      return {
        success: true,
        returnData: encodeFunctionResult({ abi: erc20Abi, functionName: 'symbol', result: 'USDC' }),
      }
    }
    return {
      success: true,
      returnData: encodeFunctionResult({ abi: erc20Abi, functionName: 'name', result: 'USD Coin' }),
    }
  }
  if (normalized === weth.toLowerCase()) {
    if (functionName === 'decimals') {
      return {
        success: true,
        returnData: encodeFunctionResult({ abi: erc20Abi, functionName: 'decimals', result: 18 }),
      }
    }
    if (functionName === 'symbol') {
      return {
        success: true,
        returnData: encodeFunctionResult({ abi: erc20Abi, functionName: 'symbol', result: 'WETH' }),
      }
    }
    return {
      success: true,
      returnData: encodeFunctionResult({ abi: erc20Abi, functionName: 'name', result: 'Wrapped Ether' }),
    }
  }
  return undefined
}

function encodeInterfaceMulticallInner(
  target: Address,
  callData: Hex,
  scenario: JestNpmPositionStubScenario,
  chainId: number,
): { success: boolean; returnData: Hex } {
  if (scenario === 'one-mainnet-position' && chainId === UniverseChainId.Mainnet) {
    try {
      const erc20Call = decodeFunctionData({ abi: erc20Abi, data: callData })
      if (
        erc20Call.functionName === 'name' ||
        erc20Call.functionName === 'symbol' ||
        erc20Call.functionName === 'decimals'
      ) {
        const erc20Return = encodeMainnetErc20MetadataReturn(target, erc20Call.functionName)
        if (erc20Return) {
          return erc20Return
        }
      }
    } catch {
      /* not ERC20 metadata */
    }
    try {
      const poolCall = poolStateEthersInterface.parseTransaction({ data: callData })
      if (poolCall.name === 'slot0') {
        return {
          success: true,
          returnData: poolStateEthersInterface.encodeFunctionResult('slot0', [
            MAINNET_SLOT0.sqrtPriceX96,
            MAINNET_SLOT0.tick,
            MAINNET_SLOT0.observationIndex,
            MAINNET_SLOT0.observationCardinality,
            MAINNET_SLOT0.observationCardinalityNext,
            MAINNET_SLOT0.feeProtocol,
            MAINNET_SLOT0.unlocked,
          ]) as Hex,
        }
      }
    } catch {
      /* not pool slot0 */
    }
  }
  return { success: false, returnData: '0x' }
}

function encodeInterfaceMulticall(data: Hex, scenario: JestNpmPositionStubScenario, chainId: number): Hex {
  try {
    const decoded = interfaceMulticallEthersInterface.parseTransaction({ data })
    if (decoded.name !== 'multicall') {
      return '0x'
    }
    const calls = decoded.args[0] as Array<{
      target: string
      callData: string
      gasLimit: BigNumber
    }>
    const returnData = calls.map((call) => {
      const inner = encodeInterfaceMulticallInner(
        getAddress(call.target),
        call.callData as Hex,
        scenario,
        chainId,
      )
      return [inner.success, BigNumber.from(100_000), inner.returnData] as const
    })
    return defaultAbiCoder.encode(
      ['uint256', 'tuple(bool success, uint256 gasUsed, bytes returnData)[]'],
      [BigNumber.from(1_700_000_000), returnData],
    ) as Hex
  } catch {
    return '0x'
  }
}

/**
 * When `to` is NPM or Interface Multicall for `chainId`, returns encoded `eth_call` result; else `undefined`.
 */
export function tryEncodeNpmOrInterfaceMulticallEthCallReturn(
  to: Hex,
  data: Hex,
  chainId: number,
): Hex | undefined {
  const npm = resolveNpmAddress(chainId)
  if (npm && to.toLowerCase() === npm.toLowerCase()) {
    try {
      const decoded = npmEthersInterface.parseTransaction({ data })
      if (decoded.name === 'balanceOf') {
        return encodeNpmBalanceOf(activeScenario, chainId)
      }
      if (decoded.name === 'multicall') {
        return encodeNpmMulticall(data, activeScenario, chainId)
      }
    } catch {
      return '0x'
    }
  }

  const mc = resolveInterfaceMulticallAddress(chainId)
  if (mc && to.toLowerCase() === mc.toLowerCase()) {
    try {
      const decoded = decodeFunctionData({ abi: INTERFACE_MULTICALL_ABI, data })
      if (decoded.functionName === 'multicall') {
        return encodeInterfaceMulticall(data, activeScenario, chainId)
      }
      return undefined
    } catch {
      return undefined
    }
  }

  return undefined
}
