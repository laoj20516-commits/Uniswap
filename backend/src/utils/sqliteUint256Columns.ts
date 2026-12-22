import type { DataSource } from 'typeorm'
import { PermitSigEntity } from '../entities/PermitSig.js'
import { getLogger } from './logger.js'

type ColumnMetadataLike = DataSource['entityMetadatas'][number]['columns'][number]

/**
 * 实体里 uint256 类数值（amount / nonce / gas 价格）统一声明为 `numeric(78,0)`，Postgres 下精确存储。
 * SQLite 的 NUMERIC 亲和性会把超出 int64 的整数串转成 REAL（如无限额度 2^160-1 → 1.46e48），
 * 读回后既无法 `BigNumber.from`，也会拼出错误的 permit，所以 SQLite 回退库里这些列必须以 TEXT 存储。
 */
export function isUint256NumericColumn(column: Pick<ColumnMetadataLike, 'type' | 'precision' | 'scale'>): boolean {
  return column.type === 'numeric' && column.precision === 78 && (column.scale ?? 0) === 0
}

/** 在 `synchronize()` 之前调用：把 uint256 列改为 TEXT，已有表会被 TypeORM 重建并拷贝数据。返回改动列数。 */
export function applyTextStorageToUint256Columns(ds: DataSource): number {
  let changed = 0
  for (const entity of ds.entityMetadatas) {
    for (const column of entity.columns) {
      if (isUint256NumericColumn(column)) {
        column.type = 'text'
        column.precision = undefined
        column.scale = undefined
        changed += 1
      }
    }
  }
  return changed
}

const UINT_STRING = /^\d+$/

function amountFromRawMessage(rawMessage: string): string | null {
  const parsed: unknown = JSON.parse(rawMessage)
  if (typeof parsed !== 'object' || parsed === null || !('details' in parsed)) {
    return null
  }
  const { details } = parsed
  if (typeof details !== 'object' || details === null || !('amount' in details)) {
    return null
  }
  const amount = String(details.amount)
  return UINT_STRING.test(amount) ? amount : null
}

/**
 * 列改为 TEXT 之前写入的大额 `amount` 已是 REAL（重建表后变成 `1.46150163733090e+48` 这类文本），
 * 精确值仍在 `rawMessage.details.amount` 里，据此回填。返回修复行数。
 */
export async function repairLossyPermitSigAmounts(ds: DataSource): Promise<number> {
  const repo = ds.getRepository(PermitSigEntity)
  const rows = await repo
    .createQueryBuilder('sig')
    .select(['sig.id', 'sig.amount', 'sig.rawMessage'])
    .where('sig.amount IS NOT NULL')
    .andWhere('sig.rawMessage IS NOT NULL')
    .getMany()

  let repaired = 0
  for (const row of rows) {
    if (row.amount === null || UINT_STRING.test(String(row.amount)) || row.rawMessage === null) {
      continue
    }
    let exact: string | null
    try {
      exact = amountFromRawMessage(row.rawMessage)
    } catch (error) {
      getLogger().warn('permit2_signatures rawMessage parse failed; amount left as is', {
        id: row.id,
        error: error instanceof Error ? error.message : String(error),
      })
      continue
    }
    if (exact === null) {
      continue
    }
    await repo.update({ id: row.id }, { amount: exact })
    repaired += 1
  }
  return repaired
}
