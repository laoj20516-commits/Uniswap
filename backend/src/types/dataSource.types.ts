/**
 * 数据源结构类型定义
 *
 * 基于以下三个维度确定：
 * 1. GraphQL Schema 定义 (server/src/graphql/schema.ts)
 * 2. 前端查询需求 (packages/uniswap/src/data/graphql/uniswap-data-api/)
 *    - web/token.graphql - Token 详细查询
 *    - web/pool.graphql - Pool 查询 (V2/V3/V4)
 *    - web/portfolios.graphql - Portfolio 查询
 *    - web/search.graphql - Token 搜索查询
 *    - web/tokenCharts.graphql - Token 图表数据查询
 *    - queries.graphql - 通用 fragments (TokenParts, TokenMarketParts 等)
 * 3. Resolver 转换能力 (server/src/graphql/resolvers/)
 *
 * 这些接口定义了本地 JSON 文件（如 localTokens.json）应该包含的完整数据结构
 * 确保覆盖所有前端 GraphQL 查询所需的字段
 */

// Import types and enums from frontend generated types for consistency
import type { Chain } from '../types/chain.js'
import type {
  Currency,
  V2Pair,
  V3Pool,
  V4Pool,
  GraphQLTypename,
  Amount as GraphQLAmount,
} from '../types/graphql.js'
// Re-export enums for convenience
export { Chain, Currency, GraphQLTypename }
/**
 * 金额类型 - 完全等同于 GraphQL Amount 类型
 *
 * 生成的 GraphQL 类型定义：
 *   export type Amount = IAmount & {
 *     __typename?: 'Amount';
 *     currency?: Currency;
 *     id: ID;
 *     value: Float;
 *   }
 *
 * 为了保证「一致」而不是「仅兼容」，这里直接使用 GraphQLAmount 作为别名。
 * 如需从 JSON 读取字符串数值，请在脚本/服务中先转换为 number 再赋值给该类型。
 */
export type Amount = GraphQLAmount

/**
 * 图片类型 - 对应 GraphQL Image 类型
 */
export interface Image {
  /** 图片的唯一标识符（如果存在 Image 对象，则必需） */
  id: string
  /** 图片 URL（必需） */
  url: string
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.Image
}

/**
 * 安全级别枚举 - 对应 GraphQL SafetyLevel
 */
export type SafetyLevel = 'VERIFIED' | 'MEDIUM_WARNING' | 'STRONG_WARNING' | 'BLOCKED'

/**
 * Token 标准枚举 - 对应 GraphQL TokenStandard
 */
export type TokenStandard = 'NATIVE' | 'ERC20'

/**
 * Token 项目中的 Token 引用
 * 用于 TokenProject.tokens 字段
 * 扩展以支持 Pool 数据中的 token0/token1 字段
 */
export interface TokenReference {
  /** Token 的唯一标识符，格式: "chainId:address" */
  id: string
  /** 链名称 */
  chain: Chain
  /** Token 地址 */
  address: string
  /** Token 符号（可选，用于日志和显示） */
  symbol?: string | null
  /** Token 名称（可选） */
  name?: string | null
  /** Token 小数位数（可选） */
  decimals?: number | null
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.Token
}

/**
 * Token 项目市场数据 - 对应 TokenProjectMarket
 * 用于 TokenProject.markets 字段
 *
 * 基于前端查询：
 * - TokenProjectMarketsParts fragment (queries.graphql:927)
 * - TokenWeb query (token.graphql:48)
 */
export interface TokenProjectMarket {
  /** 市场数据的唯一标识符 */
  id?: string
  /** Token 项目引用 */
  tokenProject?: TokenProject
  /** 货币类型 */
  currency?: Currency
  /** 当前价格 */
  price?: Amount
  /** 完全稀释估值 */
  fullyDilutedValuation?: Amount
  /** 市值 */
  marketCap?: Amount
  /** 24小时价格变化百分比 */
  pricePercentChange24h?: Amount
  /** 相对变化24小时 */
  relativeChange24?: Amount
  /** 52周最高价 */
  priceHigh52W?: Amount
  /** 52周最低价 */
  priceLow52W?: Amount
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.TokenProjectMarket
}

/**
 * CoinGecko API 响应数据结构
 */
export interface CoinGeckoCoinData {
  id: string
  name: string
  description?: {
    en?: string
  }
  links?: {
    homepage?: string[]
    twitter_screen_name?: string
  }
  image?: {
    large?: string
    small?: string
    thumb?: string
  }
}

/**
 * Token 项目 - 对应 GraphQL TokenProject 类型
 * 用于 Token.project 字段
 */
export interface TokenProject {
  /** 项目的唯一标识符（必需） */
  id: string
  /** 项目名称 */
  name?: string | null
  /** 项目描述 */
  description?: string | null
  /** 项目主页 URL */
  homepageUrl?: string | null
  /** 信息链接（链的探索页面链接） */
  infoLink?: string | null
  /** Twitter 用户名 */
  twitterName?: string | null
  /** Logo URL（已废弃，使用 logo） */
  logoUrl?: string | null
  /** Logo 图片对象 - 如果存在，id 和 url 字段是必需的 */
  logo?: Image | null
  /** Logo URI（用于兼容） */
  logoURI?: string | null
  /** 是否为垃圾代币 */
  isSpam?: boolean
  /** 垃圾代码 */
  spamCode?: number | null
  /** 安全级别 */
  safetyLevel?: SafetyLevel
  /** 项目下的所有 Token */
  tokens?: TokenReference[]
  /** 项目市场数据（按货币） */
  markets?: TokenProjectMarket[]
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.TokenProject
}

/**
 * Token 市场价格数据 — 用于 `localTokens.json` / `unifiedDataSource` 中嵌套的 `market` 对象。
 *
 * 与 `backend/src/graphql/schema.ts` 里 `type TokenMarket` 的关系：
 * - API 层使用参数化字段（如 `volume(duration: HistoryDuration!)`、`pricePercentChange(duration: …)`）。
 * - 本地 JSON 常把常用 duration **物化**为扁平名：`volume24H`、`volumeUSD`、`pricePercentChange24H` 等。
 * - 因此本接口是 **本地/统一数据源形状**，字段是上述物化列的超集；不等同于 SDL 字面量列表。
 *
 * 注意：`token` 字段在 JSON 中可能存在，但在 Resolver 中通常从 parent 注入，故标为可选。
 */
export interface TokenMarket {
  /** 市场数据的唯一标识符 */
  id?: string
  /** Token 引用（可选，Resolver 中从 parent 传递） */
  token?: TokenReference
  /** 当前价格 */
  price?: Amount
  /** 与 `price` 并列时常表示 USD 计价（本地 JSON / 部分管道字段名） */
  priceUSD?: Amount
  /** 总锁定价值 (TVL) - 如果存在，value 字段是必需的 */
  totalValueLocked?: Amount
  /** 与 `totalValueLocked` 同义的本地简写 */
  tvl?: Amount
  /** 交易量（通用） */
  volume?: Amount
  /** 24小时交易量 */
  volume24H?: Amount
  /**
   * 24h 成交量（USD）— 与 `volume` / `volume24H` 常等价之一即可存在（子图、Explore、脚本常用此键名）。
   * 对应 API 概念上的 `volume(duration: DAY)`，非 GraphQL schema 顶层固定字段名。
   */
  volumeUSD?: Amount
  /** Explore / 前端多周期量（可由 consolidate 从池子聚合估算写入） */
  volume1Hour?: Amount
  volume1Week?: Amount
  volume1Month?: Amount
  volume1Year?: Amount
  /** 价格变化百分比（可以是负数） */
  pricePercentChange?: Amount
  /** 24h 涨跌幅；与 `pricePercentChange` 二选一或并存 */
  pricePercentChange24H?: Amount
  /** 多周期涨跌幅（数据源或下游可能写入） */
  pricePercentChange1Hour?: Amount
  pricePercentChange1Day?: Amount
  pricePercentChange1Week?: Amount
  pricePercentChange1Month?: Amount
  pricePercentChange1Year?: Amount
  /** 52周最高价 - 如果存在，value 字段是必需的 */
  priceHigh52W?: Amount
  /** 52周最低价 - 如果存在，value 字段是必需的 */
  priceLow52W?: Amount
  /** 完全稀释估值 */
  fullyDilutedValuation?: Amount
  /** 市值 */
  marketCap?: Amount
  /** 价格来源 */
  priceSource?: 'SUBGRAPH_V2' | 'SUBGRAPH_V3' | 'SUBGRAPH_V4' | 'UNISWAP_X'
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.TokenMarket
}

