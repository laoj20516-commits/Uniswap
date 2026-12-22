/**
 * SQLite 回退库的 uint256 列：真实 better-sqlite3 临时文件，覆盖新库写读与旧库（numeric 布局）迁移修复。
 */
import { describe, it, expect, beforeEach, afterEach } from '@jest/globals'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import 'reflect-metadata'
import { DataSource } from 'typeorm'
import { PermitSigEntity } from '../entities/PermitSig.js'
import { TransactionEntity } from '../entities/Transaction.js'
import {
  isUint256NumericColumn,
  repairLossyPermitSigAmounts,
  applyTextStorageToUint256Columns,
} from './sqliteUint256Columns.js'

const MAX_UINT160 = '1461501637330902918203684832716283019655932542975'

function rawPermit(amount: string): string {
  return JSON.stringify({
    details: { token: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238', amount, expiration: '1794149938', nonce: '0' },
    spender: '0x2f2a702c6cfffb20262ce82f6cbb6deee95cfa38',
    sigDeadline: '1791559738',
  })
}

type PermitSigInsert = Partial<Omit<PermitSigEntity, 'metadata'>>

function permitRow(overrides: PermitSigInsert): PermitSigInsert {
  return {
    address: '0xeadac9747f55e73d195daa2b76204b2967e7fe34',
    chainId: 11155111,
    token: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',
    spender: '0x2f2a702c6cfffb20262ce82f6cbb6deee95cfa38',
    nonce: '0',
    signature: '0xsig',
    status: 'signed',
    ...overrides,
  }
}

function sqliteDataSource(database: string): DataSource {
  return new DataSource({
    type: 'better-sqlite3',
    database,
    synchronize: false,
    entities: [PermitSigEntity, TransactionEntity],
  })
}

async function openPatched(database: string): Promise<DataSource> {
  const ds = sqliteDataSource(database)
  await ds.initialize()
  applyTextStorageToUint256Columns(ds)
  await ds.synchronize()
  return ds
}

describe('sqliteUint256Columns', () => {
  let dir: string
  let database: string
  const open: DataSource[] = []

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sqlite-uint256-'))
    database = path.join(dir, 'test.sqlite')
  })

  afterEach(async () => {
    for (const ds of open.splice(0)) {
      if (ds.isInitialized) {
        await ds.destroy()
      }
    }
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('should only match numeric(78,0) columns', () => {
    expect(isUint256NumericColumn({ type: 'numeric', precision: 78, scale: 0 })).toBe(true)
    expect(isUint256NumericColumn({ type: 'numeric', precision: 78, scale: undefined })).toBe(true)
    expect(isUint256NumericColumn({ type: 'numeric', precision: 10, scale: 2 })).toBe(false)
    expect(isUint256NumericColumn({ type: 'bigint', precision: undefined, scale: undefined })).toBe(false)
  })

  it('should round-trip max uint160 amount exactly on a fresh SQLite database', async () => {
    const ds = await openPatched(database)
    open.push(ds)
    const repo = ds.getRepository(PermitSigEntity)

    await repo.insert(permitRow({ amount: MAX_UINT160, rawMessage: rawPermit(MAX_UINT160) }))
    const row = await repo.findOneByOrFail({ nonce: '0' })

    expect(row.amount).toBe(MAX_UINT160)
    expect(row.nonce).toBe('0')
  })

  it('should migrate an existing numeric table and repair lossy amounts from rawMessage', async () => {
    const legacy = sqliteDataSource(database)
    await legacy.initialize()
    await legacy.synchronize()
    await legacy.getRepository(PermitSigEntity).insert([
      permitRow({ amount: MAX_UINT160, rawMessage: rawPermit(MAX_UINT160) }),
      permitRow({ nonce: '1', amount: MAX_UINT160, rawMessage: '{not json' }),
      permitRow({ nonce: '2', amount: '20000000', rawMessage: rawPermit('20000000') }),
    ])
    const lossy = await legacy.getRepository(PermitSigEntity).findOneByOrFail({ nonce: '0' })
    expect(String(lossy.amount)).not.toBe(MAX_UINT160)
    await legacy.destroy()

    const ds = await openPatched(database)
    open.push(ds)
    const repaired = await repairLossyPermitSigAmounts(ds)
    const repo = ds.getRepository(PermitSigEntity)

    expect(repaired).toBe(1)
    expect((await repo.findOneByOrFail({ nonce: '0' })).amount).toBe(MAX_UINT160)
    expect((await repo.findOneByOrFail({ nonce: '1' })).amount).not.toBe(MAX_UINT160)
    expect((await repo.findOneByOrFail({ nonce: '2' })).amount).toBe('20000000')
    expect(await repairLossyPermitSigAmounts(ds)).toBe(0)
  })
})
