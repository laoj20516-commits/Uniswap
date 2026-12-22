import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultAcl } from '../../../../../sync-node-tron/scripts/local-wallet-keyfile.mjs';
import { verifyOwnerIdentity } from './identity.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../../..');
const report = verifyOwnerIdentity({ acl: defaultAcl(), repoRoot });
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/identity-report.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
console.log('wrote out/identity-report.json');
console.log(`executionStatus=${report.executionStatus} addressMatch=${report.addressMatch} blocker=${report.blocker} vaultInitialized=${report.ownerKeyVaultInitialized} nileExecuted=${report.nileExecuted}`);
