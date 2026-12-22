// Read-only Nile dry-run for V3.2 settlement wiring:
//   VirtualAddressRegistry (V→C) → watched deposit targets (=C) → plan → passkey confirm → 2/3 → execute calldata shape.
// Never signs, never broadcasts, reads no private keys. Redeploy of vault C (USDT payout fix) is NOT performed here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import {
  NILE_CHAIN_ID,
  NILE_VAULT_C,
  resolveDepositAddress,
  watchedDepositHex41s,
} from './virtual-address-core.mjs';
import { newBusinessId } from './v33-core.mjs';
import {
  SETTLEMENT_STATUS,
  confirmSettlementPlan,
  createPasskeyChallenge,
  createSettlementPlan,
  executeBatchCalldata,
  recordOwnerApproval,
} from './v33-settlement-flow.mjs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { normalizeTronAddress } = require('./tron-address.cjs');

for (const a of process.argv.slice(2)) {
  console.error(a === '--execute' ? 'REFUSED: read-only; --execute is not supported' : 'REFUSED: unknown argument ' + a);
  process.exit(2);
}

const VIRTUAL = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const checks = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error(name);
}

try {
  console.log('READ-ONLY Nile V3.2 settlement wiring check — no broadcast.');
  const manifestPath = path.join(root, 'nile-v33-vault-manifest.local.json');
  check('vault manifest present', fs.existsSync(manifestPath), path.basename(manifestPath));
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  check('registry receiver is the deployed vault C', NILE_VAULT_C.base58 === manifest.base58.vault, NILE_VAULT_C.base58);
  check('registry hex41 matches manifest', NILE_VAULT_C.hex41 === manifest.hex41.vault);

  const resolved = resolveDepositAddress(VIRTUAL, normalizeTronAddress, { chainId: NILE_CHAIN_ID });
  check('V resolves to C', resolved?.virtual === true && resolved.receiver.base58 === NILE_VAULT_C.base58);
  check('V has depositEnabled=false and ownershipVerified=false', resolved.depositEnabled === false && resolved.ownershipVerified === false);
  check('indexer watches C only', watchedDepositHex41s({ chainId: NILE_CHAIN_ID }).join(',') === NILE_VAULT_C.hex41);

  const R1 = normalizeTronAddress(manifest.owners[0]).hex41;
  const R2 = normalizeTronAddress(manifest.owners[1]).hex41;
  const R3 = normalizeTronAddress(manifest.owners[2]).hex41;
  let plan = createSettlementPlan({
    network: 'nile',
    vaultHex41: NILE_VAULT_C.hex41,
    tokenHex41: manifest.hex41.token,
    depositIds: ['deposit-dry-run-001'],
    batchId: newBusinessId(),
    deadline: Math.floor(Date.now() / 1000) + 3600,
    maxItems: Number(manifest.maxBatchItems),
    maxTotal: BigInt(manifest.maxBatchTotal),
    items: [
      { payableId: 'r1', recipient: R1, amountUnits: '50000000' },
      { payableId: 'r2', recipient: R2, amountUnits: '30000000' },
      { payableId: 'r3', recipient: R3, amountUnits: '20000000' },
    ],
    virtualBusinessId: normalizeTronAddress(VIRTUAL).hex41,
  });
  const challenge = createPasskeyChallenge(plan.planHash);
  plan = confirmSettlementPlan(plan, {
    credentialId: 'dry-run-credential',
    challenge,
    assertionVerified: true,
    confirmedAtMs: Date.now(),
  }).plan;
  check('passkey confirmation advances to AWAITING_SIGNATURES', plan.status === SETTLEMENT_STATUS.AWAITING_SIGNATURES);

  const owners = manifest.ownersHex41;
  plan = recordOwnerApproval(plan, { ownerHex41: owners[0], ownersHex41: owners, approvedAtMs: Date.now() }).plan;
  plan = recordOwnerApproval(plan, { ownerHex41: owners[1], ownersHex41: owners, approvedAtMs: Date.now() }).plan;
  check('K1+K2 reach READY', plan.status === SETTLEMENT_STATUS.READY && plan.approvals.length === 2);

  const data = executeBatchCalldata(plan.batchId);
  check('executeBatch calldata starts with selector', data.startsWith('0x') && data.length > 10, data.slice(0, 10));

  const evidence = {
    kind: 'nile-v33-settlement-e2e-readonly',
    readOnly: true,
    broadcast: false,
    vault: NILE_VAULT_C.base58,
    virtual: VIRTUAL,
    planHash: plan.planHash,
    batchId: plan.batchId,
    status: plan.status,
    note: 'On-chain executeBatch still requires redeployed vault if USDT false-return payout fix is needed; this dry-run does not broadcast.',
    checks,
    writtenAt: new Date().toISOString(),
  };
  const out = path.join(root, 'cache', 'nile-v33-settlement-e2e-readonly.local.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(evidence, null, 2) + '\n');
  console.log(`\nDry-run PASS. Evidence: ${path.relative(root, out)}`);
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}
