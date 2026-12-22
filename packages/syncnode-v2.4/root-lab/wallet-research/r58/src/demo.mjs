import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultAcl } from '../../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { executeRealOwnerMigration } from './execution.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const report = executeRealOwnerMigration({ acl: defaultAcl(), repoRoot });
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/execution-report.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log('wrote out/execution-report.json');
console.log(`execution=${report.execution} blocker=${report.blocker} addressVerified=${report.addressVerified} configured=${report.configured} nileBroadcasts=${report.nileBroadcasts}`);