/**
 * 费用数据 - 对应 GraphQL FeeData 类型
 * 用于 Token.feeData 字段
 *
 * Ingress only: JSON / localFeeData 可能含字段级 `null`。
 * 官方 codegen Maybe<T> = T | undefined（见 packages/uniswap … types-and-hooks.ts）。
 * 进入 GraphQL resolver / 缓存前须经 normalizeFeeDataForGraphQL（graphql/utils/feeDataGraphQL.ts）。
 */
export interface FeeData {
  /** 卖出费用（基点） */
  sellFeeBps?: string | null
  /** 买入费用（基点） */
  buyFeeBps?: string | null
  /** 是否在转账时收取费用 */
  feeTakenOnTransfer?: boolean | null
  /** 外部转账是否失败 */
  externalTransferFailed?: boolean | null
  /** 卖出是否回滚 */
  sellReverted?: boolean | null
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.FeeData
}

/**
 * Blockaid 费用 - 对应 GraphQL BlockaidFees 类型
 */
export interface BlockaidFees {
  /** 转账费用 */
  transfer?: number | string
  /** 买入费用 */
  buy?: number | string
  /** 卖出费用 */
  sell?: number | string
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.BlockaidFees
}

/**
 * 保护攻击类型 - 对应 GraphQL ProtectionAttackType
 */
export type ProtectionAttackType =
  | 'UNKNOWN'
  | 'METADATA'
  | 'INORGANIC_VOLUME'
  | 'AIRDROP_PATTERN'
  | 'DYNAMIC_ANALYSIS'
  | 'STATIC_CODE_SIGNATURE'
  | 'KNOWN_MALICIOUS'
  | 'IMPERSONATOR'
  | 'UNSTABLE_TOKEN_PRICE'
  | 'RUGPULL'
  | 'HIGH_FEES'
  | 'HONEYPOT'

/**
 * 保护结果 - 对应 GraphQL ProtectionResult
 */
export type ProtectionResult = 'UNKNOWN' | 'MALICIOUS' | 'BENIGN' | 'SPAM' | 'WARNING'

/**
 * 保护信息 - 对应 GraphQL ProtectionInfo 类型
 * 用于 Token.protectionInfo 字段
 */
export interface ProtectionInfo {
  /** 保护结果 */
  result?: ProtectionResult
  /** 攻击类型列表 */
  attackTypes?: ProtectionAttackType[]
  /** Blockaid 费用信息 */
  blockaidFees?: BlockaidFees
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.ProtectionInfo
}

/**
 * 本地 Token 数据源结构
 *
 * 这是 localTokens.json 文件中每个 Token 对象的完整结构定义
 * 基于：
 * - GraphQL Schema: Token, TokenProject, TokenMarket, FeeData, ProtectionInfo
 * - 前端查询: TokenWeb query (token.graphql)
 * - Resolver 转换: QueryResolver.token, TokenResolver.project/market/feeData/protectionInfo
 */
export interface LocalTokenDataSource {
  /**
   * ========== Token 基础字段 (对应 GraphQL Token 类型) ==========
   */

  /** Token 的唯一标识符，格式: "chainId:address"（必需） */
  id?: string

  /** 链 ID（数字）；与 `chain` 并存时，合并阶段以 `chainId` 为准对齐 `chain`（与前端 UniverseChainId / GraphQL Chain 一致，见 localDataService.normalizeTokenForMerge）。 */
  chainId?: number

  /**
   * 链名称（GraphQL Chain 枚举）。
   * Local JSON may still store numeric/string chainId before merge normalize — accept wire variants.
   */
  chain?: Chain | number | string

  /** Token 合约地址（本地 JSON 边界：原生可为 null；emit GraphQL parent 时用 toGraphQLTokenParentAddress） */
  address?: string | null

  /** Token 符号 */
  symbol?: string | null

  /** Token 名称 */
  name?: string | null

  /** Token 小数位数 */
  decimals?: number

  /** Token 标准 */
  standard?: TokenStandard

  /** Logo URI（用于兼容 tokenlist.json 格式） */
  logoURI?: string

  /** 标签数组（可选，符合 TokenInfo schema，最多10个 TagIdentifier） */
  tags?: TagIdentifier[]

  /** 扩展属性（可选，符合 TokenInfo schema ExtensionMap） */
  extensions?: ExtensionMap

  /**
   * ========== 价格相关字段（用于快速访问，会被 market 字段覆盖） ==========
   */

  /** 当前价格（数字，用于快速访问） */
  price?: number

  /** 24小时价格变化百分比（数字，用于快速访问） */
  priceChange24h?: number

  /** 1小时价格变化百分比（数字，用于快速访问） */
  priceChange1h?: number

  /**
   * ========== Token 项目数据 (对应 GraphQL TokenProject) ==========
   *
   * Resolver 转换逻辑：
   * - TokenResolver.project 会从 _localData.project 读取
   * - 如果存在，直接使用；否则调用 getTokenProjectData 服务
   */
  project?: TokenProject

  /**
   * ========== Token 市场数据 (对应 GraphQL TokenMarket) ==========
   *
   * Resolver 转换逻辑：
   * - TokenResolver.market 会从 _localData.market 读取
   * - 字段会被 cleanFloatValue 和 cleanFloatValueAllowNegative 验证和清理
   * - 如果不存在，会调用 getTokenMarketData 服务
   */
  market?: TokenMarket

  /**
   * ========== 费用数据 (对应 GraphQL FeeData) ==========
   *
   * Resolver 转换逻辑：
   * - TokenResolver.feeData 会从 _localData.feeData 读取
   * - 如果不存在，会调用 getTokenFeeData 服务
   */
  feeData?: FeeData

  /**
   * ========== 保护信息 (对应 GraphQL ProtectionInfo) ==========
   *
   * Resolver 转换逻辑：
   * - TokenResolver.protectionInfo 会从 _localData.protectionInfo 读取
   * - 如果不存在，会调用 getTokenProtectionInfo 服务
   */
  protectionInfo?: ProtectionInfo

  /**
   * ========== 其他扩展字段 ==========
   */

  /** 是否为桥接 Token */
  isBridged?: boolean

  /** GraphQL 类型名称（用于 Apollo Client 缓存） */
  __typename?: 'Token'

  /** 请求上下文（可选，用于日志和调试） */
  context?: Record<string, unknown>
}

/**
 * TokenListDataSource 类型，用于 tokenlist.json 文件，符合 tokenlist.schema.json 规范
 *
 */
export interface VersionInfo {
  /** 主版本号（必需，>= 0） */
  major: number
  /** 次版本号（必需，>= 0） */
  minor: number
  /** 补丁版本号（必需，>= 0） */
  patch: number
}

/**
 * Token List 数据源类型（符合 tokenlist.schema.json）
 */
export interface TokenListDataSource {
  /** 列表名称（必需，1-30 个字符，匹配 ^[\w ]+$） */
  name: string
  /** 时间戳（必需，ISO 8601 格式） */
  timestamp: string
  /** 版本信息（必需） */
  version: VersionInfo
  /** Token 列表（必需，至少1个，最多10000个） */
  tokens: TokenListToken[]
  /** 可选：chainId_tokenAddress → TokenInfo 映射，最多 10000 项 */
  tokenMap?: Record<string, TokenListToken>
  /** 标签定义（可选，最多20个属性，属性名是 TagIdentifier） */
  tags?: Record<string, TagDefinition>
  /** Logo URI（可选，格式为 URI） */
  logoURI?: string
  /** 关键词（可选，最多20个，唯一值，每个1-20个字符，匹配 ^[\w ]+$） */
  keywords?: string[]
}

/**
 * Extension 原始值类型（符合 tokenlist.schema.json ExtensionPrimitiveValue）
 */
export type ExtensionPrimitiveValue = string | boolean | number | null

/**
 * Extension 值类型（符合 tokenlist.schema.json ExtensionValue）
 * 可以是原始值或嵌套对象（最多3层嵌套）
 */
export type ExtensionValue =
  | ExtensionPrimitiveValue
  | ExtensionMap
  | Record<string, ExtensionPrimitiveValue | Record<string, ExtensionPrimitiveValue>>

/**
 * Extension Map 类型（符合 tokenlist.schema.json ExtensionMap）
 * 最多10个属性，属性名必须是 ExtensionIdentifier（1-40个字符，匹配 ^[\w]+$）
 */
export interface ExtensionMap {
  [key: string]: ExtensionValue
}

