import {
  buildPoolOgImageUrl,
  buildTokenOgImageUrl,
} from 'shared-cloud/cloudApiPaths'
import type { Data } from './cache'

export function refreshTokenMetaCacheEntry(
  cached: Data,
  origin: string,
  chainName: string,
  pathTokenAddress: string,
  pageUrl: string,
): Data {
  return {
    ...cached,
    url: pageUrl,
    image: buildTokenOgImageUrl(origin, chainName, pathTokenAddress),
  }
}

export function refreshPoolMetaCacheEntry(
  cached: Data,
  origin: string,
  chainName: string,
  poolAddress: string,
  pageUrl: string,
): Data {
  return {
    ...cached,
    url: pageUrl,
    image: buildPoolOgImageUrl(origin, chainName, poolAddress),
  }
}
