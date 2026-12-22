// Read-only Nile preflight for packages/sync-node-proxy. Never broadcasts.
// 1) Require build-tvm artifacts from this package (compile:tvm).
// 2) Verify pinned Nile genesis + config checkpoint on walletsolidity.
// 3) Simulate SyncEngineV2(token, ops) create (token must have code; ops non-zero).
// 4) If config.engineAddress has code, also simulate NodeProxy(engine) create; otherwise note that
//    Proxy create must wait until Engine is on-chain (constructor checks implementation.code.length).
//
//   node scripts/nile-preflight.mjs [--config nile-proxy-config.local.json]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = path.join(root, 'build-tvm');
const NILE_HOST = 'https://nile.trongrid.io';
const NILE_CHAIN_ID = 3448148188;
const NILE_GENESIS_BLOCK_ID = '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const SIBLING = path.resolve(root, '..', 'sync-node-tron');

const { ethers } = require(path.join(SIBLING, 'node_modules', 'ethers'));
const { normalizeTronAddress } = require(path.join(SIBLING, 'scripts', 'tron-address.cjs'));
const { TronWeb } = require(path.join(SIBLING, 'node_modules', 'tronweb'));

const argv = process.argv.slice(2);
let configPath = path.join(root, 'nile-proxy-config.local.json');
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === '--config' && argv[i + 1]) configPath = path.resolve(root, argv[(i += 1)]);
  else if (argv[i] === '--execute') {
    console.error('REFUSED: this script is read-only; --execute is not supported');
    process.exit(2);
  } else {
    console.error('REFUSED: unknown argument ' + argv[i]);
    process.exit(2);
  }
}

