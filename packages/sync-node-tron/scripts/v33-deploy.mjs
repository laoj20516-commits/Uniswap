// SyncNode V3.3 vault deployment helpers: config parsing, constructor encoding, network fingerprint
// resolution, and the on-chain checks that must pass after a Nile create. Pure enough to unit-test
// offline; the CLI in nile-deploy-v33-vault.mjs owns Nile RPC, the deployer key and broadcast.
import { createRequire } from 'node:module';
import { TRANSFER_TOKENS } from './msig-core.mjs';
import {
  deploymentDomainOf,
  evmOf,
  isUnits,
  normalizeHex41,
  parseUnits,
  unitsString,
} from './v33-core.mjs';
import { NILE_GENESIS_BLOCK_ID, parseCheckpoint } from './v33-network.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const coder = ethers.AbiCoder.defaultAbiCoder();
const NILE_USDT = TRANSFER_TOKENS.nile.find((t) => t.symbol === 'USDT');

export const VAULT_CTOR_TYPES = Object.freeze(['address', 'address[3]', 'address', 'bytes32', 'uint256', 'uint256']);

/** Nile USDT catalog entry (decimals verified on-chain separately before deploy). */
export const V33_NILE_USDT = Object.freeze({ ...NILE_USDT });

export const TEST_USDT_CONTRACT = 'SyncNodeNileTestUSDT';
export const TEST_USDT_SYMBOL = 'TEST-USDT';
export const TEST_USDT_DECIMALS = 6;

/**
 * Canonical Nile TEST-USDT from stage-1 (the surviving manifest). Vault preflight must pin this full
 * address + deployment txID so a duplicate contract / wrong manifest cannot be selected by accident.
 * The earlier concurrent duplicate (TNCf… / bc4d5f36…) must never be referenced here.
 */
export const NILE_V33_CANONICAL_TEST_USDT = Object.freeze({
  base58: 'TLrEEZf1qREkHEBptrHrneb7RMRDGNzUFU',
  hex41: '41775780427085f169254eb44004d67fe937fcdbd0',
  deploymentTxID: 'd7359b006c6539e0346c8deca392af483c949a6a25d31316fd561a9a9dd5a6f9',
});

/**
 * Config for deploying the Nile TEST token: who receives the initial supply and how much (6-decimal units), and the
 * stable checkpoint the network must match before anything is built or signed.
 */
export function parseTestTokenConfig(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('test token config must be an object');
  if (raw.network !== 'nile') throw Error('test token config.network must be "nile"');
  const holderHex41 = normalizeHex41(raw.initialHolder);
  if (!holderHex41) throw Error('test token config.initialHolder is not a TRON address');
  const initialSupply = parseUnits(typeof raw.initialSupply === 'string' ? raw.initialSupply : '');
  if (initialSupply === null || initialSupply === 0n) throw Error('test token config.initialSupply must be a positive decimal string');
  return {
    network: 'nile',
    initialHolder: { hex41: holderHex41, base58: normalizeTronAddress(holderHex41).base58 },
    initialSupply,
    checkpoint: parseCheckpoint(raw.checkpoint, 'test token config.checkpoint'),
  };
}

export function encodeTestTokenConstructor({ initialHolderHex41, initialSupply }) {
  if (!isUnits(initialSupply) || initialSupply === 0n) throw Error('initialSupply must be a positive uint256');
  return coder.encode(['address', 'uint256'], [evmOf(initialHolderHex41), initialSupply]).slice(2);
}

/**
 * Token of a vault config that names a TEST token manifest instead of a raw address. The manifest must be the
 * Nile TEST-USDT deployment written by nile-deploy-v33-test-usdt.mjs; anything else is refused.
 */
export function tokenFromTestManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') throw Error('test token manifest must be an object');
  if (manifest.network !== 'nile') throw Error('test token manifest is not for nile');
  if (manifest.testToken !== true || manifest.notRealUsdt !== true) throw Error('manifest is not marked as a TEST token (testToken / notRealUsdt)');
  if (manifest.contract !== TEST_USDT_CONTRACT || manifest.symbol !== TEST_USDT_SYMBOL) throw Error('manifest is not a SyncNodeNileTestUSDT deployment');
  if (manifest.decimals !== TEST_USDT_DECIMALS) throw Error('test token manifest decimals must be 6');
  if (manifest.fingerprint?.genesisBlockId !== NILE_GENESIS_BLOCK_ID) throw Error('test token manifest was not deployed on the pinned Nile genesis');
  if (manifest.solidReceipt?.txID !== manifest.deployment?.txID || !Number.isSafeInteger(manifest.solidReceipt?.blockNumber)) {
    throw Error('test token manifest has no solidified deployment receipt');
  }
  const hex41 = normalizeHex41(manifest?.hex41?.token);
  if (!hex41) throw Error('test token manifest has no token address');
  const runtimeHash = String(manifest.runtimeHashes?.token ?? '');
  if (!/^0x[0-9a-f]{64}$/i.test(runtimeHash)) throw Error('test token manifest.runtimeHashes.token missing');
  return {
    hex41,
    base58: normalizeTronAddress(hex41).base58,
    decimals: TEST_USDT_DECIMALS,
    isTestToken: true,
    deploymentTxID: String(manifest.deployment.txID).toLowerCase(),
    solidBlockNumber: manifest.solidReceipt.blockNumber,
    runtimeHash: runtimeHash.toLowerCase(),
  };
}

