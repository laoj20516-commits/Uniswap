import { Interface } from '@ethersproject/abi'
import { describe, expect, it } from '@jest/globals'
import {
  coercePermitNumericToString,
  parseLpPermitValues,
  prependLpPermit2ToPositionManagerCalldata,
} from './lpPermit2MulticallEncoding.js'

const OWNER = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
const SPENDER = '0x1234567890123456789012345678901234567890'
const TOKEN0 = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const TOKEN1 = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
const SIG =
  '0x1111111111111111111111111111111111111111111111111111111111111111222222222222222222222222222222222222222222222222222222222222222200'

const FOLLOW_ON = '0xabcdef01'

describe('coercePermitNumericToString', () => {
  it('should coerce ethers BigNumber JSON shape used after Express res.json', () => {
    expect(
      coercePermitNumericToString({
        type: 'BigNumber',
        hex: '0xffffffffffffffffffffffffffffffffffffffff',
      }),
    ).toBe('1461501637330902918203684832716283019655932542975')
  })

  it('should pass through decimal strings', () => {
    expect(coercePermitNumericToString('42')).toBe('42')
  })
})

describe('parseLpPermitValues', () => {
  it('should parse PermitSingle values', () => {
    const parsed = parseLpPermitValues({
      details: { token: TOKEN0, amount: '1', expiration: '2', nonce: '3' },
      spender: SPENDER,
      sigDeadline: '4',
    })
    expect(parsed?.kind).toBe('single')
    if (parsed?.kind === 'single') {
      expect(parsed.permit.details.token).toBe(TOKEN0)
      expect(parsed.permit.details.nonce).toBe('3')
    }
  })

  it('should parse PermitBatch values', () => {
    const parsed = parseLpPermitValues({
      details: [
        { token: TOKEN0, amount: '1', expiration: '2', nonce: '3' },
        { token: TOKEN1, amount: '4', expiration: '5', nonce: '6' },
      ],
      spender: SPENDER,
      sigDeadline: '7',
    })
    expect(parsed?.kind).toBe('batch')
    if (parsed?.kind === 'batch') {
      expect(parsed.permit.details).toHaveLength(2)
    }
  })
})

describe('prependLpPermit2ToPositionManagerCalldata', () => {
  it('should return follow-on alone when no signature', () => {
    const data = prependLpPermit2ToPositionManagerCalldata({
      owner: OWNER,
      followOnCalls: [FOLLOW_ON],
    })
    expect(data).toBe(FOLLOW_ON)
  })

  it('should multicall permitBatch then modifyLiquidities for PermitBatch', () => {
    const data = prependLpPermit2ToPositionManagerCalldata({
      owner: OWNER,
      signature: SIG,
      batchPermitDataValues: {
        details: [
          { token: TOKEN0, amount: '1', expiration: '2', nonce: '3' },
          { token: TOKEN1, amount: '4', expiration: '5', nonce: '6' },
        ],
        spender: SPENDER,
        sigDeadline: '7',
      },
      followOnCalls: [FOLLOW_ON],
    })

    const iface = new Interface([
      'function permitBatch(address owner, ((address token,uint160 amount,uint48 expiration,uint48 nonce)[] details,address spender,uint256 sigDeadline) _permitBatch, bytes signature)',
      'function multicall(bytes[] data)',
    ])
    const decoded = iface.decodeFunctionData('multicall', data)
    const calls = decoded[0] as string[]
    expect(calls).toHaveLength(2)
    expect(calls[1]).toBe(FOLLOW_ON)
    const permitBatchSelector = iface.getSighash('permitBatch')
    expect(calls[0]!.slice(0, 10)).toBe(permitBatchSelector)
  })

  it('should multicall permit then modifyLiquidities for PermitSingle', () => {
    const data = prependLpPermit2ToPositionManagerCalldata({
      owner: OWNER,
      signature: SIG,
      batchPermitDataValues: {
        details: { token: TOKEN0, amount: '1', expiration: '2', nonce: '3' },
        spender: SPENDER,
        sigDeadline: '4',
      },
      followOnCalls: [FOLLOW_ON],
    })

    const iface = new Interface([
      'function permit(address owner, ((address token,uint160 amount,uint48 expiration,uint48 nonce) details,address spender,uint256 sigDeadline) permitSingle, bytes signature)',
      'function multicall(bytes[] data)',
    ])
    const decoded = iface.decodeFunctionData('multicall', data)
    const calls = decoded[0] as string[]
    expect(calls).toHaveLength(2)
    expect(calls[1]).toBe(FOLLOW_ON)
    expect(calls[0]!.slice(0, 10)).toBe(iface.getSighash('permit'))
  })

  it('should encode PermitSingle when amount is ethers BigNumber JSON (FE echo of approval permitData)', () => {
    const data = prependLpPermit2ToPositionManagerCalldata({
      owner: OWNER,
      signature: SIG,
      batchPermitDataValues: {
        details: {
          token: TOKEN0,
          amount: { type: 'BigNumber', hex: '0xffffffffffffffffffffffffffffffffffffffff' },
          expiration: 1788681426,
          nonce: 0,
        },
        spender: SPENDER,
        sigDeadline: 1786091226,
      },
      followOnCalls: [FOLLOW_ON],
    })

    const iface = new Interface([
      'function permit(address owner, ((address token,uint160 amount,uint48 expiration,uint48 nonce) details,address spender,uint256 sigDeadline) permitSingle, bytes signature)',
      'function multicall(bytes[] data)',
    ])
    const decoded = iface.decodeFunctionData('multicall', data)
    const calls = decoded[0] as string[]
    expect(calls).toHaveLength(2)
    expect(calls[0]!.slice(0, 10)).toBe(iface.getSighash('permit'))
  })
})
