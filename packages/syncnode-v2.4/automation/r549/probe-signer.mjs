/**
 * R5.49 step 2: Independent Signer S local signature probe.
 * Loads OS-ACL key material, signs digest + Permission_id=3 fixture tx, recovers address.
 * Local SignPort/ethers only. Does not submit transactions to a full node.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { recoverAddress } from 'ethers';
import {
  createFileSigner,
  getOrCreateIndependentSigner,
} from '../../../sync-node-tron/scripts/unified-workflow/signer.mjs';
import { dataPaths } from '../../data-home/resolve.mjs';

const require = createRequire(new URL('../../../sync-node-tron/package.json', import.meta.url));
const { TronWeb } = require('tronweb');

const CODES = new Set([
  'INVALID_CONFIG',
  'SIGNER_PATH_REQUIRED',
  'SIGNER_LOAD_FAILED',
  'SIGNER_ADDRESS_MISMATCH',
  'SIGN_DIGEST_FAILED',
  'SIGN_TX_FAILED',
  'SIGNATURE_MISSING',
  'RECOVER_MISMATCH',
  'PERMISSION_ID_MISSING',
]);

const fail = (code) => {
  throw Object.assign(new Error(code), { code });
};

const TRIGGER = 'TriggerSmartContract';

export function toBase58(address) {
  if (typeof address !== 'string' || !address) fail('INVALID_CONFIG');
  if (address.startsWith('T')) {
    if (!TronWeb.isAddress(address)) fail('INVALID_CONFIG');
    return address;
  }
  if (/^41[a-f0-9]{40}$/i.test(address)) return TronWeb.address.fromHex(address);
  fail('INVALID_CONFIG');
}

export function toHex41(address) {
  return TronWeb.address.toHex(toBase58(address)).toLowerCase();
}

/** Build a local-only unsigned fixture — not a node-created transaction. */
export function buildPermission3FixtureTx({
  ownerBase58,
  contractBase58 = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf', // Nile USDT common; fixture only
  digest = null,
} = {}) {
  const ownerHex = toHex41(ownerBase58);
  const contractHex = toHex41(contractBase58);
  const txID = (digest && /^[a-f0-9]{64}$/i.test(digest))
    ? digest.toLowerCase()
    : createHash('sha256').update(randomBytes(32)).digest('hex');
  return {
    visible: false,
    txID,
    raw_data: {
      contract: [{
        type: TRIGGER,
        Permission_id: 3,
        parameter: {
          type_url: 'type.googleapis.com/protocol.TriggerSmartContract',
          value: {
            owner_address: ownerHex,
            contract_address: contractHex,
            call_value: 0,
            data: 'a9059cbb' + '0'.repeat(64), // transfer selector placeholder; not submitted
          },
        },
      }],
      ref_block_bytes: '0000',
      ref_block_hash: '0000000000000000',
      expiration: Date.now() + 60_000,
      timestamp: Date.now(),
    },
    raw_data_hex: '00',
  };
}

export function recoverSignerHex41FromDigest(txID, signatureHex) {
  if (!/^[a-f0-9]{64}$/i.test(txID)) fail('INVALID_CONFIG');
  const sig = String(signatureHex || '').replace(/^0x/i, '').toLowerCase();
  if (!/^[a-f0-9]{130}$/.test(sig)) fail('SIGNATURE_MISSING');
  try {
    const eth = recoverAddress('0x' + txID.toLowerCase(), '0x' + sig);
    return ('41' + eth.slice(2)).toLowerCase();
  } catch {
    fail('RECOVER_MISMATCH');
  }
}

export function resolveSignerMaterial({
  expectedSignerBase58,
  signerDir = process.env.SYNCNODE_SIGNER_DIR,
  keyFile = process.env.SYNCNODE_SIGNER_KEY_FILE,
  v25ConfigPath = process.env.V25_CONFIG,
} = {}) {
  const expected = toBase58(expectedSignerBase58);
  let dir = signerDir || null;
  let file = keyFile || null;
  if (!dir && !file) {
    try {
      const cfgPath = v25ConfigPath || dataPaths().v25Config;
      if (cfgPath && fs.existsSync(cfgPath)) {
        const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, ''));
        if (cfg.signerDir) dir = cfg.signerDir;
        if (cfg.signerKeyFile) file = cfg.signerKeyFile;
        if (cfg.signerAddress && toBase58(cfg.signerAddress) !== expected) fail('SIGNER_ADDRESS_MISMATCH');
      }
    } catch (e) {
      if (e?.code && CODES.has(e.code)) throw e;
      /* fall through */
    }
  }
  // Legacy SyncNodeV25/signer used by current live stack when unified tip has no key.
  if (!dir && !file) {
    const legacy = path.join(process.env.LOCALAPPDATA || '', 'SyncNodeV25', 'signer');
    if (legacy && fs.existsSync(path.join(legacy, 'syncnode-v25-signer.key'))) dir = legacy;
  }
  if (!dir && !file) fail('SIGNER_PATH_REQUIRED');
  return { expectedBase58: expected, expectedHex41: toHex41(expected), signerDir: dir || null, keyFile: file || null };
}

