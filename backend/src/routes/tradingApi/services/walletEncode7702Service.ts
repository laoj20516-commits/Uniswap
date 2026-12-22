/**
 * Wallet Encode 7702 Service
 *
 * Encodes batched calls into a single EIP-7702 transaction.
 * Uses Calibur-compatible BatchedCall encoding: execute(Call[], revertOnFailure).
 * Transaction is sent TO walletAddress (the EOA); with 7702 auth the delegation contract runs.
 */

import { Interface } from '@ethersproject/abi'
import type {
  WalletEncode7702RequestBody,
  Encode7702ResponseBody,
  TransactionRequest,
} from '../../../types/tradingApi.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'

const CALIBUR_EXECUTE_ABI = [
  'function execute((address to, uint256 value, bytes data)[], bool revertOnFailure) external payable',
]

export class Encode7702NotImplementedError extends Error {
  constructor(
    public readonly code: string = 'NOT_IMPLEMENTED',
    message: string = 'EIP-7702 encode endpoint not implemented yet.'
  ) {
    super(message)
    this.name = 'Encode7702NotImplementedError'
  }
}

export class Encode7702ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'Encode7702ValidationError'
  }
}

/** EIP-7702 编码支持的链（未配置的链返回 501） */
const ENCODE_7702_SUPPORTED_CHAIN_IDS = new Set<number>([
  1, // Ethereum mainnet
  11155111, // Sepolia
  8453, // Base
  42161, // Arbitrum One
  10, // Optimism
])

function toHexValue(v: string | number | undefined): string {
  if (v == null || v === '' || v === '0') {return '0x0'}
  const s = String(v)
  if (s.startsWith('0x')) {return s}
  try {
    const n = BigInt(s)
    return n === 0n ? '0x0' : '0x' + n.toString(16)
  } catch {
    return '0x0'
  }
}

export async function encode7702Service(
  request: WalletEncode7702RequestBody
): Promise<Encode7702ResponseBody> {
  const { calls, walletAddress } = request
  if (!calls || calls.length === 0) {
    throw new Encode7702ValidationError('calls must be non-empty')
  }
  if (!walletAddress || typeof walletAddress !== 'string' || !/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
    throw new Encode7702ValidationError('walletAddress is required and must be a valid 20-byte address')
  }

  const chainId = calls[0]?.chainId
  if (chainId == null) {
    throw new Encode7702ValidationError('calls must include chainId')
  }
  const chainIdNum = typeof chainId === 'string' ? parseInt(chainId, 10) : chainId
  if (isNaN(chainIdNum) || !ENCODE_7702_SUPPORTED_CHAIN_IDS.has(chainIdNum)) {
    throw new Encode7702NotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `EIP-7702 encode not supported for chainId ${chainId}. Supported: ${[...ENCODE_7702_SUPPORTED_CHAIN_IDS].join(', ')}.`
    )
  }

  for (const c of calls) {
    if (c.chainId !== chainId) {
      throw new Encode7702ValidationError('All calls must have the same chainId')
    }
  }

  const caliburCalls: Array<{ to: string; value: string; data: string }> = []
  let totalValue = 0n

  for (const c of calls) {
    const to = c.to ?? NATIVE_ADDRESS_FOR_TRADING_API
    const valueStr = toHexValue(c.value)
    const value = BigInt(valueStr)
    totalValue += value
    caliburCalls.push({
      to,
      value: valueStr,
      data: c.data ?? '0x',
    })
  }

  const iface = new Interface(CALIBUR_EXECUTE_ABI)
  const data = iface.encodeFunctionData('execute', [caliburCalls, true])

  const encoded: TransactionRequest = {
    from: walletAddress,
    to: walletAddress,
    data,
    value: totalValue > 0n ? '0x' + totalValue.toString(16) : '0x0',
    chainId,
  }

  return {
    requestId: generateRequestId(),
    encoded,
  }
}
