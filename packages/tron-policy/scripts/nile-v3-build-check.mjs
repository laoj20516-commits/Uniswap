// Dry-run check of the /owner-v3 server route with a real Permit2 signature. Only for a V3 manifest
// whose owner is the .env Nile test account: signs the PermitSingle with that key, asks the running
// server to simulate and build createAndActivate, then applies the same local checks as the page.
// Never signs or broadcasts the transaction.
//   node scripts/nile-v3-build-check.mjs <config.json> --port <server port>
import fs from 'node:fs';
import path from 'node:path';
import * as ethers from 'ethers';
import { TronWeb } from 'tronweb';
import { checkCallTx } from './nile-deploy-core.mjs';
import { loadTestKey, simulateCall } from './nile-deploy-chain.mjs';
import { policyValues } from './nile-v3-core.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [configFile, flag, portText] = process.argv.slice(2);
if (!configFile?.endsWith('.json') || flag !== '--port' || !/^[0-9]{4,5}$/.test(portText ?? '')) fail('Usage: node scripts/nile-v3-build-check.mjs <config.json> --port <server port>');
const origin = `http://127.0.0.1:${portText}`;
const m = JSON.parse(fs.readFileSync(path.resolve(configFile).replace(/\.json$/, '.verified.json'), 'utf8'));
if (m.version !== 3) fail('Not a V3 manifest');
const { key, address } = loadTestKey();
if (address !== m.policy.owner) fail('Manifest owner is not the .env test account; this check never signs for real owners');

const evm = (a) => '0x' + TronWeb.address.toHex(a).slice(2).toLowerCase();
const p = m.policy;
const served = await (await fetch(`${origin}/owner-config.json`)).json();
if (served.manifest?.policyHash !== m.policyHash) fail('The server on that port runs a different manifest');
const factoryIface = new ethers.Interface(served.abis.factoryV3);
const permit2Iface = new ethers.Interface(served.abis.permit2);

const [, , nonce] = (await simulateCall(p.owner, m.permit2, permit2Iface, 'allowance', [evm(p.owner), evm(p.token), evm(m.spender)])).result;
const now = Math.floor(Date.now() / 1000);
const sigDeadline = Math.min(Number(p.activationDeadline), now + 3600);
const domain = { name: 'Permit2', chainId: Number(m.chainId), verifyingContract: evm(m.permit2) };
const types = {
  PermitDetails: [{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint160' }, { name: 'expiration', type: 'uint48' }, { name: 'nonce', type: 'uint48' }],
  PermitSingle: [{ name: 'details', type: 'PermitDetails' }, { name: 'spender', type: 'address' }, { name: 'sigDeadline', type: 'uint256' }],
};
const message = { details: { token: evm(p.token), amount: String(p.lifetimeBudget), expiration: String(p.expiration), nonce: nonce.toString() }, spender: evm(m.spender), sigDeadline: String(sigDeadline) };
const signature = await new ethers.Wallet('0x' + key).signTypedData(domain, types, message);

const res = await fetch(`${origin}/build-create-and-activate`, {
  method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ permit: { nonce: nonce.toString(), sigDeadline: String(sigDeadline) }, signature }),
});
const body = await res.json();
if (!res.ok) fail(`Server refused: ${body.error}`);
const data = factoryIface.encodeFunctionData('createAndActivate', [policyValues(p, evm), [[message.details.token, message.details.amount, message.details.expiration, message.details.nonce], message.spender, message.sigDeadline], signature]);
const problems = checkCallTx(ethers, body.tx, { ownerHex41: TronWeb.address.toHex(p.owner).toLowerCase(), contractHex41: TronWeb.address.toHex(m.factory).toLowerCase(), data, feeLimit: m.feeLimit, nowMs: Date.now() });
console.log(JSON.stringify({ ...body.summary, localChecks: problems.length ? problems : 'pass', remainingMinutes: Math.round((body.tx.raw_data.expiration - Date.now()) / 60000), broadcast: false }, null, 2));
if (problems.length) process.exitCode = 2;
