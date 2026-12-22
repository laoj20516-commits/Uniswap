import { mkdirSync, writeFileSync } from 'node:fs';
import { generateKeyPairSync } from 'node:crypto';
import { createTestWallet, issueDeviceApproval, runAuthorizedRecovery } from './lab.mjs';

const password = 'r53-self-built-test-password';
const record = createTestWallet(password);
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const now = Date.now();
const approval = issueDeviceApproval({ privateKey, deviceId: 'r53-demo-device', taskId: 'r53-demo-task', ttlMs: 60_000, now });
const report = runAuthorizedRecovery({ record, password, approval, now, nonces: new Set() });
mkdirSync(new URL('../out/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/test-wallet.json', import.meta.url), `${JSON.stringify(record, null, 2)}\n`);
writeFileSync(new URL('../out/compatibility-report.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
// r53-compatibility-report.json and r54-compatibility-report.json are preserved evidence. This demo does not write them.
console.log('wrote out/test-wallet.json and out/compatibility-report.json');
console.log(`testAddressVerified=${report.testAddressVerified} testAddress=${report.testAddress} addressVerified=${report.addressVerified}`);
