export class AutoMigration1749834663734 {
    constructor() {
        this.name = 'AutoMigration1749834663734';
    }
    async up(queryRunner) {
        await queryRunner.query(`CREATE TABLE "permit2_signatures" ("id" SERIAL NOT NULL, "address" text NOT NULL, "chainId" integer NOT NULL, "token" text NOT NULL, "nonce" numeric NOT NULL, "signature" text NOT NULL, "txHash" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_3be053270ee14d4ab88abb1aa8b" UNIQUE ("address", "chainId", "token", "nonce"), CONSTRAINT "PK_5d6aebd9a622513cd697ef13a81" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_84e1eac6fd177e42cb57526794" ON "permit2_signatures" ("address") `);
    }
    async down(queryRunner) {
        await queryRunner.query(`DROP INDEX "public"."IDX_84e1eac6fd177e42cb57526794"`);
        await queryRunner.query(`DROP TABLE "permit2_signatures"`);
    }
}
//# sourceMappingURL=1749834663734-AutoMigration.js.map