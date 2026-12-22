import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm'
import { getCurrentUnixTimestamp } from '../services/time-helpers/index.js'

/**
 * Permit2 签名元数据类型（使用 unknown 保持类型安全）
 */
export type Permit2Metadata = Record<string, unknown>

@Entity({ name: 'permit2_signatures' })
@Unique(['address', 'chainId', 'token', 'spender', 'nonce']) // dual-path: UR vs SyncNode Proxy
@Index(['address', 'chainId'])
@Index(['token', 'chainId'])
@Index(['spender', 'chainId'], { where: 'spender IS NOT NULL' })
@Index(['status', 'chainId'])
@Index(['expiration'])
// ✅ 性能优化索引
@Index(['createdAt'])
@Index(['txHash'], { where: 'txHash IS NOT NULL' })
@Index(['address', 'status', 'chainId'])
@Index(['expiration', 'status'])
export class PermitSigEntity {
  @PrimaryGeneratedColumn()
  id!: number

  @Column({ type: 'varchar', length: 42, comment: '用户地址(EIP-55)' })
  @Index()
  address!: string

  @Column({ type: 'int', comment: '区块链网络ID', name: 'chainId' })
  chainId!: number

  @Column({
    type: 'varchar',
    length: 20,
    default: 'evm',
    comment: '网络类型',
  })
  network!: 'evm' | 'tron' | 'solana' | 'aptos'

  @Column({ type: 'varchar', length: 42, comment: '代币合约地址' })
  token!: string

  @Column({ type: 'varchar', length: 42, nullable: true, comment: '授权给谁' })
  spender!: string | null

  @Column({ type: 'numeric', precision: 78, scale: 0, nullable: true, comment: '授权金额(wei)' })
  amount!: string | null

  @Column({ type: 'numeric', precision: 78, scale: 0, nullable: true, comment: '签名nonce' })
  nonce!: string | null

  @Column({ type: 'bigint', nullable: true, comment: '过期时间' })
  expiration!: number | null

  @Column({ type: 'bigint', nullable: true, comment: '签名截止时间', name: 'sigdeadline' })
  sigDeadline!: number | null

  @Column({ type: 'text', comment: '完整的EIP-712签名' })
  signature!: string

  @Column({
    type: 'varchar',
    length: 20,
    default: 'pending',
    comment: '签名状态',
  })
  status!: 'pending' | 'success' | 'failed' | 'signed' | 'submitted' | 'confirmed' | 'expired' | 'revoked'

  @Column({ type: 'varchar', length: 66, nullable: true, comment: '提交的交易哈希', name: 'txhash' })
  txHash!: string | null

  @Column({ type: 'varchar', length: 66, nullable: true, comment: '确认的区块哈希', name: 'blockhash' })
  blockHash!: string | null

  @Column({ type: 'bigint', nullable: true, comment: '确认的区块号', name: 'blocknumber' })
  blockNumber!: number | null

  @Column({ type: 'int', nullable: true, comment: '交易nonce', name: 'txnonce' })
  txNonce!: number | null

  @Column({ type: 'numeric', precision: 78, scale: 0, nullable: true, comment: 'gas使用量', name: 'gasused' })
  gasUsed!: string | null

  @Column({ type: 'numeric', precision: 78, scale: 0, nullable: true, comment: 'gas价格(wei)', name: 'gasprice' })
  gasPrice!: string | null

  @Column({ type: 'text', nullable: true, comment: '错误信息' })
  error!: string | null

  /** simple-json：Postgres 存 json、SQLite 存文本；勿用 jsonb 以便本地 SQLite 回退 */
  @Column({ type: 'simple-json', nullable: true, comment: '额外的元数据' })
  metadata?: Permit2Metadata

  @Column({ type: 'text', nullable: true, comment: '原始EIP-712消息', name: 'rawmessage' })
  rawMessage!: string | null

  @Column({ type: 'text', nullable: true, comment: 'EIP-712 domain' })
  domain!: string | null

  @Column({ type: 'text', nullable: true, comment: 'EIP-712 types' })
  types!: string | null

  @Column({ type: 'varchar', length: 50, nullable: true, comment: 'EIP-712 primaryType', name: 'primarytype' })
  primaryType!: string | null

  // 时间戳字段
  @CreateDateColumn({ comment: '创建时间', name: 'createdat' })
  createdAt!: Date

  @UpdateDateColumn({ comment: '更新时间', name: 'updatedat' })
  updatedAt!: Date

  /** datetime：与 Postgres / SQLite（dev 回退）兼容；勿单独用 timestamp（SQLite 驱动不认） */
  @Column({ type: 'datetime', nullable: true, comment: '提交时间', name: 'submittedat' })
  submittedAt!: Date | null

  @Column({ type: 'datetime', nullable: true, comment: '确认时间', name: 'confirmedat' })
  confirmedAt!: Date | null

  @Column({ type: 'datetime', nullable: true, comment: '过期时间', name: 'expiredat' })
  expiredAt!: Date | null

  // 计算属性：是否过期
  get isExpired(): boolean {
    return this.expiration ? getCurrentUnixTimestamp() > this.expiration : false
  }

  // 计算属性：是否有效
  get isValid(): boolean {
    return this.status === 'signed' || this.status === 'submitted' || this.status === 'confirmed'
  }

  // 计算属性：剩余有效时间（秒）
  get remainingTime(): number {
    if (!this.expiration) {
      return 0
    }
    const remaining = this.expiration - getCurrentUnixTimestamp()
    return Math.max(0, remaining)
  }
}
