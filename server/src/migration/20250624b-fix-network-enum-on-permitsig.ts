import { MigrationInterface, QueryRunner } from "typeorm";

export class FixNetworkEnumOnPermitSig20250624120001 implements MigrationInterface {
    name = 'FixNetworkEnumOnPermitSig20250624120001'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // 1. 创建 enum 类型（如果不存在）
        await queryRunner.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'permit2_signatures_network_enum') THEN CREATE TYPE "permit2_signatures_network_enum" AS ENUM ('evm', 'tron'); END IF; END $$;`);
        // 2. 先移除默认值
        await queryRunner.query(`ALTER TABLE permit2_signatures ALTER COLUMN network DROP DEFAULT`);
        // 3. 修改 network 字段为 enum 类型
        await queryRunner.query(`ALTER TABLE permit2_signatures ALTER COLUMN network TYPE permit2_signatures_network_enum USING network::text::permit2_signatures_network_enum`);
        // 4. 恢复默认值
        await queryRunner.query(`ALTER TABLE permit2_signatures ALTER COLUMN network SET DEFAULT 'evm'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // 回退为 varchar
        await queryRunner.query(`ALTER TABLE permit2_signatures ALTER COLUMN network DROP DEFAULT`);
        await queryRunner.query(`ALTER TABLE permit2_signatures ALTER COLUMN network TYPE varchar(10) USING network::text`);
        await queryRunner.query(`ALTER TABLE permit2_signatures ALTER COLUMN network SET DEFAULT 'evm'`);
        await queryRunner.query(`DROP TYPE IF EXISTS "permit2_signatures_network_enum"`);
    }
}