/**
 * Config pin for the TEST token the vault is allowed to use. Required whenever `tokenManifest` is set so a
 * swapped or duplicate manifest cannot silently change the vault's immutable token.
 */
export function parseExpectedTestToken(raw, label = 'config.expectedTestToken') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error(`${label} is required: { base58, deploymentTxID }`);
  const hex41 = normalizeHex41(raw.base58 ?? raw.hex41);
  if (!hex41) throw Error(`${label}.base58 is not a TRON address`);
  const deploymentTxID = String(raw.deploymentTxID ?? '').replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(deploymentTxID)) throw Error(`${label}.deploymentTxID must be 32-byte hex`);
  return { hex41, base58: normalizeTronAddress(hex41).base58, deploymentTxID };
}

/** Refuses a manifest whose address / deploy tx / runtime hash does not match the config pin. */
export function assertTestManifestMatchesExpected(manifest, expected) {
  const token = tokenFromTestManifest(manifest);
  const pin = parseExpectedTestToken(expected);
  if (token.base58 !== pin.base58 || token.hex41 !== pin.hex41) {
    throw Error(`test token manifest address ${token.base58} ≠ expectedTestToken ${pin.base58}`);
  }
  if (token.deploymentTxID !== pin.deploymentTxID) {
    throw Error(`test token manifest deployment txID ${token.deploymentTxID} ≠ expected ${pin.deploymentTxID}`);
  }
  if (String(manifest.solidReceipt.txID).toLowerCase() !== pin.deploymentTxID) {
    throw Error('test token manifest solidReceipt.txID ≠ expectedTestToken.deploymentTxID');
  }
  if (String(manifest.base58?.token) !== pin.base58) {
    throw Error(`test token manifest.base58.token ${manifest.base58?.token} ≠ expected ${pin.base58}`);
  }
  return token;
}

/**
 * Validates a vault deploy config. Amounts are canonical decimal strings. `checkpoint` is required:
 * the deployment domain must pin a stable solid block, never an ephemeral solid head chosen at send time.
 * Exactly one of `token` (address) or `tokenManifest` (file name, resolved by the caller into `testToken`).
 */
export function parseVaultConfig(raw, { testToken = null } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('config must be an object');
  if (raw.network !== 'nile') throw Error('config.network must be "nile"');
  const hasToken = raw.token !== undefined;
  const hasManifest = raw.tokenManifest !== undefined;
  if (hasToken === hasManifest) throw Error('config needs exactly one of token or tokenManifest');
  if (hasManifest && !testToken) throw Error('config.tokenManifest was not resolved; pass the manifest token');
  if (hasToken && testToken) throw Error('testToken given for a config with a raw token address');
  if (!Array.isArray(raw.owners) || raw.owners.length !== 3) throw Error('config.owners must be exactly 3 addresses');
  const owners = raw.owners.map((a, i) => {
    const hex41 = normalizeHex41(a);
    if (!hex41) throw Error(`config.owners[${i}] is not a TRON address`);
    return { hex41, base58: normalizeTronAddress(hex41).base58 };
  });
  if (new Set(owners.map((o) => o.hex41)).size !== 3) throw Error('config.owners must be three distinct addresses');
  const operatorHex41 = normalizeHex41(raw.operator);
  if (!operatorHex41) throw Error('config.operator is not a TRON address');
  if (owners.some((o) => o.hex41 === operatorHex41)) throw Error('config.operator must not be an owner');
  const tokenHex41 = testToken ? testToken.hex41 : normalizeHex41(raw.token);
  if (!tokenHex41) throw Error('config.token is not a TRON address');
  if (owners.some((o) => o.hex41 === tokenHex41) || tokenHex41 === operatorHex41) {
    throw Error('config.token must not be an owner or the operator');
  }
  const virtualHex41 = normalizeHex41(raw.virtualAddress);
  if (!virtualHex41) throw Error('config.virtualAddress is not a TRON address');
  if (virtualHex41 === tokenHex41) throw Error('config.virtualAddress must not be the token');
  if (virtualHex41 === operatorHex41) throw Error('config.virtualAddress must not be the operator');
  const decimals = testToken ? testToken.decimals : raw.tokenDecimals === undefined ? 6 : raw.tokenDecimals;
  if (!Number.isSafeInteger(decimals) || decimals < 0 || decimals > 36) throw Error('config.tokenDecimals must be an integer 0..36');
  const maxBatchItems = Number(raw.maxBatchItems);
  if (!Number.isSafeInteger(maxBatchItems) || maxBatchItems < 1) throw Error('config.maxBatchItems must be a positive integer');
  const maxBatchTotal = parseUnits(typeof raw.maxBatchTotal === 'string' ? raw.maxBatchTotal : '');
  if (maxBatchTotal === null || maxBatchTotal === 0n) throw Error('config.maxBatchTotal must be a positive decimal string');
  const checkpoint = parseCheckpoint(raw.checkpoint);
  return {
    network: 'nile',
    owners,
    virtualAddress: { hex41: virtualHex41, base58: normalizeTronAddress(virtualHex41).base58 },
    /** True when V is also seated as one of the three owners (optional; K1+K2 can still operate). */
    virtualIsOwner: owners.some((o) => o.hex41 === virtualHex41),
    operator: { hex41: operatorHex41, base58: normalizeTronAddress(operatorHex41).base58 },
    token: {
      hex41: tokenHex41,
      base58: normalizeTronAddress(tokenHex41).base58,
      decimals,
      isTestToken: !!testToken,
    },
    maxBatchItems,
    maxBatchTotal,
    checkpoint,
  };
}

