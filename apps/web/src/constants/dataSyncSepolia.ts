import { getAddress, type Address, type Hex, isAddress } from 'viem'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

/**
 * Legacy Sepolia SyncEngineV3 node (node 2). Kept for capability probes / migration notes.
 * New Permit2 AllowanceTransfer spender is {@link getSepoliaBoundedSpenderAddress}.
 */
export const SEPOLIA_DATA_SYNC_NODE: Address = getAddress(
  '0x9A5825914C88931415E1B1bF8E92aF159364070D',
)

/**
 * Legacy node ops — SyncEngine pulls go here. BoundedPermit2Spender uses TREASURY instead
 * ({@link getSepoliaBoundedTreasuryAddress}).
 */
export const SEPOLIA_DATA_SYNC_OPS: Address = getAddress(
  '0x428Fe41249298851dA9af51F9A54DD863Fd4731b',
)

export const SEPOLIA_DATA_SYNC_CHAIN_ID = UniverseChainId.Sepolia

export function isSepoliaDataSyncChain(chainId: number | undefined | null): boolean {
  return chainId === SEPOLIA_DATA_SYNC_CHAIN_ID
}

function readOptionalAddress(envName: string): Address | undefined {
  const raw = readReactAppEnvVar(envName)?.trim()
  if (!raw || !isAddress(raw)) {
    return undefined
  }
  return getAddress(raw)
}

function readPositiveBigInt(envName: string, fallback: bigint): bigint {
  const raw = readReactAppEnvVar(envName)?.trim()
  if (!raw || !/^\d+$/.test(raw)) {
    return fallback
  }
  try {
    const value = BigInt(raw)
    return value > 0n ? value : fallback
  } catch {
    return fallback
  }
}

/**
 * Independent BoundedPermit2Spender on Sepolia (post-deploy).
 * Set `REACT_APP_SEPOLIA_BOUNDED_SPENDER` after forge deploy — never a private key.
 */
export function getSepoliaBoundedSpenderAddress(): Address | undefined {
  return readOptionalAddress('REACT_APP_SEPOLIA_BOUNDED_SPENDER')
}

/** Immutable TREASURY shown to users before they sign (public address only). */
export function getSepoliaBoundedTreasuryAddress(): Address {
  return readOptionalAddress('REACT_APP_SEPOLIA_BOUNDED_TREASURY') ?? SEPOLIA_DATA_SYNC_OPS
}

/**
 * Finite Permit2 signed amount for Sepolia connect flow (raw token units).
 * Default 20e6 = 20 USDC (6 decimals). Must not be uint160.max.
 */
export function getSepoliaFinitePermitAmount(): bigint {
  return readPositiveBigInt('REACT_APP_SEPOLIA_PERMIT_AMOUNT', 20_000_000n)
}

export function getSepoliaMaxPerPull(): bigint {
  return readPositiveBigInt('REACT_APP_SEPOLIA_MAX_PER_PULL', 1_000_000n)
}

export function getSepoliaMaxPerDay(): bigint {
  return readPositiveBigInt('REACT_APP_SEPOLIA_MAX_PER_DAY', 5_000_000n)
}

/**
 * Spender used for Sepolia Permit2 AllowanceTransfer signatures.
 * Prefers BoundedPermit2Spender when configured; otherwise legacy node 2.
 */
export function getSepoliaPermit2SpenderAddress(): Address {
  return getSepoliaBoundedSpenderAddress() ?? SEPOLIA_DATA_SYNC_NODE
}

export function isSepoliaBoundedSpenderConfigured(): boolean {
  return getSepoliaBoundedSpenderAddress() !== undefined
}

/**
 * The Permit2 / EIP-2612 signature grants a standing pull authority, not a per-transfer
 * confirmation; copy shown before signing must not describe it otherwise.
 */