/**
 * Tag Identifier 类型（符合 tokenlist.schema.json TagIdentifier）
 * 1-10个字符，匹配 ^[\w]+$
 */
export type TagIdentifier = string

/**
 * Tag Definition 类型（符合 tokenlist.schema.json TagDefinition）
 */
export interface TagDefinition {
  /** Tag 名称，1-20个字符，匹配 ^[ \w]+$ */
  name: string
  /** Tag 描述，1-200个字符，匹配 ^[ \w\.,:]+$ */
  description: string
}

/**
 * Token 列表中的单个 Token（符合 tokenlist.schema.json TokenInfo）
 */
export interface TokenListToken {
  /** 链 ID（必需，最小值为1） */
  chainId: number
  /** Token 地址（必需，EVM: 0x+40 hex，或 Solana: Base58 32-44 字符） */
  address: string
  /** Token 名称（必需，0-60 字符，允许空字符串或匹配 ^[ \S+]+$） */
  name: string
  /** Token 符号（必需，0-20 字符，允许空字符串或匹配 ^\S+$） */
  symbol: string
  /** 小数位数（必需，0-255） */
  decimals: number
  /** Logo URI（可选，格式为 URI） */
  logoURI?: string
  /** 标签数组（可选，最多10个 TagIdentifier） */
  tags?: TagIdentifier[]
  /** 扩展属性（可选，符合 ExtensionMap） */
  extensions?: ExtensionMap
}

/**
 * Pool Token 数据（用于 localPools.json 中的 token0/token1）
 */
export interface PoolToken {
  /** Token 的唯一标识符 */
  id: string
  /** Token 地址 */
  address: string
  /** 链名称 */
  chain: Chain
  /** 小数位数 */
  decimals: number
  /** Token 名称 */
  name: string
  /** Token 符号 */
  symbol: string
  /** Token 标准 */
  standard: TokenStandard
  /**
   * Token 价格（USD，可选）
   *
   * 如果不存在，使用默认值 '0'
   * 对应 GraphQL schema: Token.priceUSD 字段
   */
  priceUSD?: string
  /** GraphQL 类型名称 */
  __typename?: 'Token'
}

/**
 * V4 Pool Hook 数据源结构
 *
 * 用于 V4 Pool 的 hook 字段
 * 对应 GraphQL schema: type V4PoolHook { id: ID!, address: String! }
 *
 * ⚠️ IMPORTANT: 完全匹配 schema 定义
 * - id: ID! (必需) - Hook 的唯一标识符
 * - address: String! (必需) - Hook 地址
 *   - EVM 链：42 字符以太坊地址（0x + 40 hex）
 *   - Solana：Base58 地址（32-44 字符）
 *
 * ⚠️ 仅用于 V4 pools，V2/V3 pools 不使用此字段
 *
 * ✅ 不需要默认值，所有字段都是必需的（与 schema 定义一致）
 */
export interface V4PoolHookDataSource {
  /** Hook 的唯一标识符（必需，对应 schema: id: ID!） */
  id: string
  /** Hook 地址（必需，对应 schema: address: String!）
   * - EVM 链：42 字符以太坊地址（0x + 40 hex）
   * - Solana：Base58 地址（32-44 字符）
   */
  address: string
  /** GraphQL 类型名称（可选，用于 Apollo Client 缓存） */
  __typename?: 'V4PoolHook'
}

/**
 * Pool 数据源结构
 *
 * 用于 localPools.json 文件
 *
 * 基于前端查询：
 * - V3Pool query (pool.graphql:26)
 * - V4Pool query (pool.graphql:59)
 * - V2Pair query (pool.graphql:167)
 *
 * ⚠️ V4 Pool 特殊处理：
 * - V4 pools 使用 poolId (64-char hash) 而不是 address (42-char)
 * - V4 pools 必须有 poolId 字段（必需）
 * - V4 pools 必须有 hook 字段（可以是 null，但字段必须存在）
 * - V4 pools 不使用 address 字段（如果存在会被忽略）
 *
 * ⚠️ V2/V3 Pool 特殊处理：
 * - V2/V3 pools 使用 address (42-char) 而不是 poolId
 * - V2/V3 pools 必须有 address 字段（必需）
 * - V2/V3 pools 不使用 poolId 字段
 * - V2/V3 pools 不使用 hook 字段
 */
export interface LocalPoolDataSource {
  context: Record<string, unknown> | undefined
  /** Pool 的唯一标识符（V2/V3: 地址, V4: poolId） */
  id: string
  /** 链名称（必需） */
  chain: Chain
  /** 链 ID（必需） */
  chainId: number
  /** 协议版本（必需） */
  protocolVersion: 'V2' | 'V3' | 'V4'
  /** 费用层级（V3/V4 必需，V2 不使用） */
  feeTier?: string | number
  /**
   * Pool 地址（V2/V3 Pool 必需，V4 Pool 不使用）
   *
   * V2/V3: 42 字符地址 (0x + 40 hex)
   * V4: 不使用此字段，使用 poolId 代替
   */
  address?: string
  /**
   * Pool ID（仅 V4，V4 Pool 必需）
   *
   * V4: 64 字符哈希 (0x + 62 hex)
   * V2/V3: 不使用此字段
   *
   * ⚠️ 对于 V4 pools，此字段是必需的（即使标记为可选，实际使用时必须提供）
   */
  poolId?: string
  /**
   * Hook 地址（仅 V4，V4 Pool 必需）
   *
   * V4: 必须存在（可以是 null，但字段必须存在）
   * V2/V3: 不使用此字段
   *
   * ⚠️ 对于 V4 pools，此字段是必需的（即使标记为可选，实际使用时必须提供）
   *
   * 对应 GraphQL schema: V4Pool.hook: V4PoolHook
   * Schema 定义: hook: V4PoolHook (可选，可以是 null)
   *
   * - hook 可以是 null（表示没有 hook）
   * - 如果 hook 存在，id 和 address 都是必需字段（完全匹配 V4PoolHookDataSource 接口）
   * - hook.address 根据链类型：
   *   - EVM 链：42 字符以太坊地址（0x + 40 hex）
   *   - Solana：Base58 地址（32-44 字符）
   *
   * ✅ 不需要默认值，与 schema 定义完全一致
   */
  hook?: V4PoolHookDataSource | null
  /**
   * V4 tick spacing（可选；子图 / 本地 SOR 池文件）
   */
  tickSpacing?: string | number
  /** Token0 */
  token0: PoolToken
  /** Token1 */
  token1: PoolToken
  /** Token0 供应量 */
  token0Supply: string
  /** Token1 供应量 */
  token1Supply: string
  /** 总流动性 */
  totalLiquidity?: string | Amount
  /** 总流动性（Amount 格式） */
  totalLiquidityAmount?: Amount
  /** 24小时总流动性变化百分比 */
  totalLiquidityPercentChange24h?: Amount
  /** Token0 价格 */
  token0Price?: number
  /** Token1 价格 */
  token1Price?: number
  /** 交易数量 */
  txCount?: number
  /** 子图 lifetime cumulative volume（USD）；不是 24h volume，勿用于 APR / cumulativeVolume(DAY) */
  volumeUSD?: Amount
  /** 24h 交易量 USD — 对齐官方 cumulativeVolume(duration: DAY) / 最新 poolDayData 桶 */
  volume24h?: Amount
  /** 30天交易量（USD）- 从 volumeUSD 计算（volumeUSD * 30）或从历史数据获取 */
  volume30d?: Amount
  /** 历史交易量（时间序列） */
  historicalVolume?: Array<{
    value: number
    timestamp: number
  }>
  /** 价格历史（时间序列） */
  priceHistory?: Array<{
    timestamp: number
    token0Price: number
    token1Price: number
  }>
  /** 总锁定价值（USD） */
  totalValueLockedUSD?: Amount
  /** 总锁定价值（ETH）- V2 专用，用于计算 reserveETH */
  totalValueLockedETH?: Amount | string | number
  /**
   * Reserve USD（V2 专用）
   *
   * V2 Pair 的储备价值（USD），用于计算 TVL
   * 对应 GraphQL schema: V2Pair 的 reserveUSD 字段（如果存在）
   *
   * ⚠️ 仅用于 V2 pairs，V3/V4 pools 不使用此字段
   * 如果存在，优先使用此字段计算 TVL（作为 totalValueLockedUSD 的备选）
   */
  reserveUSD?: Amount | string | number
  /**
   * Reserve0（V2 专用）
   *
   * V2 Pair 的 Token0 储备量
   * 对应 GraphQL schema: V2Pair 的 reserve0 字段（如果存在）
   *
   * ⚠️ 仅用于 V2 pairs，V3/V4 pools 不使用此字段
   */
  reserve0?: string | number
  /**
   * Reserve1（V2 专用）
   *
   * V2 Pair 的 Token1 储备量
   * 对应 GraphQL schema: V2Pair 的 reserve1 字段（如果存在）
   *
   * ⚠️ 仅用于 V2 pairs，V3/V4 pools 不使用此字段
   */
  reserve1?: string | number
  /** 年化收益率 */
  apr?: string
  /**
   * 奖励活动（仅 V4，V4 Pool 可选）
   *
   * 对应 GraphQL schema: V4Pool.rewardsCampaign: RewardsCampaign
   *
   * V4: 可选字段，如果存在则包含奖励活动信息
   * V2/V3: 不使用此字段
   */
  rewardsCampaign?: {
    /** 奖励活动的唯一标识符（必需，如果存在 rewardsCampaign） */
    id: string
    /** 增强的年化收益率（必需，如果存在 rewardsCampaign） */
    boostedApr: number
    /** 开始时间戳（可选） */
    startTimestamp?: number | null
    /** 结束时间戳（可选） */
    endTimestamp?: number | null
    /** 总奖励分配（可选） */
    totalRewardAllocation?: string | null
    /** 已分配奖励（可选） */
    distributedRewards?: string | null
    /** GraphQL 类型名称 */
    __typename?: 'RewardsCampaign'
  } | null
  /** 创建时间戳 */
  createdAt?: number
  /** 创建时间戳（GraphQL 字段名） */
  createdAtTimestamp?: number
  /** 创建区块号（对应 subgraph 的 createdAtBlockNumber 字段） */
  createdAtBlockNumber?: number
  /** 更新时间戳 */
  updatedAt?: number
  /**
   * V3 池子流动性（可选，V3/V4 专用）
   *
   * V3/V4 池子的流动性值，用于计算报价
   * 对应 GraphQL schema: V3Pool.liquidity 字段
   */
  liquidity?: string | number
  /**
   * V3 池子 sqrtPrice（可选，V3/V4 专用）
   *
   * V3/V4 池子的平方根价格，用于计算报价
   * 对应 GraphQL schema: V3Pool.sqrtPrice 字段
   */
  sqrtPrice?: string | number
  /**
   * V3 池子 tick（可选，V3/V4 专用）
   *
   * V3/V4 池子的当前 tick，用于计算报价
   * 对应 GraphQL schema: V3Pool.tick 字段
   */
  tick?: string | number
  /**
   * V3 池子 ticks 数组（可选，用于流动性分布）
   *
   * 对应 GraphQL schema: V3Pool.ticks(skip, first): [V3PoolTick]
   * 每项与 V3PoolTick 一致：id, tickIdx, liquidityGross, liquidityNet, price0, price1
   */
  ticks?: Array<{
    id?: string
    tickIdx?: number
    liquidityGross?: string
    liquidityNet?: string
    price0?: string
    price1?: string
  }>
  /**
   * V2 池子总供应量（可选，V2 专用）
   *
   * V2 Pair 的总供应量
   * 对应 GraphQL schema: V2Pair.totalSupply 字段
   */
  totalSupply?: string | number
}

