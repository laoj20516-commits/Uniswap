/**
 * TokenWeb 服务 - 对应前端 TokenWebDocument / TokenWebQuery
 *
 * 数据由 {@link queryTokenWebForMeta}（graphql/services/metaWebDataService）统一提供。
 */

import { queryTokenWebForMeta } from '../../../graphql/services/metaWebDataService.js'
import type { Data } from '../types.js'

export async function queryTokenWeb(networkName: string, tokenAddress: string, url: string): Promise<Data | undefined> {
  return queryTokenWebForMeta(networkName, tokenAddress, url)
}

/** @deprecated 使用 queryTokenWeb */
export const getToken = queryTokenWeb
