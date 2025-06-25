import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddStatusToPermitSig20250624123456 implements MigrationInterface {
  name = 'AddStatusToPermitSig20250624123456';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE permit2_signatures ADD COLUMN IF NOT EXISTS status varchar(10) NOT NULL DEFAULT 'pending'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE permit2_signatures DROP COLUMN IF EXISTS status`);
  }
}
