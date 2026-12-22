// Nile-only deployment signer using the test key in .env (NILE_DEPLOYER_PRIVATE_KEY, NILE_DEPLOYER_ADDRESS).
//   node scripts/nile-deploy-cli.mjs token [--broadcast]
//   node scripts/nile-deploy-cli.mjs factory|factoryV3 <NileMockUSDT address> [--broadcast]
//   node scripts/nile-deploy-cli.mjs status
// Without --broadcast it only builds and checks. The key is never printed and only signs transactions
// built against the Nile node whose genesis was verified. Unknown outcomes are resolved by querying
// the chain, never by sending again.
import fs from 'node:fs';
import path from 'node:path';
import { TronWeb } from 'tronweb';
import { KINDS } from './nile-deploy-core.mjs';
import { NILE_HOST, apiHeaders, appendRecord, buildDeployment, chainStatus, readLog, root } from './nile-deploy-chain.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const broadcast = args.includes('--broadcast');
const [mode, tokenArg] = args.filter((a) => a !== '--broadcast');
if (!['token', 'factory', 'factoryV3', 'status'].includes(mode)) fail('Usage: node scripts/nile-deploy-cli.mjs token|factory <token>|factoryV3 <token>|status [--broadcast]');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const trx = (sun) => Number(sun) / 1e6;

async function waitForReceipt(txID) {
  for (let round = 0; round < 40; round += 1) {
    await sleep(3000);
    const s = await chainStatus(txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
  }
  return { status: 'UNKNOWN' };
}

async function status() {
  const latest = new Map();
  for (const e of readLog()) latest.set(e.kind, e);
  if (!latest.size) return console.log('No recorded attempts.');
  for (const [kind, e] of latest) {
    const s = await chainStatus(e.txID);
    console.log(JSON.stringify({ kind, txID: e.txID, expectedContract: e.expectedContract, ...s }, null, 2));
  }
}

async function deploy(kind) {
  const envFile = path.join(root, '.env');
  if (!fs.existsSync(envFile)) fail('Missing .env with NILE_DEPLOYER_PRIVATE_KEY');
  process.loadEnvFile(envFile);
  const key = process.env.NILE_DEPLOYER_PRIVATE_KEY ?? '';
  const address = process.env.NILE_DEPLOYER_ADDRESS ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) fail('NILE_DEPLOYER_PRIVATE_KEY must be 64 hex characters');
  if (TronWeb.address.fromPrivateKey(key) !== address) fail('NILE_DEPLOYER_PRIVATE_KEY does not control NILE_DEPLOYER_ADDRESS');

  const { tx, summary } = await buildDeployment(kind, address, kind === 'factory' || kind === 'factoryV3' ? tokenArg : undefined);
  console.log(JSON.stringify({
    contract: summary.name,
    deployer: summary.owner,
    expectedContract: summary.expectedContract,
    tokenArgument: summary.token,
    feeLimitTrx: trx(summary.feeLimitSun),
    txID: summary.txID,
    creationCodeKeccak: summary.creationCodeKeccak,
  }, null, 2));
  if (!broadcast) return console.log('Checks passed. Dry run only; add --broadcast to sign and send.');

  const signer = new TronWeb({ fullHost: NILE_HOST, headers: apiHeaders, privateKey: key });
  const signed = await signer.trx.sign(structuredClone(tx));
  if (signed.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex || signed.signature?.length !== 1) fail('Signed transaction differs from the checked one; not sent');
  const record = { kind, ownerHex41: summary.ownerHex41, txID: summary.txID, expectedContractHex41: summary.expectedContractHex41, expiration: tx.raw_data.expiration };
  appendRecord({ ...record, stage: 'signed' });
  console.log(`Signed and recorded txID ${summary.txID}; broadcasting once.`);

  let response;
  try {
    const r = await signer.trx.sendRawTransaction(signed);
    response = { result: r?.result === true, code: r?.code ?? null, message: r?.message ? Buffer.from(r.message, 'hex').toString('utf8') : null };
  } catch (e) {
    appendRecord({ ...record, stage: 'broadcast', response: { error: e?.message ?? String(e) } });
    console.error(`Broadcast outcome unknown (${e?.message ?? e}); checking the chain instead of resending.`);
  }
  if (response) {
    appendRecord({ ...record, stage: 'broadcast', response });
    if (!response.result) console.error(`Node rejected: ${response.code} ${response.message ?? ''}. Recorded; not retrying.`);
    else console.log('Node accepted; waiting for the receipt (acceptance is not success).');
  }
  const s = await waitForReceipt(summary.txID);
  console.log(JSON.stringify({ kind: KINDS[kind], txID: summary.txID, ...s, feeTrx: s.feeSun !== undefined ? trx(s.feeSun) : undefined }, null, 2));
  if (s.status === 'SUCCESS' && s.contractAddress !== summary.expectedContract) fail('Deployed address differs from the expected address');
  if (s.status !== 'SUCCESS') process.exitCode = 1;
}

(mode === 'status' ? status() : deploy(mode)).catch((e) => fail(e?.message ?? String(e)));
