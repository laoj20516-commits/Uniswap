import {primaryV11ForCreate} from './v11-passkey-registration.mjs';
// Read-only skeleton for the SyncAccount v1.1 create review draft (single primary Passkey; owner A recovers agent authorization).
// Without a deployed v11 factory and without the proved primary Passkey public key, the predicted
// address is conditional only. This script records the fixed policy shape, recovery model, and the
// fields that must be filled after the user registers credentials. Sends nothing.
//
//   node scripts/nile-account-v11-create-draft.mjs
//   node scripts/nile-account-v11-create-draft.mjs --fill cache/nile-passkey-v11-registration.json
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { BUILD_DIR, createChain, currentBuildId, NILE_HOST, root, toEvm } from './chain.mjs';
import {
  SIGNER_KIND_P256,
  encodePolicyTuples,
  p256SignerIdOf,
  predictAccountAddress,
  validateWebAuthnPolicies,
  webAuthnOriginHash,
  webAuthnPolicyInit,
  webAuthnRpIdHash,
} from './account-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const DRAFT_FILE = path.join(root, 'cache', 'nile-account-v11-create-draft.json');
const V11_MANIFEST = path.join(root, 'nile-account-v11-manifest.local.json');
const RP_ID = 'localhost';
/** Default passkey-server origin; override in the fill file if the instance uses another port. */
const DEFAULT_ORIGIN = 'http://localhost:8792';
const THRESHOLD = 1n;
const WEIGHT = 1n;
/** Hard fee_limit for the relayer's createAccountWithWebAuthn trigger; not an estimate. */
const CREATE_FEE_LIMIT_SUN = 200_000_000;

const argv = process.argv.slice(2);
let fillFile = null;
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === '--fill') fillFile = path.resolve(root, argv[++i] ?? '');
  else throw Error('Unknown argument ' + argv[i]);
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const check = (name, pass, detail = null) => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
};

function normalizePasskey(raw, label) {
  const qx = String(raw.qx ?? '').toLowerCase();
  const qy = String(raw.qy ?? '').toLowerCase();
  if (!/^0x[0-9a-f]{64}$/.test(qx) || !/^0x[0-9a-f]{64}$/.test(qy)) throw Error(`${label}: qx/qy must be bytes32 hex`);
  if (BigInt(qx) === 0n || BigInt(qy) === 0n) throw Error(`${label}: qx/qy must be non-zero`);
  const signerId = p256SignerIdOf(ethers, { qx, qy });
  if (raw.signerId && String(raw.signerId).toLowerCase() !== signerId) {
    throw Error(`${label}: signerId does not match keccak256(qx,qy)`);
  }
  return {
    role: raw.role ?? label,
    credentialId: raw.credentialId ?? null,
    qx,
    qy,
    signerId,
    weight: String(WEIGHT),
    rpId: String(raw.rpId ?? RP_ID),
    origins: raw.origins ?? [DEFAULT_ORIGIN],
  };
}

