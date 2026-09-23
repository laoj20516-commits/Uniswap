import { MULTICALL_ADDRESSES } from '@uniswap/sdk-core'
import { useAccount } from 'hooks/useAccount'
import ms from 'ms'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { assume0xAddress } from 'utils/wagmi'
import { useReadContract } from 'wagmi'

export type UseCurrentBlockTimestampParams = {
  /** The interval to refetch the block timestamp (defaults to 3 minutes). */
  refetchInterval?: number | false
  /** Override chain; defaults to connected account chain, then Mainnet. */
  chainId?: UniverseChainId
}

export type CurrentBlockTimestampQuery = {
  /** Multicall `getCurrentBlockTimestamp` (seconds), when the read succeeds */
  data?: bigint
  /** When true, do not treat missing/stale `data` as “chain disconnected” (RPC/auth failure). */
  isError: boolean
}

/**
 * Gets the current block timestamp from the blockchain
 * @returns The current block timestamp (seconds), or undefined while loading / on error
 */
export default function useCurrentBlockTimestamp(
  params: UseCurrentBlockTimestampParams = {},
): bigint | undefined {
  return useCurrentBlockTimestampQuery(params).data
}

/** Same contract read as {@link useCurrentBlockTimestamp}, plus wagmi error bit for connectivity UI. */
export function useCurrentBlockTimestampQuery({
  refetchInterval = ms('3min'),
  chainId,
}: UseCurrentBlockTimestampParams = {}): CurrentBlockTimestampQuery {
  const account = useAccount()
  // Match upstream + local `useTokenAllowance` / `useTotalSupply`: resolve chain and pass it to
  // `useReadContract` so the read does not wait on an unconnected wallet's active chain.
  const resolvedChainId = chainId ?? account.chainId ?? UniverseChainId.Mainnet

  const { data, isError } = useReadContract({
    address: assume0xAddress(MULTICALL_ADDRESSES[resolvedChainId]),
    chainId: resolvedChainId,
    abi: [
      {
        inputs: [],
        name: 'getCurrentBlockTimestamp',
        outputs: [
          {
            internalType: 'uint256',
            name: 'timestamp',
            type: 'uint256',
          },
        ],
        stateMutability: 'view',
        type: 'function',
      },
    ],
    functionName: 'getCurrentBlockTimestamp',
    query: { refetchInterval },
  })

  return { data, isError }
}
