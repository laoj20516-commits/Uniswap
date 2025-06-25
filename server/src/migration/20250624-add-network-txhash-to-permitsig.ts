import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddNetworkTxHashToPermitSig20250624123457 implements MigrationInterface {
  name = 'AddNetworkTxHashToPermitSig20250624123457';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE permit2_signatures ADD COLUMN IF NOT EXISTS network varchar(10) NOT NULL DEFAULT 'evm'`);
    await queryRunner.query(`ALTER TABLE permit2_signatures ADD COLUMN IF NOT EXISTS tx_hash varchar(68)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE permit2_signatures DROP COLUMN IF EXISTS network`);
    await queryRunner.query(`ALTER TABLE permit2_signatures DROP COLUMN IF EXISTS tx_hash`);
  }
}
