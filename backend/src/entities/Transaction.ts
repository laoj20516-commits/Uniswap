import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm'

/**
 * 交易元数据类型（使用 unknown 保持类型安全）
 */
export type TransactionMetadata = Record<string, unknown>

@Entity('transactions')
@Index(['hash', 'chainId'], { unique: true })
@Index(['from', 'chainId'])
@Index(['to', 'chainId'])
@Index(['status', 'chainId'])
@Index(['type', 'chainId'])
@Index(['permit2SigId'])
// ✅ 性能优化索引
@Index(['createdAt'])
@Index(['blockNumber', 'chainId'])
@Index(['from', 'status', 'chainId'])
@Index(['to', 'status', 'chainId'])
@Index(['type', 'status', 'chainId'])
// 🚀 V4Transactions 查询性能优化索引（支持按 metadata 中的 tokenIn/tokenOut 查询）
@Index(['chainId', 'type'], { where: "type = 'swap'" }) // 针对 Swap 交易的优化索引
@Index(['chainId', 'createdAt']) // 时间范围查询优化
export class TransactionEntity {
  @PrimaryGeneratedColumn()
  id!: number

  @Column({ type: 'varchar', length: 66, comment: '交易哈希' })
  hash!: string

  @Column({ type: 'varchar', length: 42, comment: '发送方地址' })
  from!: string

  @Column({ type: 'varchar', length: 42, nullable: true, comment: '接收方地址' })
  to!: string

  @Column({ type: 'int', comment: '链ID', name: 'chainId' })
  chainId!: number

  @Column({
    type: 'varchar',
    length: 50,
    comment: '交易类型',
    default: 'unknown',
  })
  type!: 'permit2' | 'swap' | 'transfer' | 'approval' | 'unknown'

  @Column({
    type: 'varchar',
    length: 20,
    comment: '交易状态',
    default: 'pending',
  })
  status!: 'pending' | 'confirmed' | 'failed' | 'cancelled' | 'replaced'

  @Column({ type: 'text', nullable: true, comment: '交易数据' })
  data!: string

  @Column({ type: 'numeric', precision: 78, scale: 0, nullable: true, comment: '交易金额(wei)' })
  value!: string

  @Column({ type: 'int', nullable: true, comment: '交易nonce' })
  nonce!: number

  @Column({ type: 'bigint', nullable: true, comment: '区块号', name: 'blocknumber' })
  blockNumber!: number

  @Column({ type: 'varchar', length: 66, nullable: true, comment: '区块哈希', name: 'blockhash' })
  blockHash!: string

  @Column({ type: 'int', nullable: true, comment: 'gas限制', name: 'gaslimit' })
  gasLimit!: number

  @Column({ type: 'int', nullable: true, comment: 'gas使用量', name: 'gasused' })
  gasUsed!: number

  @Column({ type: 'numeric', precision: 78, scale: 0, nullable: true, comment: 'gas价格(wei)', name: 'gasprice' })
  gasPrice!: string

  @Column({
    type: 'numeric',
    precision: 78,
    scale: 0,
    nullable: true,
    comment: '有效gas价格(wei)',
    name: 'effectivegasprice',
  })
  effectiveGasPrice!: string

  @Column({ type: 'numeric', precision: 78, scale: 0, nullable: true, comment: '最大费(wei)', name: 'maxfeepergas' })
  maxFeePerGas!: string

  @Column({
    type: 'numeric',
    precision: 78,
    scale: 0,
    nullable: true,
    comment: '最大优先费(wei)',
    name: 'maxpriorityfeepergas',
  })
  maxPriorityFeePerGas!: string

  @Column({ type: 'text', nullable: true, comment: '交易收据' })
  receipt!: string

  @Column({ type: 'text', nullable: true, comment: '错误信息' })
  error!: string

  /** simple-json：与 PermitSig 一致，兼容 Postgres + 开发用 SQLite */
  @Column({ type: 'simple-json', nullable: true, comment: '额外信息' })
  metadata?: TransactionMetadata

  // Permit2 相关字段
  @Column({ type: 'int', nullable: true, comment: '关联的Permit2签名ID', name: 'permit2sigid' })
  permit2SigId!: number

  @Column({ type: 'varchar', length: 42, nullable: true, comment: 'Permit2代币地址', name: 'permit2token' })
  permit2Token!: string

  @Column({
    type: 'numeric',
    precision: 78,
    scale: 0,
    nullable: true,
    comment: 'Permit2授权金额',
    name: 'permit2amount',
  })
  permit2Amount!: string

  @Column({ type: 'varchar', length: 42, nullable: true, comment: 'Permit2授权给谁', name: 'permit2spender' })
  permit2Spender!: string

  // 时间戳字段
  @CreateDateColumn({ comment: '创建时间', name: 'createdat' })
  createdAt!: Date

  @UpdateDateColumn({ comment: '更新时间', name: 'updatedat' })
  updatedAt!: Date

  @Column({ type: 'datetime', nullable: true, comment: '确认时间', name: 'confirmedat' })
  confirmedAt!: Date

  @Column({ type: 'datetime', nullable: true, comment: '失败时间', name: 'failedat' })
  failedAt!: Date
}
