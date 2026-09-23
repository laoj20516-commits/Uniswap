import { PositionInfo } from 'components/Liquidity/types'
import { parseRestPosition } from 'components/Liquidity/utils'
import { useFilterPossiblyMaliciousPositions } from 'hooks/useFilterPossiblyMaliciousPositions'
import { useMemo } from 'react'
import { PositionStatus, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { useGetPositionsQuery } from 'uniswap/src/data/rest/getPositions'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'

function isPositionInfo(position: PositionInfo | undefined): position is PositionInfo {
  return !!position
}

/** Open (in-range + out-of-range) liquidity positions for an account via Connect REST ListPositions. */
export function useOpenLiquidityPositions(account: string | undefined) {
  const { chains } = useEnabledChains()

  const input = account
    ? {
        address: account,
        chainIds: chains,
        positionStatuses: [PositionStatus.IN_RANGE, PositionStatus.OUT_OF_RANGE],
        protocolVersions: [ProtocolVersion.V2, ProtocolVersion.V3, ProtocolVersion.V4],
        includeHidden: true,
      }
    : undefined

  const { data, isLoading, isError } = useGetPositionsQuery(input, !account)

  const parsedPositions = useMemo(
    () => data?.positions.map(parseRestPosition).filter(isPositionInfo) ?? [],
    [data?.positions],
  )
  const positions = useFilterPossiblyMaliciousPositions(parsedPositions)

  return { positions, isLoading, isError }
}
