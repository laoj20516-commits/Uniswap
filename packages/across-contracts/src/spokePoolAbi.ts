/**
 * Minimal SpokePool V3 ABI (deposit + custom errors) aligned with across-protocol/contracts V3SpokePoolInterface.
 */
import type { JsonFragment } from '@ethersproject/abi'

export const SPOKE_POOL_ERROR_FRAGMENTS = [
  'error DisabledRoute()',
  'error InvalidQuoteTimestamp()',
  'error InvalidFillDeadline()',
  'error InvalidExclusiveRelayer()',
  'error InvalidOutputToken()',
  'error RemovedFunction()',
  'error MsgValueDoesNotMatchInputAmount()',
  'error NotExclusiveRelayer()',
  'error NoSlowFillsInExclusivityWindow()',
  'error RelayFilled()',
  'error InvalidSlowFillRequest()',
  'error ExpiredFillDeadline()',
  'error InvalidMerkleProof()',
  'error InvalidChainId()',
  'error InvalidMerkleLeaf()',
  'error ClaimedMerkleLeaf()',
  'error InvalidPayoutAdjustmentPct()',
  'error WrongERC7683OrderId()',
  'error LowLevelCallFailed(bytes data)',
  'error InsufficientSpokePoolBalanceToExecuteLeaf()',
  'error NoRelayerRefundToClaim()',
]

export const SPOKE_POOL_FUNCTION_FRAGMENTS: JsonFragment[] = [
  {
    inputs: [
      { internalType: 'address', name: 'depositor', type: 'address' },
      { internalType: 'address', name: 'recipient', type: 'address' },
      { internalType: 'address', name: 'inputToken', type: 'address' },
      { internalType: 'address', name: 'outputToken', type: 'address' },
      { internalType: 'uint256', name: 'inputAmount', type: 'uint256' },
      { internalType: 'uint256', name: 'outputAmount', type: 'uint256' },
      { internalType: 'uint256', name: 'destinationChainId', type: 'uint256' },
      { internalType: 'address', name: 'exclusiveRelayer', type: 'address' },
      { internalType: 'uint32', name: 'quoteTimestamp', type: 'uint32' },
      { internalType: 'uint32', name: 'fillDeadline', type: 'uint32' },
      { internalType: 'uint32', name: 'exclusivityDeadline', type: 'uint32' },
      { internalType: 'bytes', name: 'message', type: 'bytes' },
    ],
    name: 'depositV3',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'bytes32', name: 'depositor', type: 'bytes32' },
      { internalType: 'bytes32', name: 'recipient', type: 'bytes32' },
      { internalType: 'bytes32', name: 'inputToken', type: 'bytes32' },
      { internalType: 'bytes32', name: 'outputToken', type: 'bytes32' },
      { internalType: 'uint256', name: 'inputAmount', type: 'uint256' },
      { internalType: 'uint256', name: 'outputAmount', type: 'uint256' },
      { internalType: 'uint256', name: 'destinationChainId', type: 'uint256' },
      { internalType: 'bytes32', name: 'exclusiveRelayer', type: 'bytes32' },
      { internalType: 'uint32', name: 'quoteTimestamp', type: 'uint32' },
      { internalType: 'uint32', name: 'fillDeadline', type: 'uint32' },
      { internalType: 'uint32', name: 'exclusivityDeadline', type: 'uint32' },
      { internalType: 'bytes', name: 'message', type: 'bytes' },
    ],
    name: 'deposit',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'bytes[]', name: 'data', type: 'bytes[]' }],
    name: 'multicall',
    outputs: [{ internalType: 'bytes[]', name: 'results', type: 'bytes[]' }],
    stateMutability: 'payable',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'uint256', name: 'deadline', type: 'uint256' },
      { internalType: 'bytes[]', name: 'data', type: 'bytes[]' },
    ],
    name: 'multicall',
    outputs: [{ internalType: 'bytes[]', name: 'results', type: 'bytes[]' }],
    stateMutability: 'payable',
    type: 'function',
  },
]

export const SPOKE_POOL_ABI: (JsonFragment | string)[] = [
  ...SPOKE_POOL_FUNCTION_FRAGMENTS,
  ...SPOKE_POOL_ERROR_FRAGMENTS,
]
