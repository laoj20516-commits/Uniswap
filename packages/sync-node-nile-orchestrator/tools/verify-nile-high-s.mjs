import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { utils } from 'tronweb';
import { NileTrialNode } from '../src/nile-transfer-trial.mjs';
import { NILE_ORIGIN, address, check } from '../src/policy.mjs';
import { verifySignature } from '../src/transaction.mjs';
import { opensslVerifyTronSignature } from '../src/openssl-signature.mjs';
import { PREVIOUS_ACCOUNT } from '../src/server-account-signer.mjs';

// One-off Nile probe: does java-tron accept a high-s secp256k1 signature, and does the same txID with low-s dedupe?
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, HALF_N = N >> 1n;
const arg = name => {const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1];};
const accountsFile = arg('--accounts');
check(accountsFile && process.argv.includes('--enable-nile-broadcast'), 'Usage: node tools/verify-nile-high-s.mjs --accounts <disposable accounts.json> --enable-nile-broadcast');
const accounts = JSON.parse(fs.readFileSync(accountsFile, 'utf8'));
check(accounts.network === 'TRON_NILE', 'Accounts file must be for TRON_NILE');
const key = accounts.payer?.privateKey;
check(typeof key === 'string' && /^[0-9a-f]{64}$/i.test(key), 'Payer key missing');
const payer = address(Buffer.from(utils.crypto.computeAddress(utils.crypto.getPubKeyFromPriKey([...Buffer.from(key, 'hex')]))).toString('hex'));
check(payer === address(accounts.payer.address) && payer !== PREVIOUS_ACCOUNT, 'Payer key does not match payer address');
const recipient = address(accounts.recipient?.address);
check(recipient !== payer, 'Recipient must differ from payer');

const node = new NileTrialNode();
const read = async (route, body) => {
  const r = await fetch(`${NILE_ORIGIN}/${route}`, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body), signal:AbortSignal.timeout(10000), redirect:'error'});
  check(r.ok, `Nile HTTP ${r.status}`); return r.json();
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const message = reply => reply?.message ? Buffer.from(reply.message, 'hex').toString('utf8') : null;

const tx = await node.build('TransferContract', {owner_address:payer, to_address:recipient, amount:1});
const c = tx.raw_data?.contract;
check(c?.length === 1 && c[0].type === 'TransferContract' && address(c[0].parameter.value.owner_address) === payer
  && address(c[0].parameter.value.to_address) === recipient && c[0].parameter.value.amount === 1, 'Node built an unexpected transaction');
check(createHash('sha256').update(Buffer.from(tx.raw_data_hex, 'hex')).digest('hex') === tx.txID, 'txID must be the SHA-256 of raw_data_hex');

const low = utils.crypto.signTransaction(key, structuredClone(tx)).signature[0].toLowerCase();
const r = low.slice(0, 64), s = BigInt('0x' + low.slice(64, 128));
check(s <= HALF_N, 'Reference signature should already be low-s');
const high = r + (N - s).toString(16).padStart(64, '0') + (low.slice(128) === '1b' ? '1c' : '1b');
verifySignature({...tx, signature:[low]}, {threshold:1, keys:[{address:payer, weight:1}]});
// tronweb's ecRecover (ethers v6) refuses high-s outright, so the high-s copy is checked with OpenSSL instead.
const opensslHigh = opensslVerifyTronSignature({rawDataHex:tx.raw_data_hex, txID:tx.txID, signature:high});
check(opensslHigh.signer === payer && opensslHigh.highS && opensslHigh.canonicalSignature === low, 'High-s copy does not verify');
let tronwebRejectsHighS = false;
try { utils.crypto.ecRecover(tx.txID, high); } catch { tronwebRejectsHighS = true; }

const dir = path.resolve('cache', 'nile-high-s'); fs.mkdirSync(dir, {recursive:true});
const record = {network:'TRON_NILE', txID:tx.txID, payer, recipient, amountSun:1, lowS:low, highS:high, highSIsAboveHalfN:N - s > HALF_N, highSVerifiesWithOpenSSL:true, tronwebRejectsHighS, startedAt:new Date().toISOString()};
const save = () => fs.writeFileSync(path.join(dir, `${tx.txID}.json`), JSON.stringify(record, null, 2));
save();

record.highSBroadcast = await node.submitTrial({...tx, signature:[high]});
record.highSBroadcast.messageText = message(record.highSBroadcast); save();
if (record.highSBroadcast.result !== true) {console.log(JSON.stringify({accepted:false, ...record})); process.exit(1);}

for (let i = 0; i < 20 && !(await read('wallet/gettransactionbyid', {value:tx.txID})).txID; i++) await sleep(1000);
record.lowSRebroadcast = await node.submitTrial({...tx, signature:[low]});
record.lowSRebroadcast.messageText = message(record.lowSRebroadcast); save();

let solid = null, receipt = null;
for (let i = 0; i < 60; i++) {
  solid = await node.transaction(tx.txID); receipt = await node.receipt(tx.txID);
  if (solid?.txID && receipt?.blockNumber) break;
  await sleep(3000);
}
check(solid?.txID && receipt?.blockNumber, `Not solid yet; reconcile later with txID ${tx.txID}`);
Object.assign(record, {
  solidBlock:receipt.blockNumber, contractRet:solid.ret?.[0]?.contractRet ?? null, feeSun:receipt.fee ?? 0, netUsage:receipt.receipt?.net_usage ?? 0,
  onChainSignature:solid.signature?.[0]?.toLowerCase() ?? null, finishedAt:new Date().toISOString(),
});
record.onChainKeptHighS = record.onChainSignature === high; save();
console.log(JSON.stringify(record, null, 2));
