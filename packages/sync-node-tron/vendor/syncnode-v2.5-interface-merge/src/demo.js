import { digest, execute } from './core.js';
const plan = { owner: 'TEST_ADDRESS_A', network: 'nile', action: 'TEST_TRANSFER', recipient: 'TEST_ADDRESS_B', amount: 1 };
const approval = { owner: plan.owner, network: 'nile', planHash: digest(plan), permissionId: 2, expiresAt: Date.now() + 60000 };
console.log(JSON.stringify(await execute({ plan, approval, identity: async () => plan.owner, permissionReader: async () => ({ authorized: true, permissionId: 2 }) }), null, 2));