try {
  const buildId = currentBuildId();
  const factoryArt = readJson(path.join(BUILD_DIR, 'SyncAccountFactory.json'));
  const accountArt = readJson(path.join(BUILD_DIR, 'SyncAccount.json'));
  const AF = new ethers.Interface(factoryArt.abi);
  check('local build has createAccountWithWebAuthn', AF.getFunction('createAccountWithWebAuthn') !== null);
  check('local build has webAuthnPolicy', new ethers.Interface(accountArt.abi).getFunction('webAuthnPolicy') !== null);

  const previous = fs.existsSync(DRAFT_FILE) ? readJson(DRAFT_FILE) : null;
  const salt = previous?.salt && /^0x[0-9a-f]{64}$/.test(previous.salt)
    ? previous.salt
    : ethers.hexlify(ethers.randomBytes(32));

  const fill = fillFile ? readJson(fillFile) : null;
  const passkeys = fill?.passkeys
    ? primaryV11ForCreate(fill).map((p, i) => normalizePasskey(p, p.role ?? `passkey-${i}`))
    : null;

  let factory = null;
  let implementation = null;
  let predicted = null;
  let onChainPredict = null;
  let occupied = null;
  let createCalldata = null;
  let createReview = null;

  if (fs.existsSync(V11_MANIFEST)) {
    const m = readJson(V11_MANIFEST);
    factory = normalizeTronAddress(m.base58.factory);
    implementation = normalizeTronAddress(m.base58.implementation);
    check('v11 manifest buildId matches current build-tvm', m.buildId === buildId, `${m.buildId} vs ${buildId}`);
  }

  if (passkeys) {
    check('exactly one proved primary Passkey', passkeys.length === 1, String(passkeys.length));
    check('no duplicate signerId', new Set(passkeys.map((p) => p.signerId)).size === 1);
    for (const p of passkeys) {
      check(`${p.role} rpId is localhost for this acceptance`, p.rpId === RP_ID, p.rpId);
      check(`${p.role} has at least one origin`, p.origins.length >= 1);
    }
    const signers = passkeys.map((p) => [SIGNER_KIND_P256, ethers.ZeroAddress, p.qx, p.qy, WEIGHT]);
    const webAuthnPolicies = passkeys.map((p) => webAuthnPolicyInit(ethers, {
      signerId: p.signerId, rpId: p.rpId, origins: p.origins,
    }));
    validateWebAuthnPolicies(ethers, { signers, webAuthnPolicies });

    if (factory && implementation) {
      const proxyBytecode = '0x' + readJson(path.join(BUILD_DIR, 'TRC1967Proxy.json')).evm.bytecode.object.replace(/^0x/, '');
      predicted = predictAccountAddress({
        factoryHex41: factory.hex41,
        implementationHex41: implementation.hex41,
        signers,
        threshold: THRESHOLD,
        webAuthnPolicies,
        salt,
        proxyBytecode,
        ethers,
      });
      const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId });
      onChainPredict = String(await chain.view(
        factory.hex41, AF, 'predictAccountWithWebAuthn',
        [signers, THRESHOLD, encodePolicyTuples(webAuthnPolicies), salt],
      )).toLowerCase();
      check('local predict = factory.predictAccountWithWebAuthn', toEvm(predicted.hex41) === onChainPredict, predicted.base58);
      const code = await chain.runtimeCode('41' + onChainPredict.slice(2));
      occupied = !!code;
      check('predicted address has no code yet', !occupied, onChainPredict);
      createCalldata = AF.encodeFunctionData('createAccountWithWebAuthn', [
        signers, THRESHOLD, encodePolicyTuples(webAuthnPolicies), salt,
      ]);
      const decoded = AF.decodeFunctionData('createAccountWithWebAuthn', createCalldata);
      const [dSigners, dThreshold, dPolicies, dSalt] = decoded;
      check('calldata decodes to exactly one P256 signer, weight 1', dSigners.length === 1
        && Number(dSigners[0][0]) === SIGNER_KIND_P256
        && String(dSigners[0][2]).toLowerCase() === passkeys[0].qx
        && String(dSigners[0][3]).toLowerCase() === passkeys[0].qy
        && BigInt(dSigners[0][4]) === WEIGHT);
      check('calldata threshold = 1', BigInt(dThreshold) === THRESHOLD);
      check('calldata salt = draft salt', String(dSalt).toLowerCase() === salt.toLowerCase());
      check('calldata policy: signerId / rpIdHash / single origin hash', dPolicies.length === 1
        && String(dPolicies[0][0]).toLowerCase() === passkeys[0].signerId
        && String(dPolicies[0][1]).toLowerCase() === webAuthnRpIdHash(ethers, RP_ID)
        && dPolicies[0][2].length === 1
        && String(dPolicies[0][2][0]).toLowerCase() === webAuthnOriginHash(ethers, DEFAULT_ORIGIN));
      const m = readJson(V11_MANIFEST);
      const relayer = normalizeTronAddress(m.base58.deployer);
      const sim = await chain.simulate(relayer.hex41, factory.hex41, AF, 'createAccountWithWebAuthn', [
        signers, THRESHOLD, encodePolicyTuples(webAuthnPolicies), salt,
      ]);
      check('createAccountWithWebAuthn simulates on Nile', sim.ok, sim.ok ? `energy ${sim.energy}` : sim.reason);
      const simReturned = String(sim.result?.[0] ?? '').toLowerCase();
      check('simulated return = predicted account', simReturned === onChainPredict, simReturned);
      const energyFee = await chain.chainParameter('getEnergyFee');
      const worstBurnSun = Number(sim.energy) * Number(energyFee);
      check('hard fee_limit covers simulated energy at current energy fee', CREATE_FEE_LIMIT_SUN >= worstBurnSun * 1.5,
        `fee_limit ${CREATE_FEE_LIMIT_SUN / 1e6} TRX vs sim ${(worstBurnSun / 1e6).toFixed(2)} TRX`);
      const balanceTrx = Number((await chain.getAccount(relayer.hex41))?.balance ?? 0) / 1e6;
      createReview = {
        submitter: { base58: relayer.base58, hex41: relayer.hex41, role: 'Nile relayer / deployer; pays energy; no Passkey signature needed for plain create' },
        target: factory.base58,
        method: 'createAccountWithWebAuthn',
        calldataKeccak256: ethers.keccak256(createCalldata),
        calldataBytes: (createCalldata.length - 2) / 2,
        callValue: 0,
        feeLimit: { sun: CREATE_FEE_LIMIT_SUN, trx: CREATE_FEE_LIMIT_SUN / 1e6, hard: true, note: 'hard cap for the broadcast; simulated burn is informational' },
        simulatedEnergy: Number(sim.energy),
        energyFeeSun: Number(energyFee),
        simulatedBurnTrx: Number((worstBurnSun / 1e6).toFixed(6)),
        submitterBalanceTrx: balanceTrx,
        decoded: {
          signers: [{ kind: 'P256', qx: passkeys[0].qx, qy: passkeys[0].qy, weight: '1', signerId: passkeys[0].signerId }],
          threshold: '1',
          policies: [{ signerId: passkeys[0].signerId, rpId: RP_ID, rpIdHash: webAuthnRpIdHash(ethers, RP_ID), origins: [DEFAULT_ORIGIN], originHashes: [webAuthnOriginHash(ethers, DEFAULT_ORIGIN)] }],
          salt,
        },
        frontRun: 'anyone may submit the same calldata; CREATE2 + initcode-embedded init yields the same account with the same signer/policy — no configuration hijack window',
        executor: 'node scripts/nile-account-v11-create.mjs [--execute]; preflight pins calldata keccak256 + hard fee_limit 200 TRX; --execute only after separate explicit auth',
      };
    }
  }

  const draft = {
    kind: 'syncnode-account-v11-create-draft',
    broadcast: false,
    generatedAt: new Date().toISOString(),
    network: 'nile',
    chainId: NILE.chainId,
    buildId,
    status: !passkeys
      ? 'AWAITING_PASSKEY_REGISTRATION'
      : !factory
        ? 'AWAITING_FACTORY_DEPLOY'
        : 'READY_FOR_REVIEW',
    recovery: {
      model:'one primary Windows Hello Passkey, weight 1, threshold 1, no K1',
      primary:'Windows Hello; private key stays in authenticator; registration + real UV prove required',
      backupRequired:false,
      agentRecoveryOwner:'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd',
      agentLayer:'A 是代理授权的恢复控制者；A uses native key for Registry setController / revokeAll',
      accountRecovery:'This does NOT recover old SyncAccount control or assets; contract address is not a recovery credential',
      preferEmptyController:true,
      uvRule:'Passkey UV remains person-present; DPAPI auto-unlock does not replace UV',
    },
    authorizationModel: {
      name: 'Passkey authorizes the agent; the agent executes within the grant',
      not: 'each unattended transfer automatically completed a person Passkey ceremony',
      syncAccountManagement: 'create / change / revoke Registry grants stay behind person Passkey on SyncAccount',
      unattendedPath: 'Registry grant + DPAPI unlock of A (B-mode) or a future explicit agent device-key executor — check grant every time; refuse on expiry / revoke / query failure',
    },
    policyTemplate: {
      rpId: RP_ID,
      rpIdHash: webAuthnRpIdHash(ethers, RP_ID),
      defaultOrigin: DEFAULT_ORIGIN,
      defaultOriginHash: webAuthnOriginHash(ethers, DEFAULT_ORIGIN),
      note: 'each Passkey gets its own policy row keyed by signerId; origins must match what the authenticator puts in clientDataJSON',
    },
    salt,
    saltNote: 'fixed in this draft file across reruns; changing salt changes the CREATE2 address',
    threshold: String(THRESHOLD),
    k1Signers: [],
    passkeys: passkeys ?? null,
    factory: factory ? { base58: factory.base58, hex41: factory.hex41 } : null,
    implementation: implementation ? { base58: implementation.base58, hex41: implementation.hex41 } : null,
    predictedAddress: predicted
      ? { hex41: '41' + onChainPredict.slice(2), evm: onChainPredict, occupied }
      : null,
    predictedAddressNote: predicted
      ? 'final only after v11 factory deploy + these exact passkeys/policies/salt'
      : 'conditional; do not treat any address as final until factory exists and the proved primary Passkey is filled',
    createAccountWithWebAuthn: createCalldata
      ? { data: createCalldata, value: 0 }
      : null,
    createReview,
    postCreateChecks: [
      'factory.isAccount(account)',
      'getSigners → exactly one primary P256 id, weight 1, threshold 1, totalWeight 1',
      'webAuthnPolicy(each signerId) matches drafted rpIdHash + originHashes',
      'nonce as expected after create(+optional first execute)',
      'version contains v1.1',
    ],
    fillInstructions: {
      file: 'cache/nile-passkey-v11-registration.json',
      ui: 'nile-passkey page §0: register primary Windows Hello + real UV prove; server preserves legacy backup records but selects only primary for create',
      shape: {
        passkeys: [
          { role: 'primary-windows-hello', credentialId: '<base64url>', qx: '0x…', qy: '0x…', rpId: 'localhost', origins: [DEFAULT_ORIGIN], attachment:'platform', provedAt:'<real-UV-prove ISO timestamp>' },
        ],
      },
      then: 'node scripts/nile-account-v11-create-draft.mjs --fill cache/nile-passkey-v11-registration.json',
    },
    deviceAcceptance: (() => {
      const primary = passkeys?.[0] ?? null;
      const proved = !!primary?.provedAt || (fill?.passkeys ?? []).some((p) => p.role === 'primary-windows-hello' && p.provedAt);
      const provedAt = (fill?.passkeys ?? []).find((p) => p.role === 'primary-windows-hello')?.provedAt ?? null;
      return {
        status: proved ? 'PASS' : 'PENDING',
        beforeFactoryReview: !proved,
        primaryAttachment: 'platform (Windows Hello)',
        provedAt,
        signerId: primary?.signerId ?? null,
        checks: [
          'primary credential is Windows Hello (platform); no backup credential required',
          'primary must complete real UV signature prove before fill is used; registration-only is not sufficient',
          'do not treat an agent software P-256 as a backup Passkey',
        ],
        next: proved
          ? 'review factory deploy draft; broadcast factory/account/bind/grant only after separate explicit auth; real-A auto-exec stays off'
          : 'complete primary real-device registration + UV prove, then re-run --fill',
      };
    })(),
    verificationNotes: {
      unitAndSmoke: 'single-primary registration gate + agent-grant unit coverage; page smoked with requiredCount=1 / primaryProved / readyForCreate',
      backgroundImportExit: 'importing nile-passkey-server.mjs starts a long-lived listener; killing that process yields a non-zero exit — record separately from draft success and smoke PASS',
      thisFill: passkeys
        ? 'create draft filled from proved primary only; historical backup records are ignored for signers'
        : 'awaiting fill',
    },
  };

  fs.mkdirSync(path.dirname(DRAFT_FILE), { recursive: true });
  fs.writeFileSync(DRAFT_FILE, JSON.stringify(draft, null, 2) + '\n');
  console.log(`\nDraft written (nothing sent): ${path.relative(root, DRAFT_FILE)}`);
  console.log(`  status  ${draft.status}`);
  console.log(`  salt    ${salt}${previous?.salt === salt ? ' (reused)' : ' (new)'}`);
  if (!passkeys) console.log('  next    register primary Passkey + real UV prove, write the fill file, re-run with --fill');
  else if (!factory) console.log('  next    deploy v11 factory (separate authorization), then re-run with --fill');
  else console.log(`  account ${draft.predictedAddress.hex41}`);
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}
