export class AddStatusToPermitSig20250624123456 {
    constructor() {
        this.name = 'AddStatusToPermitSig20250624123456';
    }
    async up(queryRunner) {
        await queryRunner.query(`ALTER TABLE permit2_signatures ADD COLUMN IF NOT EXISTS status varchar(10) NOT NULL DEFAULT 'pending'`);
    }
    async down(queryRunner) {
        await queryRunner.query(`ALTER TABLE permit2_signatures DROP COLUMN IF EXISTS status`);
    }
}
//# sourceMappingURL=20250624-add-status-to-permitsig.js.map