/**
 * Portfolio Token 余额
 *
 * 基于前端查询：
 * - PortfolioTokenBalanceParts fragment (portfolios.graphql:17)
 * - QuickTokenBalanceParts fragment (portfolios.graphql:1)
 * - TokenBalanceParts fragment (queries.graphql:326)
 */
export interface PortfolioTokenBalance {
  /** 余额的唯一标识符（必需） */
  id: string
  /** Token 信息（必需） */
  token: {
    /** Token 的唯一标识符（必需） */
    id: string
    /** Token 地址（可选） */
    address?: string | null
    /** 链名称（必需） */
    chain: Chain
    /** Token 符号（可选） */
    symbol?: string | null
    /** Token 名称（可选） */
    name?: string | null
    /** Token 小数位数（可选） */
    decimals?: number
    /** Token 标准（可选） */
    standard?: TokenStandard
    /** Token 项目信息（可选，可能由 resolver 生成） */
    project?: {
      id: string
      name?: string | null
      logo?: Image
      logoUrl?: string | null
      isSpam?: boolean
      safetyLevel?: SafetyLevel
      spamCode?: number | null
      tokens?: TokenReference[]
    }
    /** 费用数据（可选，由 resolver 生成） */
    feeData?: FeeData
    /** 保护信息（可选，由 resolver 生成） */
    protectionInfo?: ProtectionInfo
  }
  /** 数量（必需） */
  quantity: string
  /** 计价价值（必需） */
  denominatedValue: {
    /** 价值的唯一标识符（必需） */
    id: string
    /** 价值数值（必需） */
    value: number
    /** 货币类型（可选） */
    currency?: Currency
  }
  /** 是否隐藏（可选） */
  isHidden?: boolean
  /** 区块号（可选，余额查询时的区块号） */
  blockNumber?: number | null
  /** 区块时间戳（可选，余额查询时的区块时间戳，Unix 时间戳，单位：秒） */
  blockTimestamp?: number | null
  /** Token 项目市场数据（可选，用于显示价格变化等，可能由 resolver 生成） */
  tokenProjectMarket?: {
    /** 市场数据的唯一标识符（必需） */
    id: string
    /** 价格变化百分比（可选） */
    pricePercentChange?: Amount
    /** 相对变化24小时（可选） */
    relativeChange24?: Amount
    /** Token 项目信息（必需） */
    tokenProject: {
      id: string
      logoUrl?: string | null
      isSpam?: boolean
    }
  }
  /** GraphQL 类型名称 */
  __typename?: 'TokenBalance'
}

/**
 * Portfolio 数据源结构
 *
 * 用于 localPortfolios.json 文件
 *
 * 基于前端查询：
 * - PortfolioBalances query (queries.graphql:334)
 * - MultiplePortfolioBalances query (queries.graphql:365)
 * - SelectWalletScreen query (queries.graphql:412)
 * - QuickTokenBalancesWeb query (portfolios.graphql:61)
 */
export interface LocalPortfolioDataSource {
  /** Portfolio 的唯一标识符（必需，格式: "portfolio_ownerAddress"） */
  id: string
  /** 所有者地址（必需） */
  ownerAddress: string
  /** 链名称（可选） */
  chain?: Chain
  /** 链 ID（可选） */
  chainId?: number
  /** 总价值（USD）（可选，可能由 resolver 从 tokenBalances 计算生成） */
  totalValueUSD?: Amount
  /** Token 余额列表（可选） */
  tokenBalances?: PortfolioTokenBalance[]
  /**
   * When true, empty `tokenBalances` may be filled via eth_getBalance, curated ERC-20
   * Multicall3 balanceOf, and/or Solana RPC. Set only on Query.portfolios synthesized shells
   * (no local row). Local JSON with an empty array is authoritative (Data API parity) —
   * do not fan out multi-chain RPC.
   */
  allowOnChainNativeBalanceFallback?: boolean
  /**
   * When set with {@link allowOnChainNativeBalanceFallback}, probe these chain IDs
   * (aggregated one-portfolio-per-owner shells). Falls back to {@link chainId} alone.
   */
  fallbackChainIds?: number[]
  /** GraphQL 类型名称 */
  __typename?: 'Portfolio'
}

/**
 * 本地费用数据源结构
 *
 * 用于 localFeeData.json 文件
 * 基于 GraphQL FeeData 类型（server/src/graphql/schema.ts），但包含额外的链和地址信息用于索引
 *
 * GraphQL Schema 定义（schema.ts:431）:
 *   type FeeData {
 *     sellFeeBps: String
 *     buyFeeBps: String
 *     feeTakenOnTransfer: Boolean
 *     externalTransferFailed: Boolean
 *     sellReverted: Boolean
 *   }
 *
 * 注意：
 * - localFeeData.json 中的每个条目包含 FeeData 的所有字段
 * - 额外包含 chain, chainId, address, id 字段用于快速查找
 * - sellFeeBps / buyFeeBps 在 JSON 中可能是数字，ingress 层转为 string | null
 * - 官方 codegen Maybe<T> = T | undefined；GraphQL 边界用 normalizeFeeDataForGraphQL 将 null → undefined
 * - __typename 字段与 FeeData 接口保持一致（使用 GraphQLTypename.FeeData）
 */