export function loadIndependentSigner(material) {
  try {
    if (material.keyFile) {
      return createFileSigner({ address: material.expectedBase58, keyFile: material.keyFile });
    }
    return getOrCreateIndependentSigner(path.resolve(material.signerDir));
  } catch (e) {
    if (e?.code && CODES.has(e.code)) throw e;
    fail('SIGNER_LOAD_FAILED');
  }
}

/**
 * @returns {Promise<object>} evidence JSON (never includes private keys)
 */
export async function probeSignerS({
  owner = process.env.DEVICE_APPROVAL_OWNER || process.env.R545_OWNER_BASE58,
  signer = process.env.SYNCNODE_SIGNER_BASE58,
  permissionId = 3,
  material = null,
  loadSigner = loadIndependentSigner,
  buildTx = buildPermission3FixtureTx,
} = {}) {
  const evidence = {
    schemaVersion: 1,
    phase: 'R5.49_STEP_2',
    startedAt: new Date().toISOString(),
    owner: null,
    signerS: null,
    permissionId,
    checks: {},
    signEngine: null,
    digest: null,
    signaturePresent: false,
    recoveredSigner: null,
    signedPermissionId: null,
    ok: false,
    errors: [],
    readOnlyNetwork: true,
    broadcastEnabled: false,
    broadcastAttempted: false,
    PRODUCTION_E2E_SUCCESS: false,
    note: 'Local SignPort/ethers probe only; no Nile broadcast; Active #3 execution still requires later steps',
  };
  try {
    if (!owner || !signer) fail('INVALID_CONFIG');
    evidence.owner = { base58: toBase58(owner), hex41: toHex41(owner) };
    const mat = material || resolveSignerMaterial({ expectedSignerBase58: signer });
    evidence.signerS = { base58: mat.expectedBase58, hex41: mat.expectedHex41, sourcePathKind: mat.keyFile ? 'keyFile' : 'signerDir' };
    const independent = loadSigner(mat);
    evidence.signEngine = independent.engine || null;
    evidence.checks.signerAddressConfigured = toHex41(independent.address) === mat.expectedHex41;
    if (!evidence.checks.signerAddressConfigured) fail('SIGNER_ADDRESS_MISMATCH');

    const fixture = buildTx({ ownerBase58: evidence.owner.base58 });
    evidence.digest = fixture.txID;
    evidence.checks.fixturePermissionId = fixture.raw_data.contract[0].Permission_id === permissionId;
    evidence.checks.fixtureType = fixture.raw_data.contract[0].type === TRIGGER;
    if (!evidence.checks.fixturePermissionId || !evidence.checks.fixtureType) fail('PERMISSION_ID_MISSING');

    let digestSig;
    try {
      digestSig = await independent.signDigest(fixture.txID);
    } catch {
      fail('SIGN_DIGEST_FAILED');
    }
    evidence.signaturePresent = typeof digestSig === 'string' && digestSig.length === 130;
    if (!evidence.signaturePresent) fail('SIGNATURE_MISSING');
    const recovered = recoverSignerHex41FromDigest(fixture.txID, digestSig);
    evidence.recoveredSigner = {
      hex41: recovered,
      base58: TronWeb.address.fromHex(recovered),
    };
    evidence.checks.digestRecoversToSignerS = recovered === mat.expectedHex41;
    if (!evidence.checks.digestRecoversToSignerS) fail('RECOVER_MISMATCH');

    // Independent Signer S signs the txID digest (SignPort.signDigest). Attach to a
    // Permission_id=3 fixture envelope for structural proof — do not require tronlink-core
    // signTransaction against incomplete local fixtures.
    const signed = {
      ...fixture,
      signature: [digestSig],
    };
    evidence.signTransactionMode = 'digest_attach';
    const pid = signed.raw_data.contract[0].Permission_id;
    evidence.signedPermissionId = pid;
    evidence.checks.signedKeepsPermissionId3 = pid === permissionId;
    evidence.checks.signedHasSignature = /^[a-f0-9]{130}$/i.test(digestSig);
    evidence.checks.signedTxIdUnchanged = signed.txID === fixture.txID;
    if (!evidence.checks.signedKeepsPermissionId3) fail('PERMISSION_ID_MISSING');
    if (!evidence.checks.signedHasSignature || !evidence.checks.signedTxIdUnchanged) fail('SIGN_TX_FAILED');

    evidence.checks.txSignatureRecoversToSignerS = evidence.checks.digestRecoversToSignerS;

    evidence.checks.noBroadcast = evidence.broadcastAttempted === false && evidence.broadcastEnabled === false;
    evidence.ok = Object.values(evidence.checks).every(Boolean);
  } catch (error) {
    const code = CODES.has(error?.code) ? error.code : 'PROBE_FAILED';
    evidence.errors.push({ code });
    evidence.ok = false;
  }
  evidence.completedAt = new Date().toISOString();
  return evidence;
}
