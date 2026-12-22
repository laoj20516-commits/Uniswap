/**
 * Explore Connect RPC contract: handlers return @uniswap/client-explore protobuf
 * Message instances only (serialized with toJson), matching frontend
 * useExploreStatsQuery / useProtocolStatsQuery.
 *
 * Keep CLIENT_EXPLORE_PACKAGE_VERSION aligned with backend/package.json and root
 * resolutions["@uniswap/client-explore"].
 */
import {
  DailyProtocolTvl,
  ExplorerStats,
  ExploreStatsResponse,
  FeeData,
  HistoricalProtocolVolume,
  ProtectionInfo,
  ProtocolStatsResponse,
  TokenRankingsList,
  TokenRankingsResponse,
  TokenRankingsStat,
  VolumeSplit,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb.js'

export const CLIENT_EXPLORE_PACKAGE_VERSION = '0.0.17' as const

export {
  ExploreStatsResponse,
  ProtocolStatsResponse,
  ExplorerStats,
  TokenRankingsStat,
  TokenRankingsList,
  TokenRankingsResponse,
  FeeData as FeeDataProtobuf,
  ProtectionInfo as ProtectionInfoProtobuf,
}

export function createEmptyExploreStatsResponse(): ExploreStatsResponse {
  return new ExploreStatsResponse({
    stats: new ExplorerStats({
      tokenStats: [],
      poolStats: [],
      poolStatsV2: [],
      poolStatsV3: [],
      poolStatsV4: [],
      transactionStats: [],
    }),
  })
}

export function createEmptyProtocolStatsResponse(): ProtocolStatsResponse {
  return new ProtocolStatsResponse({
    dailyProtocolTvl: new DailyProtocolTvl({ v2: [], v3: [], v4: [] }),
    historicalProtocolVolume: new HistoricalProtocolVolume({
      Month: new VolumeSplit({ v2: [], v3: [], v4: [] }),
    }),
  })
}
