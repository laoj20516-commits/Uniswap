import { readWalletCapabilityReport } from '../src/wallet/capability-report.mjs';

console.log(JSON.stringify(await readWalletCapabilityReport(), null, 2));
