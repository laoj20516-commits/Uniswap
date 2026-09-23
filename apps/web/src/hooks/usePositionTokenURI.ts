import { BigNumber } from '@ethersproject/bignumber'
import { useQuery } from '@tanstack/react-query'
import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { useV3NFTPositionManagerContract, useV4NFTPositionManagerContract } from 'hooks/useContract'
import JSBI from 'jsbi'
import { useMemo } from 'react'
import { Erc721 } from 'uniswap/src/abis/types/Erc721'
import { NonfungiblePositionManager } from 'uniswap/src/abis/types/v3/v3-periphery/artifacts/contracts/NonfungiblePositionManager'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

type TokenId = number | JSBI | BigNumber

export const POSITION_TOKEN_URI_JSON_PREFIX = 'data:application/json;base64,'

/** @deprecated Use {@link POSITION_TOKEN_URI_JSON_PREFIX}. */
export const STARTS_WITH = POSITION_TOKEN_URI_JSON_PREFIX

type UsePositionTokenURIResult =
  | {
      valid: true
      loading: false
      result: {
        name: string
        description: string
        image: string
      }
    }
  | {
      valid: false
      loading: false
    }
  | {
      valid: true
      loading: true
    }

export type ParsedPositionTokenURI =
  | { valid: false }
  | {
      valid: true
      result: {
        name: string
        description: string
        image: string
      }
    }

export function positionTokenUriQueryInputHex(tokenId: TokenId | undefined): string | null {
  if (tokenId === undefined) {
    return null
  }
  if (tokenId instanceof BigNumber) {
    return tokenId.toHexString()
  }
  return tokenId.toString(16)
}

export function getPositionTokenUriQueryKey(
  tokenId: TokenId | undefined,
  chainId?: UniverseChainId,
  version?: ProtocolVersion,
): [
  ReactQueryCacheKey.PositionTokenURI,
  string | undefined,
  UniverseChainId | undefined,
  ProtocolVersion | undefined,
] {
  const tokenKey = tokenId !== undefined ? positionTokenUriQueryInputHex(tokenId) ?? undefined : undefined
  return [ReactQueryCacheKey.PositionTokenURI, tokenKey, chainId, version]
}

export function parseOnchainPositionTokenURI(data: string | null | undefined): ParsedPositionTokenURI {
  if (!data) {
    return { valid: false }
  }
  if (!data.startsWith(POSITION_TOKEN_URI_JSON_PREFIX)) {
    return { valid: false }
  }

  try {
    const json = JSON.parse(atob(data.slice(POSITION_TOKEN_URI_JSON_PREFIX.length)))
    return {
      valid: true,
      result: json,
    }
  } catch {
    return { valid: false }
  }
}

function useNFTPositionManagerContract(
  version: ProtocolVersion,
  chainId?: UniverseChainId,
): NonfungiblePositionManager | Erc721 | null {
  const v3Contract = useV3NFTPositionManagerContract(false, chainId)
  const v4Contract = useV4NFTPositionManagerContract(false, chainId)
  return version === ProtocolVersion.V3 ? v3Contract : v4Contract
}

export function usePositionTokenURI(
  tokenId: TokenId | undefined,
  chainId?: UniverseChainId,
  version?: ProtocolVersion,
): UsePositionTokenURIResult {
  const contract = useNFTPositionManagerContract(version ?? ProtocolVersion.V3, chainId)
  const { data, isLoading, error } = useQuery({
    queryKey: getPositionTokenUriQueryKey(tokenId, chainId, version),
    enabled: tokenId !== undefined && Boolean(contract),
    queryFn: async () => {
      const input = positionTokenUriQueryInputHex(tokenId)
      if (!input || !contract) {
        return null
      }
      const uri = await contract.tokenURI(input)
      return uri ?? null
    },
  })

  return useMemo(() => {
    if (error || tokenId === undefined) {
      return {
        valid: false,
        loading: false,
      }
    }
    if (isLoading) {
      return {
        valid: true,
        loading: true,
      }
    }
    if (!data) {
      return {
        valid: false,
        loading: false,
      }
    }

    const parsed = parseOnchainPositionTokenURI(data)
    if (!parsed.valid) {
      return { valid: false, loading: false }
    }

    return {
      valid: true,
      loading: false,
      result: parsed.result,
    }
  }, [error, isLoading, data, tokenId])
}
