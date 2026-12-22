import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultAcl } from '../../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { runCompletionCheck } from './completion.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const report = await runCompletionCheck({ acl: defaultAcl(), repoRoot });
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/completion-report.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log('wrote out/completion-report.json');
console.log(`blockedAt=${report.blockedAt} addressVerified=${report.addressVerified} vaultInitialized=${report.ownerKeyVaultInitialized} nileBroadcasts=${report.nileBroadcasts}`);
