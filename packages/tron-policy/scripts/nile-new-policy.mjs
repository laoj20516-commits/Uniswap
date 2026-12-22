// Writes a new Nile Policy config next to an existing one, reusing its deployment (factory, token,
// Permit2, deployer, operator, treasury) with a fresh policyId. Refuses to overwrite.
//   node scripts/nile-new-policy.mjs <base config.json> <new config.json> --owner T... \
//     --max-per-op <units> --max-per-day <units> --lifetime <units> \
//     --expiration <ISO UTC> --activation-deadline <ISO UTC> [--factory T... (e.g. the V3 factory)]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { TronWeb } from 'tronweb';
import { NILE } from './nile-deploy-core.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [baseFile, outFile, ...rest] = process.argv.slice(2);
const opt = (name) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
};
if (!baseFile || !outFile) fail('Usage: node scripts/nile-new-policy.mjs <base config.json> <new config.json> --owner T... --max-per-op N --max-per-day N --lifetime N --expiration ISO --activation-deadline ISO');
if (fs.existsSync(outFile)) fail(`${outFile} already exists; not overwriting`);
if (!path.basename(outFile).endsWith('-config.local.json')) fail('New config name must end with -config.local.json so it stays git-ignored');

const base = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
if (base.chainId !== NILE.chainId) fail('Base config is not Nile');
const owner = opt('owner');
if (!TronWeb.isAddress(owner ?? '') || owner.startsWith('41')) fail('--owner must be a base58 TRON address');
if (owner === base.policy.treasury) fail('owner must differ from treasury');
const units = (name) => {
  const v = opt(name);
  if (!/^[1-9][0-9]{0,30}$/.test(v ?? '')) fail(`--${name} must be a positive integer in base units`);
  return v;
};
const seconds = (name) => {
  const ms = Date.parse(opt(name) ?? '');
  if (!Number.isFinite(ms)) fail(`--${name} must be an ISO UTC time`);
  return Math.floor(ms / 1000);
};
const factory = opt('factory') ?? base.factory;
if (!TronWeb.isAddress(factory) || factory.startsWith('41')) fail('--factory must be a base58 TRON address');
const maxPerOperation = units('max-per-op');
const maxPerDay = units('max-per-day');
const lifetimeBudget = units('lifetime');
const expiration = seconds('expiration');
const activationDeadline = seconds('activation-deadline');
const now = Math.floor(Date.now() / 1000);
if (!(BigInt(maxPerOperation) <= BigInt(maxPerDay) && BigInt(maxPerDay) <= BigInt(lifetimeBudget))) fail('Need max-per-op <= max-per-day <= lifetime');
if (!(now < activationDeadline && activationDeadline < expiration)) fail('Need now < activation-deadline < expiration');

const config = {
  chainId: base.chainId,
  networkId: base.networkId,
  deployer: base.deployer,
  factory,
  permit2: base.permit2,
  feeLimit: base.feeLimit,
  executeAmount: maxPerOperation,
  policy: {
    owner,
    token: base.policy.token,
    treasury: base.policy.treasury,
    operator: base.policy.operator,
    maxPerOperation,
    maxPerDay,
    lifetimeBudget,
    validAfter: String(now - 60),
    expiration: String(expiration),
    activationDeadline: String(activationDeadline),
    policyId: '0x' + crypto.randomBytes(32).toString('hex'),
  },
};
fs.writeFileSync(outFile, JSON.stringify(config, null, 2) + '\n');
console.log(`Wrote ${outFile}`);
console.log(JSON.stringify(config.policy, null, 2));
