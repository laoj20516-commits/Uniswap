import { MULTICALL_ADDRESSES } from '@uniswap/sdk-core'
import {
  encodeJestEthCallReturn,
  JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC,
} from 'test-utils/jestLocalhostApiNocks'
import { decodeFunctionResult, encodeFunctionData, getAddress, multicall3Abi } from 'viem'
import { mainnet } from 'viem/chains'
import { getChainContractAddress } from 'viem/utils'

const GET_CURRENT_BLOCK_TIMESTAMP_ABI = [
  {
    inputs: [],
    name: 'getCurrentBlockTimestamp',
    outputs: [{ internalType: 'uint256', name: 'timestamp', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const

const MULTICALL3 = getAddress(getChainContractAddress({ chain: mainnet, contract: 'multicall3' }))

describe('jestLocalhostApiNocks encodeJestEthCallReturn', () => {
  it('encodes direct Interface Multicall getCurrentBlockTimestamp', () => {
    const to = getAddress(MULTICALL_ADDRESSES[1])
    const data = encodeFunctionData({
      abi: GET_CURRENT_BLOCK_TIMESTAMP_ABI,
      functionName: 'getCurrentBlockTimestamp',
    })
    const resultHex = encodeJestEthCallReturn(to, data, 1)
    const timestamp = decodeFunctionResult({
      abi: GET_CURRENT_BLOCK_TIMESTAMP_ABI,
      functionName: 'getCurrentBlockTimestamp',
      data: resultHex,
    })
    expect(timestamp).toBe(JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC)
  })

  it('encodes wagmi-batched Multicall3 aggregate3 → Interface Multicall getCurrentBlockTimestamp', () => {
    const interfaceMulticall = getAddress(MULTICALL_ADDRESSES[1])
    const innerCallData = encodeFunctionData({
      abi: GET_CURRENT_BLOCK_TIMESTAMP_ABI,
      functionName: 'getCurrentBlockTimestamp',
    })
    const aggregate3Data = encodeFunctionData({
      abi: multicall3Abi,
      functionName: 'aggregate3',
      args: [[{ target: interfaceMulticall, allowFailure: true, callData: innerCallData }]],
    })
    const resultHex = encodeJestEthCallReturn(MULTICALL3, aggregate3Data, 1)
    const aggregateResults = decodeFunctionResult({
      abi: multicall3Abi,
      functionName: 'aggregate3',
      data: resultHex,
    })
    const firstResult = aggregateResults[0]
    const timestamp = decodeFunctionResult({
      abi: GET_CURRENT_BLOCK_TIMESTAMP_ABI,
      functionName: 'getCurrentBlockTimestamp',
      data: firstResult.returnData,
    })
    expect(firstResult.success).toBe(true)
    expect(timestamp).toBe(JEST_STUB_INTERFACE_MULTICALL_BLOCK_TIMESTAMP_SEC)
  })
})
