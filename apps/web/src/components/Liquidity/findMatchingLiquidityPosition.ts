import { PositionStatus, ProtocolVersion as PoolsProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { PositionInfo } from 'components/Liquidity/types'
import { ZERO_ADDRESS } from 'constants/misc'
import { Token } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { ProtocolVersion as GqlProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

function tokenAddressLower(currency: PositionInfo['currency0Amount']['currency']): string {
  return (currency.isToken ? currency.address : ZERO_ADDRESS).toLowerCase()
}

function gqlProtocolToPoolsVersion(version?: GqlProtocolVersion): PoolsProtocolVersion | undefined {
  switch (version) {
    case GqlProtocolVersion.V2:
      return PoolsProtocolVersion.V2
    case GqlProtocolVersion.V3:
      return PoolsProtocolVersion.V3
    case GqlProtocolVersion.V4:
      return PoolsProtocolVersion.V4
    default:
      return undefined
  }
}

/** Finds an open position matching pool tokens + fee on a chain (PDP / add-liquidity CTA). */
export function findMatchingLiquidityPosition(
  positions: PositionInfo[],
  {
    chainId,
    token0,
    token1,
    feeTier,
    protocolVersion,
  }: {
    chainId?: UniverseChainId
    token0?: Token
    token1?: Token
    feeTier?: number
    protocolVersion?: GqlProtocolVersion
  },
): PositionInfo | undefined {
  if (!token0 || !token1 || feeTier === undefined || chainId === undefined) {
    return undefined
  }

  const wantVersion = gqlProtocolToPoolsVersion(protocolVersion)
  const addr0 = token0.address?.toLowerCase()
  const addr1 = token1.address?.toLowerCase()
  if (!addr0 || !addr1) {
    return undefined
  }

  return positions.find((position) => {
    if (position.chainId !== chainId) {
      return false
    }
    if (position.status === PositionStatus.CLOSED) {
      return false
    }
    if (wantVersion !== undefined && position.version !== wantVersion) {
      return false
    }

    const posAddr0 = tokenAddressLower(position.currency0Amount.currency)
    const posAddr1 = tokenAddressLower(position.currency1Amount.currency)
    const tokensMatch =
      (posAddr0 === addr0 && posAddr1 === addr1) || (posAddr0 === addr1 && posAddr1 === addr0)
    if (!tokensMatch) {
      return false
    }

    if (position.version === PoolsProtocolVersion.V3) {
      return position.feeTier === feeTier
    }
    if (position.version === PoolsProtocolVersion.V4) {
      return String(position.feeTier) === String(feeTier)
    }
    return position.version === PoolsProtocolVersion.V2
  })
}
