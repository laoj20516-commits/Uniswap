import { isDelegatedEOA } from 'uniswap/src/features/smartWallet/delegation/isDelegatedEOA'
import { ensure0xHex } from 'uniswap/src/utils/hex'
import type { Logger } from 'utilities/src/logger/logger'

/**
 * Emitted when {@link DelegationService.getIsAddressDelegated} reads EIP-7702 delegation bytecode
 * for the **EOA** passed to `getIsAddressDelegated` (via `eth_getCode` on that EOA).
 */
export type OnDelegationDetectedPayload = {
  /** Chain where `getWalletBytecode` / `eth_getCode` was executed. */
  chainId: number
  /**
   * EIP-7702 **delegate target**: the 20-byte implementation address in the delegation designator
   * (`0xef0100 || delegateImplementationAddress`). This is **not** the user EOA address from the
   * `getIsAddressDelegated` input.
   */
  delegateImplementationAddress: Address
}

export type ChainDelegatedResults = Record<string, DelegatedResult>

export type WalletDelegationDetails = {
  isWalletDelegatedToUniswap?: boolean
  currentDelegationAddress?: string | null
  latestDelegationAddress?: string | null
}

export type WalletDelegationsByChain = Record<string, WalletDelegationDetails>

export function createDelegationService(ctx: {
  logger?: Logger
  delegationRepository: DelegationRepository
  onDelegationDetected?: (input: OnDelegationDetectedPayload) => void
}): DelegationService {
  const readSingleDelegation = async (input: {
    address: Address
    chainId: number
  }): Promise<DelegatedResult> => {
    const bytecode = ensure0xHex(await ctx.delegationRepository.getWalletBytecode(input))
    ctx.logger?.info(
      'delegation.ts',
      'getIsAddressDelegated',
      `Checking if address ${input.address} is delegated on chain ${input.chainId}`,
      {
        bytecode,
      },
    )
    const isDelegatedEOAOutput = isDelegatedEOA({
      bytecode,
    })
    if (isDelegatedEOAOutput.isDelegated && isDelegatedEOAOutput.delegateTo) {
      ctx.onDelegationDetected?.({
        chainId: input.chainId,
        delegateImplementationAddress: isDelegatedEOAOutput.delegateTo,
      })
      ctx.logger?.info(
        'delegation.ts',
        'getIsAddressDelegated',
        `Address ${input.address} is delegated on chain ${input.chainId} to ${isDelegatedEOAOutput.delegateTo}`,
      )
      return {
        isDelegated: true,
        delegatedAddress: isDelegatedEOAOutput.delegateTo,
      }
    }
    return {
      isDelegated: false,
      delegatedAddress: null,
    }
  }

  return {
    getIsAddressDelegated: readSingleDelegation,
    getAddressDelegations: async (input): Promise<ChainDelegatedResults> => {
      if (ctx.delegationRepository.getWalletDelegations) {
        const detailsByChain = await ctx.delegationRepository.getWalletDelegations(input)
        const results: ChainDelegatedResults = {}
        for (const chainId of input.chainIds) {
          const details = detailsByChain[String(chainId)]
          // Backend omits chains whose RPC lookup is unavailable. Do not invent a Uniswap
          // delegation; missing currentDelegationAddress is not delegated (Uniswap/interface).
          if (!details) {
            continue
          }
          const delegatedAddress = details.currentDelegationAddress ?? null
          results[String(chainId)] = delegatedAddress
            ? { isDelegated: true, delegatedAddress: delegatedAddress as Address }
            : { isDelegated: false, delegatedAddress: null }
          if (delegatedAddress) {
            ctx.onDelegationDetected?.({
              chainId,
              delegateImplementationAddress: delegatedAddress as Address,
            })
          }
        }
        return results
      }

      const entries = await Promise.all(
        input.chainIds.map(async (chainId) => [
          String(chainId),
          await readSingleDelegation({ address: input.address, chainId }),
        ] as const),
      )
      return Object.fromEntries(entries)
    },
  }
}

export type DelegatedResult =
  | {
      isDelegated: true
      delegatedAddress: Address
    }
  | {
      isDelegated: false
      delegatedAddress: null
    }

export interface DelegationService {
  getIsAddressDelegated: (input: { address: Address; chainId: number }) => Promise<DelegatedResult>
  getAddressDelegations: (input: {
    address: Address
    chainIds: number[]
  }) => Promise<ChainDelegatedResults>
}

export interface DelegationRepository {
  getWalletBytecode: (input: { address: Address; chainId: number }) => Promise<string>
  getWalletDelegations?: (input: {
    address: Address
    chainIds: number[]
  }) => Promise<WalletDelegationsByChain>
}
