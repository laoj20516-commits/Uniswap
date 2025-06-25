export class AddSolanaAptosToPermitSigNetwork20250625120000 {
    constructor() {
        this.name = 'AddSolanaAptosToPermitSigNetwork20250625120000';
    }
    async up(queryRunner) {
        await queryRunner.query(`ALTER TYPE "public"."permit2_signatures_network_enum" ADD VALUE IF NOT EXISTS 'solana'`);
        await queryRunner.query(`ALTER TYPE "public"."permit2_signatures_network_enum" ADD VALUE IF NOT EXISTS 'aptos'`);
    }
    async down(queryRunner) {
        // Postgres enum value cannot be removed easily, so this is a no-op
    }
}
//# sourceMappingURL=20250625-add-solana-aptos-to-permitsig-network.js.map