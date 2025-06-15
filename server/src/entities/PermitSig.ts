import { Entity, PrimaryGeneratedColumn, Column, Index, Unique } from 'typeorm';

@Entity({ name: 'permit2_signatures' })
@Unique(['address', 'chainId', 'token', 'nonce']) // 幂等键
export class PermitSigEntity {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'text' })
  @Index()
  address!: string; // EIP-55

  @Column({ type: 'integer' })
  chainId!: number;

  @Column({ type: 'text' })
  token!: string; // token address

  @Column({ type: 'numeric' })
  nonce!: bigint;

  @Column({ type: 'text' })
  signature!: string;

  @Column({ type: 'text', nullable: true })
  txHash!: string | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