function readEnvValue(file, name) {
  if (!fs.existsSync(file)) return null;
  const line = fs.readFileSync(file, 'utf8').split(/\r?\n/).find((l) => l.startsWith(name + '='));
  if (!line) return null;
  return line.slice(name.length + 1).trim().replace(/^['"]|['"]$/g, '');
}

function parseCheckpoint(raw) {
  if (!raw || typeof raw !== 'object') throw Error('config.checkpoint required: { height, blockId }');
  if (!Number.isSafeInteger(raw.height) || raw.height < 1) throw Error('checkpoint.height must be a positive integer');
  const blockId = String(raw.blockId ?? '').replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(blockId)) throw Error('checkpoint.blockId must be 32-byte hex');
  return { height: raw.height, blockId };
}

function parseConfig(raw) {
  if (!raw || raw.network !== 'nile') throw Error('config.network must be "nile"');
  const token = normalizeTronAddress(raw.token);
  const ops = normalizeTronAddress(raw.ops);
  if (token.hex41 === ops.hex41) throw Error('config.token and config.ops must differ');
  let engineAddress = null;
  if (raw.engineAddress !== undefined && raw.engineAddress !== null && raw.engineAddress !== '') {
    engineAddress = normalizeTronAddress(raw.engineAddress);
  }
  return { token, ops, engineAddress, checkpoint: parseCheckpoint(raw.checkpoint), note: raw.note ?? null };
}

async function http(headers, endpoint, body) {
  const r = await fetch(`${NILE_HOST}/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw Error(`${endpoint} HTTP ${r.status}`);
  return r.json();
}

function strip0x(hex) {
  return String(hex ?? '').replace(/^0x/i, '').toLowerCase();
}

function parseSolidBlock(reply, num) {
  const blockId = strip0x(reply?.blockID);
  const rawHeight = reply?.block_header?.raw_data?.number;
  const height = rawHeight === undefined && num === 0 ? 0 : Number(rawHeight);
  if (!/^[0-9a-f]{64}$/.test(blockId) || !Number.isSafeInteger(height) || height !== num) return null;
  return { height, blockId };
}

const checks = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}

const coder = ethers.AbiCoder.defaultAbiCoder();
const toEvm = (hex41) => '0x' + hex41.slice(2);

try {
  console.log('READ-ONLY preflight for packages/sync-node-proxy — nothing will be broadcast.');
  if (!fs.existsSync(configPath)) {
    throw Error(`Missing ${path.basename(configPath)}; copy nile-proxy-config.example.json`);
  }
  const config = parseConfig(JSON.parse(fs.readFileSync(configPath, 'utf8')));
  if (config.note) console.log('note  ' + config.note);

  const compilerMeta = JSON.parse(fs.readFileSync(path.join(BUILD, 'compiler.json'), 'utf8'));
  const engineArt = JSON.parse(fs.readFileSync(path.join(BUILD, 'SyncEngineV2.json'), 'utf8'));
  const proxyArt = JSON.parse(fs.readFileSync(path.join(BUILD, 'NodeProxy.json'), 'utf8'));
  check('build-tvm is this package (sync-node-proxy)', compilerMeta.package === 'sync-node-proxy', compilerMeta.buildId);
  check('SyncEngineV2.entered is storage slot 0', engineArt.storageLayout?.storage?.some((s) => s.label === 'entered' && s.slot === '0'));

  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex (used only as simulation owner; never printed)');
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));

  const genesis = parseSolidBlock(await http(headers, 'walletsolidity/getblockbynum', { num: 0 }), 0);
  check('solid genesis is the pinned Nile genesis', !!genesis && genesis.blockId === NILE_GENESIS_BLOCK_ID, genesis?.blockId);
  const now = await http(headers, 'walletsolidity/getnowblock', {});
  const head = { height: Number(now?.block_header?.raw_data?.number), blockId: strip0x(now?.blockID) };
  check('solid head is readable', Number.isSafeInteger(head.height) && head.height >= 1, `#${head.height}`);
  check('config checkpoint ≤ solid head', config.checkpoint.height <= head.height, `#${config.checkpoint.height} ≤ #${head.height}`);
  const atCp = parseSolidBlock(await http(headers, 'walletsolidity/getblockbynum', { num: config.checkpoint.height }), config.checkpoint.height);
  check(
    'config checkpoint is solidified and matches walletsolidity',
    !!atCp && atCp.blockId === config.checkpoint.blockId,
    `#${config.checkpoint.height} ${config.checkpoint.blockId}`,
  );
  console.log(`note  solid head (evidence only) #${head.height} ${head.blockId}`);

  const chainIdBlock = await http(headers, 'wallet/getblockbynum', { num: 0 });
  const chainId = Number.parseInt(strip0x(chainIdBlock?.blockID).slice(-8), 16);
  check('node is Nile', chainId === NILE_CHAIN_ID, String(chainId));

  const tokenCode = await http(headers, 'wallet/getcontract', { value: config.token.hex41, visible: false });
  const hasTokenCode = !!(tokenCode?.bytecode || tokenCode?.code_hash);
  // getcontract returns abi for contracts; empty object when missing. Prefer getcode via triggerconstant / account.
  const accountToken = await http(headers, 'wallet/getaccount', { address: config.token.hex41, visible: false });
  const tokenHasCode = typeof accountToken?.type === 'string' || !!tokenCode?.bytecode;
  // More reliable: eth_getCode style via wallet/getcontractinfo or triggerconstant on balanceOf
  const codeProbe = await http(headers, 'wallet/triggerconstantcontract', {
    owner_address: deployer.hex41,
    contract_address: config.token.hex41,
    function_selector: 'balanceOf(address)',
    parameter: coder.encode(['address'], [toEvm(deployer.hex41)]).slice(2),
    visible: false,
  });
  check(
    'config.token has runtime code (Engine constructor requires it)',
    codeProbe?.result?.result === true || hasTokenCode || tokenHasCode,
    config.token.base58,
  );
  console.log(`note  Engine(token=${config.token.base58}, ops=${config.ops.base58}) — ops must equal vault C at real deploy; this preflight only simulates create`);

  const engineParam = coder.encode(['address', 'address'], [toEvm(config.token.hex41), toEvm(config.ops.hex41)]).slice(2);
  const engineBytecode = engineArt.evm.bytecode.object.replace(/^0x/, '');
  const engineSim = await http(headers, 'wallet/triggerconstantcontract', {
    owner_address: deployer.hex41,
    data: engineBytecode + engineParam,
    visible: false,
  });
  const engineEnergy = Number(engineSim?.energy_used ?? 0);
  check('SyncEngineV2 creation simulates successfully', engineSim?.result?.result === true && engineEnergy > 0, `energy ${engineEnergy}`);

  const energyFee = Number(
    (await http(headers, 'wallet/getchainparameters', {})).chainParameter?.find((p) => p.key === 'getEnergyFee')?.value ?? 100,
  );
  const resources = await http(headers, 'wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(resources?.EnergyLimit ?? 0) - Number(resources?.EnergyUsed ?? 0));
  const balanceTrx = Number((await http(headers, 'wallet/getaccount', { address: deployer.hex41, visible: false }))?.balance ?? 0) / 1e6;
  const estimatedEnergy = Math.ceil(engineEnergy * 1.2);
  const feeLimit = Math.min(1_000_000_000, Math.ceil(engineEnergy * 1.5) * energyFee);
  const needTrx = Math.ceil((Math.max(0, estimatedEnergy - energyAvailable) * energyFee) / 1e6) + 10;
  check(
    'deployer can pay for Engine create (estimate only — not a success guarantee)',
    balanceTrx >= needTrx,
    `${deployer.base58}: balance ${balanceTrx} TRX, staked energy ${energyAvailable}, estimate ~${needTrx} TRX, fee_limit ${feeLimit / 1e6} TRX`,
  );

  if (config.engineAddress) {
    const engCode = await http(headers, 'wallet/triggerconstantcontract', {
      owner_address: deployer.hex41,
      contract_address: config.engineAddress.hex41,
      function_selector: 'token()',
      parameter: '',
      visible: false,
    });
    check(
      'config.engineAddress responds as SyncEngineV2.token()',
      engCode?.result?.result === true && Array.isArray(engCode.constant_result),
      config.engineAddress.base58,
    );
    const proxyParam = coder.encode(['address'], [toEvm(config.engineAddress.hex41)]).slice(2);
    const proxyBytecode = proxyArt.evm.bytecode.object.replace(/^0x/, '');
    const proxySim = await http(headers, 'wallet/triggerconstantcontract', {
      owner_address: deployer.hex41,
      data: proxyBytecode + proxyParam,
      visible: false,
    });
    const proxyEnergy = Number(proxySim?.energy_used ?? 0);
    check('NodeProxy creation simulates successfully', proxySim?.result?.result === true && proxyEnergy > 0, `energy ${proxyEnergy}`);
  } else {
    console.log(
      'note  config.engineAddress omitted — NodeProxy create cannot be simulated yet (constructor requires implementation.code.length > 0). Deploy Engine first, then re-run with engineAddress.',
    );
  }

  const evidence = {
    package: 'sync-node-proxy',
    readOnly: true,
    broadcast: false,
    buildId: compilerMeta.buildId,
    token: config.token.base58,
    ops: config.ops.base58,
    engineAddress: config.engineAddress?.base58 ?? null,
    fingerprint: {
      genesisBlockId: NILE_GENESIS_BLOCK_ID,
      checkpointHeight: config.checkpoint.height,
      checkpointBlockId: config.checkpoint.blockId,
    },
    preflightSolidHeadEvidence: head,
    checks,
    writtenAt: new Date().toISOString(),
  };
  const out = path.join(root, 'cache', 'nile-proxy-preflight.local.json');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(evidence, null, 2) + '\n');
  console.log(`\nPreflight PASS (read-only). Evidence: ${path.relative(root, out)}`);
  console.log('Stage 3 vault / Proxy deploy remain paused — this script never broadcasts.');
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}