export interface LocalFeeDataSource {
  /** 链名称（必需，用于索引） */
  chain: Chain
  /** 链 ID（必需，用于索引） */
  chainId: number
  /** Token 合约地址（必需，用于索引） */
  address: string
  /** 唯一标识符，格式: "chainId:address"（必需） */
  id: string

  /** 卖出费用（基点）- 对应 GraphQL FeeData.sellFeeBps: String */
  sellFeeBps?: string | null
  /** 买入费用（基点）- 对应 GraphQL FeeData.buyFeeBps: String */
  buyFeeBps?: string | null
  /** 是否在转账时收取费用 - 对应 GraphQL FeeData.feeTakenOnTransfer: Boolean */
  feeTakenOnTransfer?: boolean | null
  /** 外部转账是否失败 - 对应 GraphQL FeeData.externalTransferFailed: Boolean */
  externalTransferFailed?: boolean | null
  /** 卖出是否回滚 - 对应 GraphQL FeeData.sellReverted: Boolean */
  sellReverted?: boolean | null
  /** GraphQL 类型名称 - 对应 GraphQL FeeData.__typename */
  __typename?: typeof GraphQLTypename.FeeData
  /** Blockaid / 本地扫描得到的 ProtectionInfo（与 token.protectionInfo 同步） */
  protectionInfo?: ProtectionInfo
  /** ISO 时间戳：最近一次 Blockaid token scan 写入时间 */
  /** Blockaid scan timestamp (enrich:local-fee-data-blockaid) */
  blockaidScannedAt?: string
  /** Local synthesis timestamp (seed:local-protection-info) */
  protectionInfoSynthesizedAt?: string
}

/**
 * 本地交易数据源结构
 *
 * 用于 localTransactions.json 文件
 * 基于 GraphQL PoolTransaction 类型，但支持本地数据格式
 */
export interface LocalTransactionDataSource {
  /** 交易的唯一标识符 */
  id?: string
  /** 交易哈希 */
  hash?: string
  /** 交易哈希（备用字段） */
  transactionHash?: string
  /** 链名称 */
  chain?: Chain | string
  /** 链 ID */
  chainId?: number
  /** 协议版本 */
  protocolVersion?: 'V2' | 'V3' | 'V4'
  /** 版本（兼容字段） */
  version?: 'V2' | 'V3' | 'V4' | string
  /** 协议（兼容字段） */
  protocol?: 'V2' | 'V3' | 'V4' | string
  /** 交易类型 */
  type?: 'SWAP' | 'MINT' | 'BURN' | string
  /** 时间戳 */
  timestamp?: number
  /** 账户地址 */
  account?: string
  /** 发送者地址（兼容字段） */
  sender?: string
  /** 来源地址（兼容字段） */
  origin?: string
  /** 从地址（兼容字段） */
  from?: string
  /** USD 价值 */
  usdValue?: Amount
  /** 金额 USD（兼容字段） */
  amountUSD?: string | number
  /** 输入金额 USD（兼容字段） */
  amountInUSD?: Amount
  /** 输出金额 USD（兼容字段） */
  amountOutUSD?: Amount
  /** Token0 数据 */
  token0?: {
    id?: string
    address?: string
    symbol?: string
    name?: string
    decimals?: number
  }
  /** Token1 数据 */
  token1?: {
    id?: string
    address?: string
    symbol?: string
    name?: string
    decimals?: number
  }
  /** 输入 Token 数据（兼容字段） */
  tokenIn?: {
    id?: string
    address?: string
    symbol?: string
    name?: string
    decimals?: number
  }
  /** 输出 Token 数据（兼容字段） */
  tokenOut?: {
    id?: string
    address?: string
    symbol?: string
    name?: string
    decimals?: number
  }
  /** Pool 数据（可选） */
  pool?: {
    id?: string
    token0?: {
      id?: string
      address?: string
    }
    token1?: {
      id?: string
      address?: string
    }
  }
  /** Token0 数量（用于 V3/V4，字符串格式） */
  token0Quantity?: string | number
  /** Token1 数量（用于 V3/V4，字符串格式） */
  token1Quantity?: string | number
  /** Token0 数量（用于 V3/V4，数值格式，兼容字段） */
  amount0?: string | number
  /** Token1 数量（用于 V3/V4，数值格式，兼容字段） */
  amount1?: string | number
  /** V2 Swap: Token0 输入数量 */
  amount0In?: string | number
  /** V2 Swap: Token0 输出数量 */
  amount0Out?: string | number
  /** V2 Swap: Token1 输入数量 */
  amount1In?: string | number
  /** V2 Swap: Token1 输出数量 */
  amount1Out?: string | number
  /** GraphQL 类型名称 */
  __typename?: 'PoolTransaction'
}

/**
 * 奖励活动数据
 *
 * 用于 RewardsCampaign GraphQL 类型，以及兼容旧本地 rewards 数据结构
 * 对应 V4 Pool 的奖励活动数据
 *
 * 基于 GraphQL schema: RewardsCampaign
 * - id: ID! (必需)
 * - boostedApr: Float! (必需)
 * - startTimestamp: Int (可选)
 * - endTimestamp: Int (可选)
 * - totalRewardAllocation: String (可选)
 * - distributedRewards: String (可选)
 *
 * ⚠️ 仅用于 V4 pools，V2/V3 pools 不使用此字段
 */
export interface RewardsCampaignData {
  /** 奖励活动的唯一标识符（必需） */
  id: string
  /** 增强的年化收益率（必需） */
  boostedApr: number
  /** 开始时间戳（可选） */
  startTimestamp?: number | null
  /** 结束时间戳（可选） */
  endTimestamp?: number | null
  /** 总奖励分配（可选） */
  totalRewardAllocation?: string | null
  /** 已分配奖励（可选） */
  distributedRewards?: string | null
  /** APR（兼容字段，用于本地数据） */
  apr?: string | number
  /** 金额（兼容字段，用于本地数据） */
  amount?: string | number
  /** 货币（兼容字段，用于本地数据） */
  currency?: string
  /** 最后更新时间（兼容字段，用于本地数据） */
  lastUpdated?: string
  /** Pool 地址（兼容字段，用于本地数据） */
  poolAddress?: string
  /** GraphQL 类型名称 */
  __typename?: 'RewardsCampaign'
}

/**
 * 历史价格数据点
 *
 * 用于 historicalPrice.json 文件
 * 格式: { "chainId": { "tokenAddress": [HistoricalPriceDataPoint[]] } }
 *
 * 实际数据格式：
 * - timestamp: Unix 时间戳（秒），例如 1737244800
 * - price: 价格数值
 * - currency: 可选，通常不包含在 JSON 中，由代码添加
 *
 * 对应前端 GraphQL 类型: TimestampedAmount
 * - id: ID! (由 resolver 生成)
 * - timestamp: Int! (秒)
 * - value: Float! (对应 price)
 * - currency: Currency (可选)
 */
export interface HistoricalPriceDataPointStructure {
  /** Unix 时间戳（秒），例如 1737244800 */
  timestamp: number
  /** 价格数值 */
  price: number
  /** 货币类型（可选，JSON 中通常不包含，由代码添加） */
  currency?: Currency
}

/**
 * 历史 TVL 数据点
 *
 * 用于 historicalTVL.json 文件
 * 格式: { "chainId": { "tokenAddress": [HistoricalTVLDataPoint[]] } }
 *
 * 实际数据格式：
 * - timestamp: Unix 时间戳（毫秒），例如 150105415680000
 *   注意：实际数据中 timestamp 是毫秒，但前端需要秒，代码中会转换
 * - value: TVL 数值
 * - currency: 字符串，例如 "USD"（不是 Currency 枚举）
 *
 * 对应前端 GraphQL 类型: TimestampedAmount
 * - id: ID! (由 resolver 生成)
 * - timestamp: Int! (秒，需要从毫秒转换)
 * - value: Float! (对应 value)
 * - currency: Currency (需要从字符串转换为枚举)
 */
export interface HistoricalTVLDataPointStructure {
  /**
   * Unix 时间戳
   *
   * 但前端 GraphQL Schema 要求秒（Int!），代码中会自动转换
   *
   * 转换逻辑：如果 timestamp > 1e12，则除以 1000 转换为秒
   */
  timestamp: number
  /** TVL 数值 */
  value: number
  /**
   * 货币类型
   *
   * 注意：historicalTVL.json 中实际存储的是字符串（例如 "USD"）
   * 但类型定义使用 Currency 枚举，代码中会验证并转换
   *
   * 如果 currency 不是有效的 Currency 枚举值，会使用默认值（USD）
   */
  currency?: Currency | string
}

