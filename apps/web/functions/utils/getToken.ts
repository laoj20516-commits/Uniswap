import { isInvalidExploreTokenMetaPath } from 'shared-cloud/metaPathValidation'
import {
  exploreUrlParamToGraphqlChain,
  tokenGraphqlAddressFromPath,
} from 'shared-cloud/cloudApiPaths'
import { formatTokenMetatagTitleName } from '../../src/shared-cloud/metatags'
import { TokenWebDocument, TokenWebQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { Data } from './cache'
import { getFunctionsApolloClient } from '../client'
import { resolveAbsoluteAssetUrl } from './resolveAbsoluteAssetUrl'

export default async function getToken(networkName: string, tokenAddress: string, url: string) {
  if (isInvalidExploreTokenMetaPath(networkName, tokenAddress)) {
    return undefined
  }
  const gqlChain = exploreUrlParamToGraphqlChain(networkName)
  if (!gqlChain) {
    return undefined
  }
  const origin = new URL(url).origin
  const client = getFunctionsApolloClient(origin)
  const image = origin + '/api/image/tokens/' + networkName + '/' + tokenAddress
  const { data } = await client.query<TokenWebQuery>({
    query: TokenWebDocument,
    variables: {
      chain: gqlChain,
      address: tokenGraphqlAddressFromPath(networkName, tokenAddress),
    },
  })
  const asset = data?.token
  if (!asset) {
    return undefined
  }

  const title = formatTokenMetatagTitleName(asset.symbol, asset.name)

  const formattedAsset: Data = {
    title,
    image,
    url,
    tokenData: {
      symbol: asset.symbol ?? 'UNK',
    },
    ogImage: resolveAbsoluteAssetUrl(origin, asset.project?.logo?.url),
    name: asset.name ?? 'Token',
  }
  return formattedAsset
}
