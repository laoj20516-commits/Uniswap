/**
 * 以 chainId 为真源，将 JSON 中 GraphQL `chain` 枚举与 `getChainFromChainId` 对齐。
 * 用于 unifiedDataSource.json 及 consolidate 输出的内存对象，避免 chain / chainId 不一致导致
 * localDataService 按 chain 归一化 chainId 时把测试网记成主网。
 *
 * 「未知 chainId 节点」统计与前端 Universe 一致：`chainId` 不在 `universeChains.ALL_CHAIN_IDS`
 *（同 packages/uniswap types.ts → ALL_CHAIN_IDS / isUniverseChainId）。
 */

import { getChainFromChainId } from '../constants/chainAddresses.js'
import { isUniverseChainId } from '../constants/universeChains.js'

export type AlignChainFieldsStats = {
  /** 被覆盖的 `chain` 字符串次数（含根 token、project.tokens、market.token、pools 等） */
  chainFieldFixes: number
  /**
   * 本节点有解析得到的数字 `chainId` 与字符串 `chain`，且 `chainId` 不在前端 Universe（ALL_CHAIN_IDS）内。
   * 与「chainAddresses 映射不到」无关；非 Universe 链仍可能通过 getChainFromChainId 被纠正 `chain`。
   */
  unknownChainIdNodes: number
}

function parseChainId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    if (Number.isFinite(n)) {
      return n
    }
  }
  return null
}

/**
 * 深度遍历 `root`，就地修正 `chain`。
 * - 若节点有合法数字 `chainId`：用其推导期望 `chain`，并作为子树的继承 chainId。
 * - 若节点仅有 `chain` 而无 `chainId`：用继承的 chainId 推导期望 `chain`（如 project.tokens、market.token）。
 */
export function alignChainFieldsFromChainIdInPlace(
  root: unknown,
  dryRun: boolean,
): AlignChainFieldsStats {
  const stats: AlignChainFieldsStats = {
    chainFieldFixes: 0,
    unknownChainIdNodes: 0,
  }

  function visit(value: unknown, inheritedChainId: number | null): void {
    if (value === null || value === undefined) {
      return
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        visit(item, inheritedChainId)
      }
      return
    }
    if (typeof value !== 'object') {
      return
    }

    const obj = value as Record<string, unknown>
    let nextInherited = inheritedChainId

    const parsed = parseChainId(obj.chainId)
    if (parsed !== null) {
      nextInherited = parsed
      const expected = getChainFromChainId(parsed)
      if (typeof obj.chain === 'string' && !isUniverseChainId(parsed)) {
        stats.unknownChainIdNodes++
      }
      if (expected !== null && typeof obj.chain === 'string') {
        if (obj.chain !== expected) {
          stats.chainFieldFixes++
          if (!dryRun) {
            obj.chain = expected
          }
        }
      }
    } else if (typeof obj.chain === 'string' && inheritedChainId !== null) {
      const expected = getChainFromChainId(inheritedChainId)
      if (expected !== null && obj.chain !== expected) {
        stats.chainFieldFixes++
        if (!dryRun) {
          obj.chain = expected
        }
      }
    }

    for (const key of Object.keys(obj)) {
      visit(obj[key], nextInherited)
    }
  }

  visit(root, null)
  return stats
}
