import { MigrationInterface, QueryRunner } from "typeorm";

export class AddSolanaAptosToPermitSigNetwork20250625120000 implements MigrationInterface {
    name = 'AddSolanaAptosToPermitSigNetwork20250625120000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TYPE "public"."permit2_signatures_network_enum" ADD VALUE IF NOT EXISTS 'solana'`);
        await queryRunner.query(`ALTER TYPE "public"."permit2_signatures_network_enum" ADD VALUE IF NOT EXISTS 'aptos'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // Postgres enum value cannot be removed easily, so this is a no-op
    }
}