/**
 * 历史交易量数据点
 *
 * 用于 historicalVolume.json 文件
 * 格式: { "chainId": { "tokenAddress": [HistoricalVolumeDataPoint[]] } }
 *
 * 实际数据格式：
 * - timestamp: Unix 时间戳（秒或毫秒），例如 1737244800 或 150105415680000
 *   注意：实际数据中 timestamp 可能是毫秒，但前端需要秒，代码中会转换
 * - value: 交易量数值
 * - currency: 字符串，例如 "USD"（不是 Currency 枚举）
 *
 * 对应前端 GraphQL 类型: TimestampedAmount
 * - id: ID! (由 resolver 生成)
 * - timestamp: Int! (秒，需要从毫秒转换)
 * - value: Float! (对应 value)
 * - currency: Currency (需要从字符串转换为枚举)
 */
export interface HistoricalVolumeDataPointStructure {
  /**
   * Unix 时间戳
   *
   * 但前端 GraphQL Schema 要求秒（Int!），代码中会自动转换
   *
   * 转换逻辑：如果 timestamp > 1e12，则除以 1000 转换为秒
   */
  timestamp: number
  /** 交易量数值 */
  value: number
  /**
   * 货币类型
   *
   * 注意：historicalVolume.json 中实际存储的是字符串（例如 "USD"）
   * 但类型定义使用 Currency 枚举，代码中会验证并转换
   *
   * 如果 currency 不是有效的 Currency 枚举值，会使用默认值（USD）
   */
  currency?: Currency | string
}

/** Per-pool price series for historicalPoolPrice.json (PDP price chart local-first). */
export interface HistoricalPoolPriceDataPointStructure {
  timestamp: number
  token0Price: number
  token1Price: number
}

/**
 * 历史协议统计数据点
 *
 * 用于 historicalProtocolStats.json 文件
 * 包含 V2、V3、V4 协议的 TVL 和交易量数据
 */
export interface HistoricalProtocolStatsDataPointStructure {
  /** 时间戳 */
  timestamp: number
  /** TVL 数据（按协议版本） */
  tvl: { v2: number; v3: number; v4: number }
  /** 交易量数据（按协议版本） */
  volume: { v2: number; v3: number; v4: number }
  /** 货币 */
  currency: string
}

/**
 * NFT 集合数据源结构
 *
 * 用于 localNfts.json 文件中的 collection 字段
 * 对应 GraphQL NFTCollection 类型
 */
export interface NFTCollectionDataSourceStructure {
  /** 集合的唯一标识符 */
  id?: string
  /** 集合名称 */
  name?: string
  /** 集合描述 */
  description?: string
  /** 集合图片 URL */
  imageUrl?: string
  /** 集合图片对象（字符串 URL 或 Image 对象） */
  image?: string | Image
  /** 横幅图片 URL */
  bannerImageUrl?: string
  /** 横幅图片对象（字符串 URL 或 Image 对象） */
  bannerImage?: string | Image
  /** 地板价 */
  floorPrice?: {
    /** 价格值 */
    value?: number
    /** 货币 */
    currency?: string
  }
  /** 地板价涨跌幅（按 duration 区分，如 DAY/WEEK） */
  floorPricePercentChange?: {
    /** 24小时涨跌幅（对应 DAY） */
    day?: number
    /** 7天涨跌幅（对应 WEEK） */
    week?: number
    /** 30天涨跌幅（对应 MONTH） */
    month?: number
    /** 或通用 value（用于任意 duration） */
    value?: number
  }
  /** 总供应量 */
  totalSupply?: number
  /** 所有者数量 */
  owners?: number
  /** 总交易量 */
  totalVolume?: {
    /** 交易量值 */
    value?: number
    /** 货币 */
    currency?: string
  }
  /** 链名称 */
  chain?: Chain
  /** 链 ID */
  chainId?: number
  /** 合约地址 */
  address?: string
  /** NFT 合约列表 */
  nftContracts?: Array<{
    /** 合约 ID */
    id?: string
    /** 链名称 */
    chain?: Chain
    /** 合约地址 */
    address?: string
  }>
  /** 集合特征列表 */
  traits?: Array<{
    /** 特征 ID */
    id?: string
    /** 特征名称 */
    name?: string
    /** 特征值 */
    value?: string
  }>
  /** 是否已验证 */
  isVerified?: boolean
  /** 是否垃圾集合 */
  isSpam?: boolean
  /** 市场列表 */
  marketplaces?: string[]
  /** GraphQL 类型名称 */
  __typename?: 'NFTCollection'
}

/**
 * NFT 资产数据源 - 对应本地 NFT 数据文件中的 NFT 对象
 * 用于 Portfolio.nftBalances 字段
 */
export interface NFTAssetDataSourceStructure {
  /** NFT 的唯一标识符 */
  id?: string
  /** Token ID */
  tokenId?: string
  /** NFT 名称 */
  name?: string
  /** NFT 描述 */
  description?: string
  /** 图片 URL */
  imageUrl?: string
  /** 图片对象（字符串 URL 或 Image 对象） */
  image?: string | Image
  /** 动画 URL */
  animationUrl?: string
  /** 所有者地址 */
  ownerAddress?: string
  /** 所有者地址（备用字段） */
  owner?: string
  /** 链名称 */
  chain?: Chain
  /** 链 ID */
  chainId?: number
  /** 所属集合 */
  collection?: NFTCollectionDataSourceStructure
  /** NFT 合约信息 */
  nftContract?: {
    id?: string
    chain?: Chain
    address?: string
  }
  /** 是否垃圾 NFT */
  isSpam?: boolean
  /** 已列出的市场列表 */
  listedMarketplaces?: string[]
  /** 市场名称（单个） */
  marketplace?: string
  /** 上架费用列表 */
  listingFees?: Array<{
    payoutAddress?: string
    basisPoints?: number | string
  }>
  /** 最后价格 */
  lastPrice?: {
    value?: number
    currency?: string
    timestamp?: number
  }
  /** 价格（备用字段） */
  price?: {
    value?: number
    currency?: string
    timestamp?: number
  }
  /** NFT 特征列表 */
  traits?: Array<{
    id?: string
    name?: string
    rarity?: number
    value?: string
  }>
  /** 稀有度列表 */
  rarities?: Array<{
    id?: string
    score?: number
    rank?: number
    provider?: string
    value?: number | string
  }>
  /** 稀有度分数（单个值） */
  rarity?: number
  /** 上架信息列表 */
  listings?: Array<{
    id?: string
    price?: {
      value?: number
      currency?: string
    }
    marketplace?: string
  }>
  /** 集合地址（备用字段） */
  collectionAddress?: string
  /** 缩略图 URL */
  thumbnailUrl?: string
  /** 缩略图对象 */
  thumbnail?: string | Image
  /** 交易哈希（用于活动记录） */
  transactionHash?: string
  /** 活动类型 */
  activityType?: string
  /** 来源地址 */
  fromAddress?: string
  /** 数量（用于 ERC1155） */
  quantity?: number
  /** 时间戳 */
  timestamp?: number
}

/**
 * 价格高低范围 - 对应 GraphQL PriceHighLow 类型
 * 用于 TokenMarket.priceHighLow 字段
 *
 * 基于 GraphQL Schema:
 * type PriceHighLow {
 *   id: ID
 *   high: Amount
 *   low: Amount
 *   value: Float
 * }
 */
export interface PriceHighLow {
  /** 唯一标识符 */
  id?: string | null
  /** 最高价 */
  high?: Amount | null
  /** 最低价 */
  low?: Amount | null
  /** 平均值（由 resolver 计算） */
  value?: number | null
  /** GraphQL 类型名称 */
  __typename?: 'PriceHighLow'
}

/**
 * 数据源文件类型映射
 */
export interface DataSourceFiles {
  /** Token 数据源文件路径 */
  localTokens: string
  /** Token 列表文件路径 */
  tokenlist: string
  /** Pool 数据源文件路径 */
  localPools: string
  /** Portfolio 数据源文件路径 */
  localPortfolios: string
  /** 历史价格文件路径 */
  historicalPrice: string
  /** 历史 TVL 文件路径 */
  historicalTVL: string
  /** 活动数据文件路径 */
  localActivities: string
  /** 交易数据文件路径 */
  localTransactions: string
  /** 费用数据文件路径 */
  localFeeData: string
  /** NFT 数据文件路径 */
  localNfts: string
  /** 奖励数据文件路径 */
  localRewards: string
}

