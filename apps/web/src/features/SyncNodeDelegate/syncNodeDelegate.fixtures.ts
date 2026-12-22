import type { SyncNodeDelegatePlan, SyncNodePullAuthorization } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getAddress, type Address } from 'viem'

export const FIXTURE_OWNER = getAddress('0x70997970C51812dc3A010C7d01b50e0d17dc79C8')
const FIXTURE_TOKEN = getAddress('0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238')
export const FIXTURE_DELEGATE = getAddress('0x1111111111111111111111111111111111111111')
export const FIXTURE_TREASURY = getAddress('0x3333333333333333333333333333333333333333')
const PERMIT2 = getAddress('0x000000000022D473030F116dDEE9F6B43aC78BA3')
const SPENDER = getAddress('0x4444444444444444444444444444444444444444')
const RELAYER = getAddress('0x5555555555555555555555555555555555555555')

/** `delegate-plan` exactly as the backend serializes it. */
export function createDelegatePlanBody(
  overrides: Record<string, unknown> = {},
  disclosureOverrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    owner: FIXTURE_OWNER,
    policy: {
      permit2: PERMIT2,
      spender: SPENDER,
      token: FIXTURE_TOKEN,
      relayer: RELAYER,
      amount: '5000000',
      permit2Ttl: 2_592_000,
      bootstrapDeadline: 1_900_000_000,
    },
    delegate: FIXTURE_DELEGATE,
    authorization: { chainId: UniverseChainId.Sepolia, address: FIXTURE_DELEGATE, nonce: 3 },
    replacesDelegation: null,
    disclosure: {
      token: FIXTURE_TOKEN,
      spender: SPENDER,
      delegate: FIXTURE_DELEGATE,
      relayer: RELAYER,
      treasury: FIXTURE_TREASURY,
      total: '5000000',
      maxPerPull: '1000000',
      maxPerDay: '2000000',
      permit2ValidForSeconds: 2_592_000,
      bootstrapDeadline: 1_900_000_000,
      replacesDelegation: null,
      ...disclosureOverrides,
    },
    ...overrides,
  }
}

export function createDelegatePlan(overrides: Partial<SyncNodeDelegatePlan> = {}): SyncNodeDelegatePlan {
  const replacesDelegation: Address | null = overrides.replacesDelegation ?? null
  return {
    owner: FIXTURE_OWNER,
    policy: {
      permit2: PERMIT2,
      spender: SPENDER,
      token: FIXTURE_TOKEN,
      relayer: RELAYER,
      amount: '5000000',
      permit2Ttl: 2_592_000,
      bootstrapDeadline: 1_900_000_000,
    },
    delegate: FIXTURE_DELEGATE,
    authorization: { chainId: UniverseChainId.Sepolia, address: FIXTURE_DELEGATE, nonce: 3 },
    replacesDelegation,
    disclosure: {
      token: FIXTURE_TOKEN,
      spender: SPENDER,
      delegate: FIXTURE_DELEGATE,
      relayer: RELAYER,
      treasury: FIXTURE_TREASURY,
      total: 5_000_000n,
      maxPerPull: 1_000_000n,
      maxPerDay: 2_000_000n,
      permit2ValidForSeconds: 2_592_000,
      bootstrapDeadline: 1_900_000_000,
      replacesDelegation,
    },
    ...overrides,
  }
}

export function createPullAuthorization(overrides: Partial<SyncNodePullAuthorization> = {}): SyncNodePullAuthorization {
  return {
    token: FIXTURE_TOKEN,
    spender: SPENDER,
    source: 'NONE',
    tokenDisabled: false,
    permit2Amount: 0n,
    permit2Expiration: 0n,
    erc2612Allowance: 0n,
    erc2612Expiration: 0n,
    pullableNow: 0n,
    chainTimestamp: 1_800_000_000n,
    ...overrides,
  }
}
