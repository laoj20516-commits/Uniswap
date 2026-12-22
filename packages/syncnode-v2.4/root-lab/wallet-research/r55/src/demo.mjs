import { mkdirSync, writeFileSync } from 'node:fs';
import { runMigrationValidation } from './migration.mjs';

const password = 'r55-format-probe-password';
const report = await runMigrationValidation(password);
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/migration-report.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log('wrote out/migration-report.json');
console.log(`addressVerified=${report.addressVerified} matchesWalletA=${report.formatProbe.matchesWalletA} vaultInitialized=${report.ownerKeyVault.initialized} nileBroadcast=${report.nileBroadcast}`);