/**
 * 数据源验证结果
 */
export interface DataSourceValidationResult {
  /** 是否有效 */
  valid: boolean
  /** 错误列表 */
  errors: string[]
  /** 警告列表 */
  warnings: string[]
}

/**
 * 数据源结构验证器
 *
 * 用于验证本地 JSON 文件是否符合接口定义
 */
export class DataSourceValidator {
  /**
   * 验证 Token 数据源
   */
  static validateToken(token: LocalTokenDataSource | { chain?: Chain; address?: string; symbol?: string; name?: string; market?: { price?: { value?: number; currency?: Currency }; totalValueLocked?: { value?: number; currency?: Currency } }; project?: { id?: string } }): DataSourceValidationResult {
    const tokenData = token as LocalTokenDataSource
    const errors: string[] = []
    const warnings: string[] = []

    // 必需字段检查
    if (!tokenData.chainId && !tokenData.chain) {
      errors.push('Token must have either chainId or chain')
    }

    if (!tokenData.address && tokenData.standard !== 'NATIVE') {
      errors.push('Non-native token must have address')
    }

    if (!tokenData.symbol) {
      warnings.push('Token should have symbol')
    }

    if (!tokenData.name) {
      warnings.push('Token should have name')
    }

    // 验证 market 字段结构
    if (tokenData.market) {
      if (tokenData.market.price && typeof tokenData.market.price !== 'object') {
        warnings.push('market.price should be an Amount object')
      }
      if (tokenData.market.totalValueLocked && typeof tokenData.market.totalValueLocked !== 'object') {
        warnings.push('market.totalValueLocked should be an Amount object')
      }
    }

    // 验证 project 字段结构
    if (tokenData.project) {
      if (!tokenData.project.id) {
        warnings.push('project.id is recommended')
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    }
  }

  /**
   * 验证 Pool 数据源
   */
  static validatePool(pool: LocalPoolDataSource): DataSourceValidationResult {
    const errors: string[] = []
    const warnings: string[] = []

    if (!pool.id) {
      errors.push('Pool must have id')
    }

    if (!pool.chain && !pool.chainId) {
      errors.push('Pool must have either chain or chainId')
    }

    if (!pool.protocolVersion) {
      errors.push('Pool must have protocolVersion')
    }

    if (!pool.token0 || !pool.token1) {
      errors.push('Pool must have both token0 and token1')
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    }
  }
}

// ============================================================================
// Resolver Wrapper Types
// ============================================================================

/**
 * Type aliases for pool/pair data structures used in GraphQL resolvers
 * These represent the wrapper objects returned by resolvers, combining:
 * - GraphQL generated types (V2Pair, V3Pool, V4Pool)
 * - Local data source types (LocalPoolDataSource)
 * - Chain information
 */

/**
 * Wrapper type for a single pool/pair data structure returned by resolvers
 * Used for caching and returning pool data from GraphQL queries
 *
 * Includes cleaned/local/GraphQL pool shapes. CleanedPoolData lacks LocalPoolDataSource.context —
 * keep both assignable so QueryResolver cache slots type-check without as-unknown.
 */
export type PoolDataWrapper = {
  pool?: V3Pool | V4Pool | LocalPoolDataSource | CleanedPoolDataSource
  pair?: V2Pair | LocalPoolDataSource | CleanedPoolDataSource
  chain: Chain
}

/**
 * Minimal cleaned-pool shape (matches graphql/utils/cleanup CleanedPoolData) for cache wrappers.
 * Defined here to avoid a type-only import cycle with cleanup.ts.
 * Do not add a string index signature — it breaks CleanedPoolData assignability.
 */
export type CleanedPoolDataSource = {
  id: string
  address: string
  chain: Chain
  chainId: number
  protocolVersion: 'V2' | 'V3' | 'V4'
  poolId?: string
  token0?: { id?: string } | null
  token1?: { id?: string } | null
}

/**
 * Array type for multiple pool/pair data structures
 * Used for queries that return multiple pools (e.g., topV3Pools, topV4Pools)
 *
 * 对应 GraphQL schema: topV4Pools(...): [V4Pool!]
 * 缓存存储格式: Array<{ pool: V4Pool, chain: Chain }>
 * 确保与 PoolDataWrapper 类型一致，包含 chain 字段
 */
export type PoolDataArray = Array<PoolDataWrapper>

/**
 * Extended wrapper type with additional metadata
 * Used when pool data includes poolId and local data references
 */
export type PoolDataWithId = PoolDataWrapper & {
  poolId?: string
  _localData?: LocalPoolDataSource
}

/**
 * Types for raw subgraph query results
 *
 * NOTE: These types have been moved to server/src/graphql/types.ts
 * as they are subgraph query result types.
 * Please import from '../graphql/types.js' instead.
 */

/**
 * ============================================================================
 * GraphQL Query Result Types
 * ============================================================================
 *
 * NOTE: Subgraph query result types (TokenDayData, GetTokenDayDataQuery, etc.)
 * have been moved to server/src/graphql/types.ts as they are subgraph query
 * result types (not frontend GraphQL API types).
 * Please import from '../graphql/types.js' instead.
 */

/**
 * ============================================================================
 * Unified Data Source Types
 * ============================================================================
 *
 * Types for unifiedDataSource.json file structure（与 `dataSourceInterfaces` / consolidate 脚本一致）
 */

/**
 * Activity 数据源结构（用于 localActivities.json）
 * 基于实际文件格式定义
 */
export interface ActivityDataSource {
  /** 活动 ID */
  id?: string
  /** 用户 ID */
  userId?: string
  /** 活动类型（如 SWAP, MINT, BURN） */
  type?: string
  /** 链名称 */
  chain?: Chain | string
  /** 链 ID */
  chainId?: number
  /** 时间戳 */
  timestamp?: number
  /** 交易信息 */
  transaction?: {
    id?: string
    hash?: string
    status?: string
  }
  /** 相关的 Token 列表 */
  tokens?: Array<{
    __typename?: string
    id?: string
    address?: string
    chain?: Chain | string
    symbol?: string
  }>
  /** 金额列表 */
  amounts?: Array<{
    value?: number | string
    currency?: string
  }>
  /** 其他扩展属性 */
  [key: string]: unknown
}

/**
 * 统一数据源元数据结构
 * 与 unifiedDataSource.json / consolidateDataSource 产出一致
 */
export interface UnifiedDataSourceMetadata {
  /** 版本信息 */
  version: VersionInfo
  /** ISO 8601 时间戳，文件生成时间 */
  generatedAt: string
  /** 描述信息 */
  description: string
}

/**
 * 统一数据源结构
 * 与 unifiedDataSource.json 文件结构一致
 */
export interface UnifiedDataSourceStructure {
  /** 元数据 */
  metadata: UnifiedDataSourceMetadata
  /** Token 数据源数组 */
  tokens: LocalTokenDataSource[]
  /** Pool 数据源数组 */
  pools: LocalPoolDataSource[]
  /** Portfolio 数据源数组 */
  portfolios: LocalPortfolioDataSource[]
  /** NFT 数据源数组（可选） */
  nfts?: NFTAssetDataSourceStructure[]
  /** 交易数据源数组（可选） */
  transactions?: LocalTransactionDataSource[]
  /** 费用数据数组（可选） */
  feeData?: LocalFeeDataSource[]
  /** 奖励数据（可选）- 嵌套对象：ownerAddress -> tokenAddress -> RewardsCampaignData */
  rewards?: Record<string, Record<string, RewardsCampaignData>>
  /** 活动数据源数组（可选） */
  activities?: ActivityDataSource[]
  /** Token 列表数据源（可选）- 符合 tokenlist.schema.json */
  tokenlist?: TokenListDataSource
  /** 稳定币数据源（可选）- 包含稳定币配置和完整 Token 数据 */
  stablecoins?: StablecoinsDataSource
  /** 历史数据（可选） */
  historical?: {
    /** 历史 TVL 数据 - chainId -> tokenAddress -> HistoricalTVLDataPoint[] */
    tvl?: Record<string, Record<string, Array<HistoricalTVLDataPointStructure>>>
    /** 历史价格数据 - chainId -> tokenAddress -> HistoricalPriceDataPoint[] */
    price?: Record<string, Record<string, Array<HistoricalPriceDataPointStructure>>>
    /** 历史交易量数据 - chainId -> tokenAddress -> HistoricalVolumeDataPoint[] */
    volume?: Record<string, Record<string, Array<HistoricalVolumeDataPointStructure>>>
    /** 历史协议统计数据 - chain -> HistoricalProtocolStatsDataPoint[] */
    protocolStats?: Record<string, Array<HistoricalProtocolStatsDataPointStructure>>
  }
  /**
   * V2/V3 poolId → address 映射（可选）
   * 当数据源中 V2/V3 池仅有 64 字符 poolId 时，通过此映射解析为 42 字符 address。
   * 结构：chainId (string) -> { [poolId64: string]: address42: string }
   */
  poolIdToAddress?: Record<string, Record<string, string>>
  /** V2 Ethereum 子图数据（可选）- uniswapFactories, tokens, bundles, pairs */
  v2EthereumSubgraphData?: Record<string, unknown>
  /** Volume Mainnet 子图数据（可选）- pools, dailyPoolSnapshots */
  volumeMainnetSubgraphData?: Record<string, unknown>
  /** crvUSD Mainnet 子图数据（可选）- markets, snapshots */
  crvusdMainnetSubgraphData?: Record<string, unknown>
}

/**
 * Types for raw subgraph query results
 *
 * These represent the raw data structures returned from GraphQL subgraph queries
 * before transformation to PoolTransaction types.
 *
 * These types are used for both V2 (pair-based) and V3/V4 (pool-based) transactions.
 */

/**
 * Subgraph token structure (used in pair/pool)
 */
export interface SubgraphToken {
  id: string
  symbol?: string | null
  name?: string | null
  decimals?: number | string | null
}

/**
 * Subgraph pair structure (V2)
 */
export interface SubgraphPair {
  id: string
  token0?: SubgraphToken | null
  token1?: SubgraphToken | null
}

/**
 * Subgraph pool structure (V3/V4)
 */
export interface SubgraphPool {
  id: string
  token0?: SubgraphToken | null
  token1?: SubgraphToken | null
}

/**
 * Subgraph transaction reference
 */
export interface SubgraphTransaction {
  id: string
  timestamp?: number | string | null
}

/**
 * Subgraph Swap Result
 *
 * Used for both V2 (pair-based) and V3/V4 (pool-based) swaps.
 * V2 swaps use `pair` and have `amount0In/amount0Out/amount1In/amount1Out`.
 * V3/V4 swaps use `pool` and have `amount0/amount1`.
 */
export interface SubgraphSwapResult {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  /** V2 pair (for V2 swaps) */
  pair?: SubgraphPair | null
  /** V3/V4 pool (for V3/V4 swaps) */
  pool?: SubgraphPool | null
  /** V2 swap fields */
  amount0In?: number | string | null
  amount1In?: number | string | null
  amount0Out?: number | string | null
  amount1Out?: number | string | null
  /** V3/V4 swap fields */
  amount0?: number | string | null
  amount1?: number | string | null
  /** Common fields */
  amountUSD?: number | string | null
  sender?: string | null
  from?: string | null
  origin?: string | null
}

/**
 * Subgraph Mint Result
 *
 * Used for both V2 (pair-based) and V3/V4 (pool-based) mints (ADD liquidity).
 * V2 mints use `pair` and `to`.
 * V3/V4 mints use `pool` and `owner`.
 */
export interface SubgraphMintResult {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  /** V2 pair (for V2 mints) */
  pair?: SubgraphPair | null
  /** V3/V4 pool (for V3/V4 mints) */
  pool?: SubgraphPool | null
  /** Common fields */
  amount0?: number | string | null
  amount1?: number | string | null
  amountUSD?: number | string | null
  sender?: string | null
  to?: string | null
  owner?: string | null
  origin?: string | null
}

/**
 * Subgraph Burn Result
 *
 * Used for both V2 (pair-based) and V3/V4 (pool-based) burns (REMOVE liquidity).
 * V2 burns use `pair` and `to`.
 * V3/V4 burns use `pool` and `owner`.
 */
export interface SubgraphBurnResult {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  /** V2 pair (for V2 burns) */
  pair?: SubgraphPair | null
  /** V3/V4 pool (for V3/V4 burns) */
  pool?: SubgraphPool | null
  /** Common fields */
  amount0?: number | string | null
  amount1?: number | string | null
  amountUSD?: number | string | null
  sender?: string | null
  to?: string | null
  owner?: string | null
  origin?: string | null
}

/**
 * ========== 稳定币相关接口定义 ==========
 * Stablecoin-related interface definitions
 *
 * 基于前端定义：
 * - packages/uniswap/src/features/chains/chainInfo.ts: UniverseChainInfo.stablecoins
 * - packages/uniswap/src/features/chains/types.ts: UniverseChainInfo.stablecoins: Token[]
 * - packages/uniswap/src/features/chains/types.ts: UniverseChainInfo.spotPriceStablecoinAmount: CurrencyAmount<Token>
 *
 * 前端使用 SDK 的 Token 类型（来自 @laotl5342/sdk-core），包含：
 * - chainId: UniverseChainId
 * - address: string
 * - decimals: number
 * - symbol: string
 * - name: string
 *
 * 后端对应使用 LocalTokenDataSource 来表示稳定币，确保与前端一致。
 */

/**
 * 稳定币信息接口（简化版，用于配置）
 * Stablecoin info interface (simplified, for configuration)
 *
 * 用于 stablecoins-to-update.json 配置文件
 * Used for stablecoins-to-update.json configuration file
 *
 * 对应前端 UniverseChainInfo.stablecoins 中的 Token 类型
 * Corresponds to Token type in frontend UniverseChainInfo.stablecoins
 */
export interface StablecoinInfo {
  /** 链名称（对应前端的 UniverseChainId） */
  chain: Chain
  /** Token 地址（对应前端的 Token.address） */
  address: string
  /** Token 符号（对应前端的 Token.symbol） */
  symbol: string
  /** Token 名称（对应前端的 Token.name） */
  name: string
  /** 小数位数（对应前端的 Token.decimals） */
  decimals: number
  /** Logo URL（可选，用于生成 logoURI） */
  logoUrl?: string
}

/**
 * 稳定币配置接口
 * Stablecoin configuration interface
 *
 * 用于定义每个链上的稳定币列表和现货价格稳定币金额
 * Used to define the list of stablecoins on each chain and the spot price stablecoin amount
 *
 * 对应前端 UniverseChainInfo 中的：
 * - stablecoins: Token[]
 * - spotPriceStablecoinAmount: CurrencyAmount<Token>
 *
 * 前端示例：
 * ```typescript
 * stablecoins: [USDC, DAI, USDT]
 * spotPriceStablecoinAmount: CurrencyAmount.fromRawAmount(USDC, 100_000e6)
 * ```
 */
export interface StablecoinConfig {
  /** 链 ID（对应前端的 UniverseChainId） */
  chainId: number
  /** 链名称（对应前端的 Chain enum） */
  chain: Chain
  /** 稳定币列表（使用 LocalTokenDataSource 格式，与前端 Token 类型对应） */
  stablecoins: LocalTokenDataSource[]
  /** 现货价格稳定币金额配置（对应前端的 spotPriceStablecoinAmount） */
  spotPriceStablecoinAmount: {
    /** 金额值（原始值，需要考虑 decimals，对应前端的 CurrencyAmount.quotient） */
    amount: string | number
    /** 小数位数（对应前端的 Token.decimals） */
    decimals: number
    /** 稳定币地址（对应前端的 Token.address） */
    address: string
    /** 稳定币符号（对应前端的 Token.symbol） */
    symbol: string
  }
}

/**
 * 稳定币数据源结构
 * Stablecoin data source structure
 *
 * 用于 stablecoins.json 文件，包含所有链的稳定币配置
 * Used for stablecoins.json file, containing stablecoin configurations for all chains
 *
 * 这个结构可以用于：
 * 1. 存储完整的稳定币数据源（包含所有稳定币的完整 Token 数据）
 * 2. 按链组织稳定币配置（包含稳定币列表和现货价格配置）
 */
// =============================================================================
// Meta/OG 数据结构已迁移至 server/src/routes/functions/types.ts
// =============================================================================

export interface StablecoinsDataSource {
  /** 元数据 */
  metadata?: {
    /** 版本信息 */
    version?: string
    /** 更新时间（ISO 8601 格式） */
    updatedAt?: string
    /** 描述 */
    description?: string
  }
  /** 按链 ID 组织的稳定币配置（可选，用于按链查询） */
  stablecoinsByChain?: Record<number, StablecoinConfig>
  /** 所有稳定币的完整 Token 数据（用于快速查找和系统读取） */
  tokens: LocalTokenDataSource[]
}

