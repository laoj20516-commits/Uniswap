import fs from 'node:fs';
import path from 'node:path';
import { KMSClient } from '@aws-sdk/client-kms';
import { TronWeb } from 'tronweb';
import { kmsAccount } from '../src/kms-signing-backend.mjs';
import { PREVIOUS_ACCOUNT } from '../src/server-account-signer.mjs';
import { address, check } from '../src/policy.mjs';

// Prints the TRON account of a KMS key; with --write also creates a starter policy for serve-server-signing.
const arg = name => {const i = process.argv.indexOf(name); return i < 0 ? null : process.argv[i + 1] ?? '';};
const keyId = arg('--kms-key-id'), target = arg('--write'), recipient = arg('--recipient');
check(keyId && !keyId.startsWith('--'), 'Usage: node tools/kms-account.mjs --kms-key-id <id|arn|alias> [--write <policy.json> --recipient <Nile address>]');
const account = await kmsAccount({keyId, client:new KMSClient({})});
check(account !== PREVIOUS_ACCOUNT, 'This KMS key maps to the disclosed account; create a new key');
const base58 = TronWeb.address.fromHex(account);
if (target !== null) {
  check(target && recipient, '--write requires a file path and --recipient <whitelisted Nile address>');
  check(address(recipient) !== account, 'Recipient must differ from the signing account');
  const file = path.resolve(target);
  check(!fs.existsSync(file), `Refusing to overwrite existing policy: ${file}`);
  const policy = {network:'nile', account:base58, recipients:[TronWeb.address.fromHex(address(recipient))],
    maxTrxSun:1000000, maxUsdtUnits:1000000, maxFeeSun:20000000, reservedFeeSun:1000000, maxSignatures:20,
    expiresAt:Date.now() + 7 * 24 * 3600 * 1000};
  fs.mkdirSync(path.dirname(file), {recursive:true});
  fs.writeFileSync(file, JSON.stringify(policy, null, 2) + '\n', {flag:'wx'});
  console.log(JSON.stringify({account:base58, accountHex:account, policyWritten:file, policy}, null, 2));
} else console.log(JSON.stringify({account:base58, accountHex:account}, null, 2));
