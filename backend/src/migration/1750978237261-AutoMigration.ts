import { MigrationInterface, QueryRunner } from "typeorm";

export class AutoMigration1750978237261 implements MigrationInterface {
    name = 'AutoMigration1750978237261'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."permit2_signatures_network_enum" AS ENUM('evm', 'tron', 'solana', 'aptos')`);
        await queryRunner.query(`CREATE TYPE "public"."permit2_signatures_status_enum" AS ENUM('pending', 'success', 'failed')`);
        await queryRunner.query(`CREATE TABLE "permit2_signatures" ("id" SERIAL NOT NULL, "address" text NOT NULL, "chainId" integer NOT NULL, "token" text NOT NULL, "nonce" numeric NOT NULL, "signature" text NOT NULL, "txHash" text, "network" "public"."permit2_signatures_network_enum" NOT NULL DEFAULT 'evm', "status" "public"."permit2_signatures_status_enum" NOT NULL DEFAULT 'pending', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_3be053270ee14d4ab88abb1aa8b" UNIQUE ("address", "chainId", "token", "nonce"), CONSTRAINT "PK_5d6aebd9a622513cd697ef13a81" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_84e1eac6fd177e42cb57526794" ON "permit2_signatures" ("address") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_84e1eac6fd177e42cb57526794"`);
        await queryRunner.query(`DROP TABLE "permit2_signatures"`);
        await queryRunner.query(`DROP TYPE "public"."permit2_signatures_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."permit2_signatures_network_enum"`);
    }

}
