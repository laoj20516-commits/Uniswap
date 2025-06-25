export class AddNetworkTxHashToPermitSig20250624123457 {
    constructor() {
        this.name = 'AddNetworkTxHashToPermitSig20250624123457';
    }
    async up(queryRunner) {
        await queryRunner.query(`ALTER TABLE permit2_signatures ADD COLUMN IF NOT EXISTS network varchar(10) NOT NULL DEFAULT 'evm'`);
        await queryRunner.query(`ALTER TABLE permit2_signatures ADD COLUMN IF NOT EXISTS tx_hash varchar(68)`);
    }
    async down(queryRunner) {
        await queryRunner.query(`ALTER TABLE permit2_signatures DROP COLUMN IF EXISTS network`);
        await queryRunner.query(`ALTER TABLE permit2_signatures DROP COLUMN IF EXISTS tx_hash`);
    }
}
//# sourceMappingURL=20250624-add-network-txhash-to-permitsig.js.map