/**
 * Decodes the constructor `parameter` actually about to be sent and lists every field that differs from the config
 * and domain (empty array = matches). Guards against encoding the wrong values into an immutable deployment.
 */
export function vaultConstructorProblems(parameter, { config, deploymentDomain }) {
  let d;
  try {
    d = coder.decode(VAULT_CTOR_TYPES, '0x' + String(parameter).replace(/^0x/i, ''));
  } catch {
    return ['parameter does not decode as the vault constructor'];
  }
  const problems = [];
  if (d[0].toLowerCase() !== evmOf(config.token.hex41)) problems.push('token');
  config.owners.forEach((o, i) => {
    if (d[1][i].toLowerCase() !== evmOf(o.hex41)) problems.push(`owners[${i}]`);
  });
  if (d[2].toLowerCase() !== evmOf(config.virtualAddress.hex41)) problems.push('virtualAddress');
  if (d[3] !== deploymentDomain) problems.push('deploymentDomain');
  if (d[4] !== BigInt(config.maxBatchItems)) problems.push('maxBatchItems');
  if (d[5] !== config.maxBatchTotal) problems.push('maxBatchTotal');
  return problems;
}

/** ABI-encoded constructor args (no 0x) for wallet/deploycontract `parameter`. */
export function encodeVaultConstructor({ tokenHex41, ownersHex41, virtualAddressHex41, deploymentDomain, maxBatchItems, maxBatchTotal }) {
  if (!Array.isArray(ownersHex41) || ownersHex41.length !== 3) throw Error('ownersHex41 must be length 3');
  if (!isUnits(maxBatchTotal) || maxBatchTotal === 0n) throw Error('maxBatchTotal must be a positive uint256');
  if (!Number.isSafeInteger(maxBatchItems) || maxBatchItems < 1) throw Error('maxBatchItems must be a positive integer');
  if (typeof deploymentDomain !== 'string' || !/^0x[0-9a-f]{64}$/.test(deploymentDomain) || deploymentDomain === ethers.ZeroHash) {
    throw Error('deploymentDomain must be a non-zero lowercase 0x bytes32');
  }
  return coder
    .encode(VAULT_CTOR_TYPES, [
      evmOf(tokenHex41),
      ownersHex41.map((h) => evmOf(h)),
      evmOf(virtualAddressHex41),
      deploymentDomain,
      BigInt(maxBatchItems),
      maxBatchTotal,
    ])
    .slice(2);
}

/**
 * Resolves the deployment domain from genesis + the config's stable checkpoint only.
 * `solidHead` is accepted solely so callers can compare / log preflight evidence; it never enters the domain.
 */
