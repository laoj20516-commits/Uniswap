import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('transactions')
@Index(['hash', 'chainId'], { unique: true })
@Index(['from', 'chainId'])
@Index(['status', 'chainId'])
export class TransactionEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'varchar', length: 66, comment: '交易哈希' })
  hash!: string;

  @Column({ type: 'varchar', length: 42, comment: '发送方地址' })
  from!: string;

  @Column({ type: 'varchar', length: 42, nullable: true, comment: '接收方地址' })
  to!: string;

  @Column({ type: 'int', comment: '链ID' })
  chainId!: number;

  @Column({ type: 'varchar', length: 20, comment: '交易类型', default: 'unknown' })
  type!: string;

  @Column({ type: 'varchar', length: 20, comment: '交易状态', default: 'pending' })
  status!: 'pending' | 'confirmed' | 'failed' | 'cancelled';

  @Column({ type: 'text', nullable: true, comment: '交易数据' })
  data!: string;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: '交易值' })
  value!: string;

  @Column({ type: 'int', nullable: true, comment: 'nonce' })
  nonce!: number;

  @Column({ type: 'int', nullable: true, comment: '区块号' })
  blockNumber!: number;

  @Column({ type: 'varchar', length: 66, nullable: true, comment: '区块哈希' })
  blockHash!: string;

  @Column({ type: 'int', nullable: true, comment: 'gas使用量' })
  gasUsed!: number;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: 'gas价格' })
  gasPrice!: string;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: '有效gas价格' })
  effectiveGasPrice!: string;

  @Column({ type: 'text', nullable: true, comment: '交易收据' })
  receipt!: string;

  @Column({ type: 'text', nullable: true, comment: '错误信息' })
  error!: string;

  @Column({ type: 'json', nullable: true, comment: '额外信息' })
  metadata!: any;

  @CreateDateColumn({ comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ comment: '更新时间' })
  updatedAt!: Date;

  @Column({ type: 'timestamp', nullable: true, comment: '确认时间' })
  confirmedAt!: Date;
}
