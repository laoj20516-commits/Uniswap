/**
 * PoolWeb 服务 - 对应前端 V3PoolDocument/V3PoolQuery、V2PairDocument/V2PairQuery
 *
 * 数据由 {@link queryPoolWebForMeta}（graphql/services/metaWebDataService）统一提供。
 */

import { queryPoolWebForMeta } from '../../../graphql/services/metaWebDataService.js'
import type { Data } from '../types.js'

export async function queryPoolWeb(networkName: string, poolAddress: string, url: string): Promise<Data | undefined> {
  return queryPoolWebForMeta(networkName, poolAddress, url)
}

/** @deprecated 使用 queryPoolWeb */
export const getPool = queryPoolWeb
