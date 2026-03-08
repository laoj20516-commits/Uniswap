/**
 * 根据 dataSourceInterfaces.generated.ts 的接口结构验证 unifiedDataSource 数据
 *
 * 确保 tokens、pools、portfolios 符合 TokenDataSourceGenerated、
 * PoolDataSourceGenerated、PortfolioDataSourceGenerated 的最小结构要求，
 * 以保证产出的 unifiedDataSource.json 与前端 GraphQL 查询兼容。
 */

import type {
  UnifiedDataSourceStructure,
  LocalTokenDataSource,
  LocalPoolDataSource,
  LocalPortfolioDataSource,
} from '../types/dataSource.types.js'

export interface ValidationResult {
  valid: boolean
  errors: string[]
}

/** TokenDataSourceGenerated 最小必需：id (string), chain (string) */
function isValidTokenShape(token: LocalTokenDataSource): boolean {
  return (
    typeof token.id === 'string' &&
    token.id.length > 0 &&
    typeof token.chain === 'string' &&
    token.chain.length > 0
  )
}

/** PoolDataSourceGenerated 最小必需：有 id 或 address 或 poolId，且 chain 存在 */
function isValidPoolShape(pool: LocalPoolDataSource): boolean {
  const hasId = typeof pool.id === 'string' && pool.id.length > 0
  const hasAddress = typeof pool.address === 'string' && pool.address.length > 0
  const hasPoolId = typeof pool.poolId === 'string' && pool.poolId.length > 0
  const hasChain = typeof pool.chain === 'string' && pool.chain.length > 0
  return (hasId || hasAddress || hasPoolId) && hasChain
}

/** PortfolioDataSourceGenerated 最小必需：id (string) */
function isValidPortfolioShape(portfolio: LocalPortfolioDataSource): boolean {
  return typeof portfolio.id === 'string' && portfolio.id.length > 0
}

/**
 * 验证 unifiedDataSource 是否符合 dataSourceInterfaces.generated.ts 定义的结构
 */
export function validateAgainstGeneratedInterfaces(
  data: UnifiedDataSourceStructure
): ValidationResult {
  const errors: string[] = []

  if (data.tokens && Array.isArray(data.tokens)) {
    for (let i = 0; i < data.tokens.length; i++) {
      const t: LocalTokenDataSource = data.tokens[i]
      if (!isValidTokenShape(t)) {
        errors.push(
          `tokens[${i}]: 不符合 TokenDataSourceGenerated 要求 (需要 id, chain)，当前: id=${typeof t?.id} chain=${typeof t?.chain}`
        )
      }
    }
  }

  if (data.pools && Array.isArray(data.pools)) {
    for (let i = 0; i < data.pools.length; i++) {
      const p: LocalPoolDataSource = data.pools[i]
      if (!isValidPoolShape(p)) {
        errors.push(
          `pools[${i}]: 不符合 PoolDataSourceGenerated 要求 (需要 id|address|poolId 且 chain)，当前: id=${typeof p?.id} address=${typeof p?.address} poolId=${typeof p?.poolId} chain=${typeof p?.chain}`
        )
      }
    }
  }

  if (data.portfolios && Array.isArray(data.portfolios)) {
    for (let i = 0; i < data.portfolios.length; i++) {
      const pf: LocalPortfolioDataSource = data.portfolios[i]
      if (!isValidPortfolioShape(pf)) {
        errors.push(`portfolios[${i}]: 不符合 PortfolioDataSourceGenerated 要求 (需要 id)`)
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  }
}