export function resolveDeploymentDomain({ network, genesisBlockId, checkpoint, solidHead: _solidHead }) {
  if (!checkpoint || !Number.isSafeInteger(checkpoint.height) || checkpoint.height < 0) throw Error('checkpoint height missing');
  const blockId = String(checkpoint.blockId ?? '').replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(blockId)) throw Error('checkpoint blockId missing');
  const genesis = String(genesisBlockId ?? '').replace(/^0x/i, '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(genesis)) throw Error('genesisBlockId missing');
  const deploymentDomain = deploymentDomainOf({
    network,
    genesisBlockId: genesis,
    checkpointHeight: checkpoint.height,
    checkpointBlockId: blockId,
  });
  return {
    genesisBlockId: genesis,
    checkpointHeight: checkpoint.height,
    checkpointBlockId: blockId,
    deploymentDomain,
  };
}

/**
 * Interprets TRC20 transfer/transferFrom returndata the same way the vault's `_callToken` does.
 * Returns 'ok' | 'empty' | 'false' | 'malformed' | 'revert'.
 */
export function classifyTokenReturn(constantResultHex, callOk) {
  if (!callOk) return 'revert';
  const hex = String(constantResultHex ?? '').replace(/^0x/i, '').toLowerCase();
  if (hex.length === 0) return 'empty';
  if (hex.length !== 64) return 'malformed';
  if (!/^[0-9a-f]+$/.test(hex)) return 'malformed';
  return BigInt('0x' + hex) === 1n ? 'ok' : 'false';
}

/**
 * Post-deploy view checks (pure predicates over already-fetched values). Returns { name, pass, detail }[].
 */
export function vaultDeployChecks({ config, fingerprint, onChain, deployerHex41 }) {
  const out = [];
  const push = (name, pass, detail = null) => {
    out.push({ name, pass, detail });
  };
  push('token matches config', String(onChain.token).toLowerCase() === evmOf(config.token.hex41), onChain.token);
  push(
    'virtualAddress matches config (declared association only — not ownership of V)',
    String(onChain.virtualAddress).toLowerCase() === evmOf(config.virtualAddress.hex41),
    onChain.virtualAddress,
  );
  push(
    'isVirtualMultisigMember matches whether V is an owner seat',
    onChain.isVirtualMultisigMember === config.virtualIsOwner,
    String(onChain.isVirtualMultisigMember),
  );
  push('deploymentDomain matches fingerprint', String(onChain.deploymentDomain).toLowerCase() === fingerprint.deploymentDomain, onChain.deploymentDomain);
  push('maxBatchItems matches config', Number(onChain.maxBatchItems) === config.maxBatchItems, String(onChain.maxBatchItems));
  push('maxBatchTotal matches config', BigInt(onChain.maxBatchTotal) === config.maxBatchTotal, unitsString(BigInt(onChain.maxBatchTotal)));
  push('governanceEpoch starts at 0', BigInt(onChain.governanceEpoch) === 0n, String(onChain.governanceEpoch));
  push('vault is not paused', onChain.paused === false, String(onChain.paused));
  for (let i = 0; i < 3; i += 1) {
    const want = evmOf(config.owners[i].hex41);
    push(`owners(${i}) is config owner ${i + 1}`, String(onChain.owners[i]).toLowerCase() === want, onChain.owners[i]);
  }
  push('deployer is not an owner', !onChain.ownerFlags.deployer, deployerHex41);
  push('operator is not yet an on-chain owner', !onChain.ownerFlags.operator, config.operator.hex41);
  return out;
}

/** Reads every field vaultDeployChecks needs from an already-deployed vault via `chain.view`. */
export async function readVaultOnChain(chain, vaultHex41, iface, { deployerHex41, operatorHex41, ownersHex41 }) {
  const owners = [];
  for (let i = 0; i < 3; i += 1) owners.push(await chain.view(vaultHex41, iface, 'owners', [i]));
  const ownerFlags = {
    deployer: await chain.view(vaultHex41, iface, 'isOwner', [evmOf(deployerHex41)]),
    operator: await chain.view(vaultHex41, iface, 'isOwner', [evmOf(operatorHex41)]),
  };
  for (let i = 0; i < 3; i += 1) {
    ownerFlags[`owner${i}`] = await chain.view(vaultHex41, iface, 'isOwner', [evmOf(ownersHex41[i])]);
  }
  return {
    token: await chain.view(vaultHex41, iface, 'token'),
    virtualAddress: await chain.view(vaultHex41, iface, 'virtualAddress'),
    isVirtualMultisigMember: await chain.view(vaultHex41, iface, 'isVirtualMultisigMember'),
    deploymentDomain: await chain.view(vaultHex41, iface, 'deploymentDomain'),
    maxBatchItems: await chain.view(vaultHex41, iface, 'maxBatchItems'),
    maxBatchTotal: await chain.view(vaultHex41, iface, 'maxBatchTotal'),
    governanceEpoch: await chain.view(vaultHex41, iface, 'governanceEpoch'),
    paused: await chain.view(vaultHex41, iface, 'paused'),
    owners,
    ownerFlags,
  };
}
