/**
 * Wallet Encode 7702 Service
 *
 * Encodes batched calls into a single EIP-7702 transaction for Uniswap Calibur.
 * Calibur v1.0.0 implements ERC-7821: `execute(bytes32 mode, bytes executionData)` where
 * `executionData = abi.encode(Call[])` and `Call = (address to, uint256 value, bytes data)`.
 *
 * Transaction is sent TO walletAddress (the EOA); with 7702 auth the delegation contract runs.
 *
 * @see https://github.com/Uniswap/calibur/blob/v1.0.0/src/interfaces/IERC7821.sol
 * @see https://github.com/Uniswap/calibur/blob/v1.0.0/src/libraries/ModeDecoder.sol
 */

import { Interface, defaultAbiCoder } from '@ethersproject/abi'
import type {
  WalletEncode7702RequestBody,
  Encode7702ResponseBody,
  TransactionRequest,
} from '../../../types/tradingApi.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'

/** ERC-7821 execute — selector `0xe9ae5c53`. */
const CALIBUR_EXECUTE_ABI = ['function execute(bytes32 mode, bytes executionData) external payable']

/**
 * ModeDecoder.BATCHED_CALL — batched calls that revert on the first failure.
 * Layout (ERC-7579): CALL_TYPE=0x01 | EXEC_TYPE=0x00 | unused | mode selector | payload.
 */
export const CALIBUR_BATCHED_CALL_MODE =
  '0x0100000000000000000000000000000000000000000000000000000000000000' as const

/** ModeDecoder.BATCHED_CAN_REVERT_CALL — batched calls that continue after a failing call. */
export const CALIBUR_BATCHED_CAN_REVERT_CALL_MODE =
  '0x0101000000000000000000000000000000000000000000000000000000000000' as const

/** First 4 bytes of keccak256("execute(bytes32,bytes)"). */
export const CALIBUR_EXECUTE_SELECTOR = '0xe9ae5c53'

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

/**
 * Encode Calibur / ERC-7821 `execute(mode, abi.encode(calls))` calldata.
 * Default mode is BATCHED_CALL (revert on failure), matching prior `revertOnFailure: true`.
 */
export function encodeCaliburExecuteCalldata(
  calls: Array<{ to: string; value: string; data: string }>,
  options?: { revertOnFailure?: boolean },
): string {
  const revertOnFailure = options?.revertOnFailure !== false
  const mode = revertOnFailure ? CALIBUR_BATCHED_CALL_MODE : CALIBUR_BATCHED_CAN_REVERT_CALL_MODE
  const executionData = defaultAbiCoder.encode(
    ['tuple(address to, uint256 value, bytes data)[]'],
    [calls],
  )
  const iface = new Interface(CALIBUR_EXECUTE_ABI)
  return iface.encodeFunctionData('execute', [mode, executionData])
}

export async function encode7702Service(
  request: WalletEncode7702RequestBody
): Promise<Encode7702ResponseBody> {
  const { calls, walletAddress, smartContractDelegationAddress } = request
  if (!calls || calls.length === 0) {
    throw new Encode7702ValidationError('calls must be non-empty')
  }
  if (!walletAddress || typeof walletAddress !== 'string' || !/^0x[a-fA-F0-9]{40}$/.test(walletAddress)) {
    throw new Encode7702ValidationError('walletAddress is required and must be a valid 20-byte address')
  }
  if (
    smartContractDelegationAddress != null &&
    smartContractDelegationAddress !== '' &&
    !/^0x[a-fA-F0-9]{40}$/.test(smartContractDelegationAddress)
  ) {
    throw new Encode7702ValidationError('smartContractDelegationAddress must be a valid 20-byte address')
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

  const data = encodeCaliburExecuteCalldata(caliburCalls, { revertOnFailure: true })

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
