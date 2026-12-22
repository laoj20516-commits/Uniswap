import fs from 'node:fs';
import { NileNode } from '../src/nile.mjs';
import { address, check } from '../src/policy.mjs';
import { opensslVerifyTronSignature } from '../src/openssl-signature.mjs';

const USAGE = 'Usage: node tools/openssl-verify.mjs (--tx <signed tx.json> | --txid <Nile txID> | --record <cache/nile-high-s/*.json>) [--expect <address>] [--signature <65-byte hex>]...';
const argv = process.argv.slice(2), values = name => argv.flatMap((a, i) => a === name ? [argv[i + 1]] : []);
const one = name => {const v = values(name); check(v.length <= 1 && v.every(x => x && !x.startsWith('--')), USAGE); return v[0] ?? null;};
const sources = ['--tx', '--txid', '--record'].filter(name => one(name));
check(sources.length === 1 && argv.every(a => !a.startsWith('--') || ['--tx', '--txid', '--record', '--expect', '--signature'].includes(a)), USAGE);

let tx, source, expect = one('--expect');
const candidates = values('--signature').map(signature => ({from:'--signature', signature}));
if (one('--tx')) {
  tx = JSON.parse(fs.readFileSync(one('--tx'), 'utf8')); source = 'file (offline)';
} else {
  const record = one('--record') ? JSON.parse(fs.readFileSync(one('--record'), 'utf8')) : null;
  const id = record ? record.txID : one('--txid');
  check(typeof id === 'string' && /^[0-9a-fA-F]{64}$/.test(id), 'txID must be 32 bytes of hex');
  const node = new NileNode();
  await node.identity();
  tx = await node.transaction(id.toLowerCase()); source = 'Nile walletsolidity (read-only)';
  check(tx?.txID, 'Transaction not found on the Nile solid node');
  if (record) {
    expect ??= record.payer;
    for (const key of ['lowS', 'highS']) if (record[key]) candidates.push({from:`record.${key}`, signature:record[key]});
  }
}
check(typeof tx?.raw_data_hex === 'string', 'Transaction must include raw_data_hex');
for (const [i, signature] of (tx.signature ?? []).entries()) candidates.unshift({from:`tx.signature[${i}]`, signature});
check(candidates.length > 0, 'No signatures to verify');

const expected = expect ? address(expect) : null;
const results = candidates.map(({from, signature}) => {
  try {
    const r = opensslVerifyTronSignature({rawDataHex:tx.raw_data_hex, txID:tx.txID, signature});
    return {from, ...r, matchesExpected:expected ? r.signer === expected : null};
  } catch (error) { return {from, opensslVerified:false, error:error.message}; }
});
const ok = results.every(r => r.opensslVerified && r.matchesExpected !== false);
console.log(JSON.stringify({ok, txID:tx.txID, source, expected, opensslVersion:process.versions.openssl, results}, null, 2));
process.exitCode = ok ? 0 : 1;
