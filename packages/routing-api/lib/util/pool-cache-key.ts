import { Protocol } from '@laotl5342/router-sdk'
import { ChainId } from '@laotl5342/sdk-core'

export const S3_POOL_CACHE_KEY = (baseKey: string, chain: ChainId, protocol: Protocol) =>
  `${baseKey}-${chain}-${protocol}`