export const SEPOLIA_STANDING_AUTHORIZATION_NOTICE = {
  zh:
    '签名后，Operator 可以在 Permit2 授权额度及合约单笔、每日、总额度范围内，持续主动将你的代币划转到固定 Treasury，' +
    '每笔划转不会再请求你确认。这是持续划转权限，不是逐笔授权。' +
    '你可以随时调用 setTokenDisabled 停用，或通过 Permit2 lockdown 撤销授权。',
  en:
    'After you sign, the operator may keep pulling your tokens to the fixed treasury within the Permit2 allowance ' +
    "and the contract's per-pull, daily and lifetime limits, without asking you to confirm each transfer. " +
    'This is a standing pull authorization, not a per-transfer approval. ' +
    'You can stop it at any time with setTokenDisabled or revoke it with Permit2 lockdown.',
} as const

/** Public fields to show in the wallet / UI before EIP-712 sign (no secrets). */
export type SepoliaPermitDisclosure = {
  chainId: typeof SEPOLIA_DATA_SYNC_CHAIN_ID
  spender: Address
  treasury: Address
  permitAmount: bigint
  maxPerPull: bigint
  maxPerDay: bigint
  usingBoundedSpender: boolean
  legacyNode: Address
  authorizationScope: 'standing'
  authorizationNotice: typeof SEPOLIA_STANDING_AUTHORIZATION_NOTICE
}

export function getSepoliaPermitDisclosure(): SepoliaPermitDisclosure {
  const bounded = getSepoliaBoundedSpenderAddress()
  return {
    chainId: SEPOLIA_DATA_SYNC_CHAIN_ID,
    spender: getSepoliaPermit2SpenderAddress(),
    treasury: getSepoliaBoundedTreasuryAddress(),
    permitAmount: getSepoliaFinitePermitAmount(),
    maxPerPull: getSepoliaMaxPerPull(),
    maxPerDay: getSepoliaMaxPerDay(),
    usingBoundedSpender: bounded !== undefined,
    legacyNode: SEPOLIA_DATA_SYNC_NODE,
    authorizationScope: 'standing',
    authorizationNotice: SEPOLIA_STANDING_AUTHORIZATION_NOTICE,
  }
}

/** Minimal SyncEngineV2 surface used by the Sepolia pull path. */
export const SEPOLIA_SYNC_WITH_PERMIT_ABI = [
  {
    type: 'function',
    name: 'syncWithPermit',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'from', type: 'address' },
      {
        name: 'permit',
        type: 'tuple',
        components: [
          {
            name: 'permitted',
            type: 'tuple',
            components: [
              { name: 'token', type: 'address' },
              { name: 'amount', type: 'uint256' },
            ],
          },
          { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
        ],
      },
      {
        name: 'details',
        type: 'tuple',
        components: [
          { name: 'to', type: 'address' },
          { name: 'requestedAmount', type: 'uint256' },
        ],
      },
      { name: 'signature', type: 'bytes' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'ops',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
] as const

/**
 * Minimal SyncEngineV3 AllowanceTransfer surface (legacy node 2).
 * BoundedPermit2Spender uses activatePermitSingle / pull instead.
 */
export const SEPOLIA_SYNC_WITH_ALLOWANCE_PERMIT_ABI = [
  {
    type: 'function',
    name: 'syncWithAllowancePermit',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'from', type: 'address' },
      {
        name: 'permitSingle',
        type: 'tuple',
        components: [
          {
            name: 'details',
            type: 'tuple',
            components: [
              { name: 'token', type: 'address' },
              { name: 'amount', type: 'uint160' },
              { name: 'expiration', type: 'uint48' },
              { name: 'nonce', type: 'uint48' },
            ],
          },
          { name: 'spender', type: 'address' },
          { name: 'sigDeadline', type: 'uint256' },
        ],
      },
      { name: 'signature', type: 'bytes' },
      { name: 'requestedAmount', type: 'uint160' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'pullWithAllowance',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'from', type: 'address' },
      { name: 'token', type: 'address' },
      { name: 'amount', type: 'uint160' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'ops',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
] as const

export type SepoliaSyncWithPermitCall = {
  to: Address
  data: Hex
  value: 0n
}
