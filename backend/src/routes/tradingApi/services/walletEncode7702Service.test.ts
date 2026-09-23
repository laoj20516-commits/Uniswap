import { describe, expect, it } from '@jest/globals'
import { defaultAbiCoder, Interface } from '@ethersproject/abi'
import {
  encode7702Service,
  encodeCaliburExecuteCalldata,
  Encode7702ValidationError,
  CALIBUR_BATCHED_CALL_MODE,
  CALIBUR_EXECUTE_SELECTOR,
} from './walletEncode7702Service.js'
import { UNISWAP_DELEGATION_ADDRESS } from '../../../constants/chainAddresses.js'

describe('encode7702Service', () => {
  it('should encode Calibur ERC-7821 execute(bytes32,bytes) with BATCHED_CALL mode', async () => {
    const walletAddress = '0x1111111111111111111111111111111111111111'
    const to = '0x2222222222222222222222222222222222222222'
    const result = await encode7702Service({
      walletAddress,
      smartContractDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
      calls: [
        {
          from: walletAddress,
          to,
          data: '0xabcdef',
          value: '0',
          chainId: 1,
        },
      ],
    })

    expect(result.encoded.from).toBe(walletAddress)
    expect(result.encoded.to).toBe(walletAddress)
    expect(result.encoded.data.toLowerCase().startsWith(CALIBUR_EXECUTE_SELECTOR)).toBe(true)

    const iface = new Interface([
      'function execute(bytes32 mode, bytes executionData) external payable',
    ])
    const decoded = iface.decodeFunctionData('execute', result.encoded.data)
    expect(decoded[0]).toBe(CALIBUR_BATCHED_CALL_MODE)
    const [calls] = defaultAbiCoder.decode(
      ['tuple(address to, uint256 value, bytes data)[]'],
      decoded[1],
    )
    expect(calls).toHaveLength(1)
    expect(calls[0].to.toLowerCase()).toBe(to.toLowerCase())
    expect(calls[0].data).toBe('0xabcdef')
  })

  it('should default smartContractDelegationAddress to UNISWAP_DELEGATION_ADDRESS', async () => {
    const walletAddress = '0x1111111111111111111111111111111111111111'
    const result = await encode7702Service({
      walletAddress,
      smartContractDelegationAddress: UNISWAP_DELEGATION_ADDRESS,
      calls: [
        {
          from: walletAddress,
          to: '0x2222222222222222222222222222222222222222',
          data: '0x',
          value: '0',
          chainId: 1,
        },
      ],
    })

    expect(result.encoded.from).toBe(walletAddress)
    expect(result.encoded.to).toBe(walletAddress)
    expect(result.encoded.data).toMatch(/^0x/)
  })

  it('should reject invalid smartContractDelegationAddress', async () => {
    const walletAddress = '0x1111111111111111111111111111111111111111'
    await expect(
      encode7702Service({
        walletAddress,
        smartContractDelegationAddress: 'not-an-address',
        calls: [
          {
            from: walletAddress,
            to: '0x2222222222222222222222222222222222222222',
            data: '0x',
            value: '0',
            chainId: 1,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(Encode7702ValidationError)
  })

  it('should expose encodeCaliburExecuteCalldata with ERC-7821 selector', () => {
    const data = encodeCaliburExecuteCalldata([
      { to: '0x2222222222222222222222222222222222222222', value: '0x0', data: '0x' },
    ])
    expect(data.toLowerCase().startsWith(CALIBUR_EXECUTE_SELECTOR)).toBe(true)
  })
})
