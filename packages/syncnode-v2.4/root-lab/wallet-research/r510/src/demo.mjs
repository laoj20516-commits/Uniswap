import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultAcl } from '../../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { checkOwnerIdentity } from './check.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const report = checkOwnerIdentity({ acl: defaultAcl(), repoRoot });
const text = JSON.stringify(report);
if (text.includes('privateKey') || text.includes('password') || text.includes('ciphertext')) {
  throw Error('Identity report contains secret material');
}
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/identity-check.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log('wrote out/identity-check.json');
console.log(`executionStatus=${report.executionStatus} decryptExecuted=${report.decryptExecuted} addressMatch=${report.addressMatch} phoneApprovalStarted=${report.phoneApprovalStarted} vaultInitialized=${report.ownerKeyVaultInitialized} nileBroadcasts=${report.nileBroadcasts}`);
