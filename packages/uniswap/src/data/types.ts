import { type QueryResult } from '@apollo/client'
import { ApolloError } from '@apollo/client/errors'

/**
 * Apollo QueryResult<T> 的封装类型，用于 data 层统一返回「带 refetch/error」的查询结果。
 * - 固定包含：data、loading
 * - 可选：networkStatus、refetch、error（ApolloError 或 Error）
 * refetch 接受 Apollo refetch 或任意可调用的重试函数（SearchModal/SelectorBaseList 仅需 () => void）。
 */
export type GqlResult<T> = Pick<QueryResult<T>, 'data' | 'loading'> &
  Partial<Pick<QueryResult<T>, 'networkStatus'>> & {
    /** Apollo refetch 或任意重试回调，消费端（如 SelectorBaseList）仅调用不关心返回值 */
    refetch?: QueryResult<T>['refetch'] | (() => void) | (() => Promise<unknown>)
    error?: ApolloError | Error
  }

/**
 * 代币/项目垃圾与风险等级。
 * - LOW (0): 对应 TokenProject.isSpam = false
 * - MEDIUM (1): 对应 TokenProject.isSpam = true
 * - HIGH (2): 名称中含 URL 等高风险
 */
export enum SpamCode {
  LOW = 0,
  MEDIUM = 1,
  HIGH = 2,
}

/**
 * 探索页排序维度（TVL、市值、成交量、热度）。
 * 不含 TRENDING；热度类「Trending」见 CustomRankingType（与 backend tokenRankingsConfig RankingType 对齐）。
 * 当前未包含在 protobuf 生成类型中，在此定义；等后端加入 protobuf 后可移除。
 * @see https://github.com/Uniswap/backend/blob/397033c6c63703f2dddfd5ae4bb95c54ecd0c23b/packages/services/explore/src/model/types.ts#L19-L30
 */
export enum RankingType {
  TotalValueLocked = 'TOTAL_VALUE_LOCKED',
  MarketCap = 'MARKET_CAP',
  Volume = 'VOLUME',
  Popularity = 'POPULARITY',
}

/**
 * 扩展排序类型：1 日涨跌幅升序/降序、Trending（TRENDING 仅在此枚举，不在 RankingType）。
 */
export enum CustomRankingType {
  PricePercentChange1DayAsc = 'PRICE_PERCENT_CHANGE_1_DAY_ASC',
  PricePercentChange1DayDesc = 'PRICE_PERCENT_CHANGE_1_DAY_DESC',
  Trending = 'TRENDING',
}

/**
 * 认证请求 payload，用于请求头或签名参数。
 * - x-uni-address: 地址（ambient global Address from root index.d.ts）
 * - x-uni-timestamp: 时间戳（数字）
 */
export type AuthData = {
  'x-uni-address': Address
  'x-uni-timestamp': number
}
