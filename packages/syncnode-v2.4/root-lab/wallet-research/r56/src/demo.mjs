import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { defaultAcl } from '../../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { runOwnerMigrationCheck } from './owner-migration.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const report = await runOwnerMigrationCheck({ acl: defaultAcl(), repoRoot });
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/owner-migration-report.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log('wrote out/owner-migration-report.json');
console.log(`stage=${report.identity.stage} addressVerified=${report.addressVerified} vaultInitialized=${report.ownerKeyVaultInitialized} nileBroadcast=${report.nileBroadcast}`);
