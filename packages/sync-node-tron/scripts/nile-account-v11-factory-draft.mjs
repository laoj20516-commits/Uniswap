// Read-only review draft for deploying SyncAccountFactory v1.1 on Nile. Sends nothing, reads no private key.
// Uses the existing v1 deployer address only for balance / energy estimates and a creation simulation.
// Writes cache/nile-account-v11-factory-draft.json. The real deployment still goes through
//   node scripts/nile-deploy-account.mjs --manifest nile-account-v11-manifest.local.json [--execute]
// and must not overwrite nile-account-manifest.local.json.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import {
  NILE_HOST, BUILD_DIR, PINNED_BUILDS, createChain, currentBuildId, inputHashOf, root,
} from './chain.mjs';
import { WYCHEPROOF_P256, p256ProbeInitCode } from './tre-enable-osaka.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const MANIFEST_FILE = path.join(root, 'nile-account-v11-manifest.local.json');
const OLD_MANIFEST = path.join(root, 'nile-account-manifest.local.json');
const DRAFT_FILE = path.join(root, 'cache', 'nile-account-v11-factory-draft.json');
const FEE_LIMIT = 1_000_000_000;
const ESTIMATED_ENERGY = Math.ceil(4_170_109 * 1.15);

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
function check(name, pass, detail = null) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
const sha256File = (file) => '0x' + createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const contentSha = (s) => '0x' + createHash('sha256').update(s).digest('hex');

try {
  check('independent v11 manifest does not exist yet', !fs.existsSync(MANIFEST_FILE), path.basename(MANIFEST_FILE));
  check('legacy v1 manifest is preserved', fs.existsSync(OLD_MANIFEST), 'nile-account-manifest.local.json');
  const old = readJson(OLD_MANIFEST);
  const deployer = normalizeTronAddress(old.base58.deployer);
  const factoryArt = readJson(path.join(BUILD_DIR, 'SyncAccountFactory.json'));
  const accountArt = readJson(path.join(BUILD_DIR, 'SyncAccount.json'));
  const compiler = readJson(path.join(BUILD_DIR, 'compiler.json'));
  const standardInput = readJson(path.join(BUILD_DIR, 'standard-input.json'));
  const AF = new ethers.Interface(factoryArt.abi);
  const ACC = new ethers.Interface(accountArt.abi);
  const buildId = currentBuildId();
  const inputHash = inputHashOf(standardInput);
  const chain = createChain({
    host: NILE_HOST,
    expectedChainId: NILE.chainId,
    errors: new ethers.Interface([...AF.fragments, ...ACC.fragments].filter((f) => f.type === 'error')),
  });

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  check('build is content-addressed v1.1 (not the pinned Nile v1 build)', !PINNED_BUILDS[buildId], buildId);
  check('factory exposes createAccountWithWebAuthn', AF.getFunction('createAccountWithWebAuthn') !== null);
  check('account exposes webAuthnPolicy', ACC.getFunction('webAuthnPolicy') !== null);
  const version = (() => {
    const src = standardInput.sources['contracts/account/SyncAccount.sol'].content;
    return (src.match(/return "(SyncAccount[^"]+)"/) || [])[1] ?? null;
  })();
  check('SyncAccount version string is v1.1', !!version && version.includes('v1.1'), version);
  check('P256Native is a library inlined into SyncAccount (no separate deploy)',
    /library P256Native/.test(standardInput.sources['contracts/account/P256Native.sol'].content)
      && Object.keys(accountArt.evm?.bytecode?.linkReferences || {}).length === 0);

  const osaka = (await chain.chainParameter('getAllowTvmOsaka')) ?? 0;
  const probe = await chain.http('wallet/triggerconstantcontract', {
    owner_address: deployer.hex41, data: p256ProbeInitCode(WYCHEPROOF_P256), visible: false,
  });
  const probed = probe?.result?.result === true ? probe?.constant_result?.[0] ?? null : null;
  const native = osaka === 1 && probed === '0'.repeat(63) + '1';
  check('P-256 verification path on Nile', osaka === 1 ? native : probed === '', native
    ? `P256VERIFY accepts Wycheproof (energy ${probe?.energy_used})`
    : `getAllowTvmOsaka ${osaka}, probe ${probed}`);

  const bytecode = factoryArt.evm.bytecode.object.replace(/^0x/, '');
  const creationHash = ethers.keccak256('0x' + bytecode);
  const sim = await chain.http('wallet/triggerconstantcontract', {
    owner_address: deployer.hex41, data: bytecode, visible: false,
  });
  const simulatedEnergy = Number(sim?.energy_used ?? 0);
  check('factory creation simulates', sim?.result?.result === true && simulatedEnergy > 0, `energy ${simulatedEnergy}`);
  const energyFee = await chain.chainParameter('getEnergyFee');
  const res = await chain.http('wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(res?.EnergyLimit ?? 0) - Number(res?.EnergyUsed ?? 0));
  const balanceTrx = Number((await chain.getAccount(deployer.hex41))?.balance ?? 0) / 1e6;
  const estimatedEnergy = Math.max(ESTIMATED_ENERGY, Math.ceil(simulatedEnergy * 1.2));
  const needTrx = Math.ceil((Math.max(0, estimatedEnergy - energyAvailable) * energyFee) / 1e6) + 10;
  check('deployer can pay (estimate)', balanceTrx >= needTrx,
    `${deployer.base58}: ${balanceTrx} TRX, staked energy ${energyAvailable}, need ~${needTrx} TRX`);

  // Predicted implementation address is unknown until CREATE returns; document verification steps instead.
  const sources = {};
  for (const [k, v] of Object.entries(standardInput.sources)) {
    sources[k] = {
      contentSha256: contentSha(v.content),
      hasCRLF: /\r\n/.test(v.content),
      bytes: Buffer.byteLength(v.content, 'utf8'),
    };
  }

  const draft = {
    kind: 'syncnode-account-v11-factory-draft',
    broadcast: false,
    generatedAt: new Date().toISOString(),
    network: 'nile',
    chainId: NILE.chainId,
    build: {
      buildId,
      inputHash,
      compiler: { version: compiler.version ?? compiler.longVersion ?? compiler, settings: standardInput.settings },
      artifactSha256: {
        SyncAccountFactory: sha256File(path.join(BUILD_DIR, 'SyncAccountFactory.json')),
        SyncAccount: sha256File(path.join(BUILD_DIR, 'SyncAccount.json')),
        'standard-input.json': sha256File(path.join(BUILD_DIR, 'standard-input.json')),
      },
      sources,
      accountVersion: version,
      note: 'v1.1 vs Nile v1.0 is a real logic change (WebAuthn origin policy), not CRLF/metadata-only',
    },
    p256Native: {
      deploySeparately: false,
      reason: 'Solidity library inlined into SyncAccount; linkReferences empty',
    },
    deployment: {
      contract: 'SyncAccountFactory',
      constructorArgs: 'none; constructor deploys SyncAccount(address(this)) as accountImplementation',
      creationBytecodeKeccak256: creationHash,
      creationBytecodeNote: 'full creation bytecode keccak256 pin; authorize only this hash; refuse if build-tvm artifact drifts',
      feeLimit: {
        sun: FEE_LIMIT,
        trx: FEE_LIMIT / 1e6,
        hard: true,
        note: 'hard fee_limit passed to wallet/deploy; not the ~estimatedNeedTrx figure. Broadcast must use exactly this cap.',
      },
      feeLimitSun: FEE_LIMIT,
      simulatedEnergy,
      estimatedEnergy,
      energyFeeSun: energyFee,
      payer: deployer.base58,
      payerBalanceTrx: balanceTrx,
      estimatedNeedTrx: needTrx,
      estimatedNeedNote: 'informational burn estimate only; does not replace fee_limit',
      executeCommand: 'node scripts/nile-deploy-account.mjs --manifest nile-account-v11-manifest.local.json --execute',
      preflightCommand: 'node scripts/nile-deploy-account.mjs --manifest nile-account-v11-manifest.local.json',
      manifest: path.basename(MANIFEST_FILE),
      preserve: ['nile-account-manifest.local.json', 'TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bn'],
    },
    reviewGatesBeforeExecute: [
      `hard fee_limit = ${FEE_LIMIT} SUN (${FEE_LIMIT / 1e6} TRX); estimatedNeedTrx≈${needTrx} is not the limit`,
      `creationBytecodeKeccak256 = ${creationHash} must match the artifact used at execute`,
      'postDeployChecks below are mandatory after broadcast (runtime code + linkage + version)',
    ],
    postDeployChecks: {
      mandatory: true,
      items: [
        'factory runtime = build-tvm SyncAccountFactory (immutables masked)',
        'implementation runtime = build-tvm SyncAccount (immutables masked)',
        'factory.accountImplementation() = implementation',
        'implementation.factory() = factory',
        'implementation.version() contains v1.1',
        'implementation cannot be initialize()d directly',
        'createAccountWithWebAuthn: verify via matched on-chain runtime code + a real view/simulate call — TRON has no on-chain ABI method inventory; do not conclude from local ABI alone',
        'on-chain creation/runtime code pin matches authorized creationBytecodeKeccak256 / buildId',
      ],
    },
    recoveryModel: {
      syncAccountControl: 'single primary Windows Hello Passkey via agent UI, weight 1, threshold 1; no K1; A recovers agent authorization only',
      notBackup: 'agent-held software P-256 keys are not backup Passkeys',
      independence: 'no independent backup required; loss of primary may lose old SyncAccount control',
      agentAuthorization: 'owner A keeps setController / revokeAll with its native key; recovers agent gate, not assets inside a lost SyncAccount',
      uvRule: 'Passkey UV is person-present; DPAPI auto-unlock of A does not satisfy SyncAccount Passkey verification',
      warn: 'single primary compromise means full SyncAccount control; keep business assets in A',
    },
    authorizationModel: {
      name: 'Passkey authorizes the agent; the agent executes within the grant',
      foundation: 'LocalAgentRegistry + DPAPI unlock of A',
      syncAccountManagement: 'Registry grant create/change/revoke keep person Passkey on SyncAccount',
    },
    next: [
      'Text review only this round: confirm hard fee_limit, creationBytecodeKeccak256, and mandatory postDeployChecks',
      'Do not run preflight, chain query, or broadcast until separately authorized',
      'Account create / A bind / AGENT_GRANT still need separate explicit auth after factory; real-A auto-exec stays off',
    ],
    verificationNotes: {
      thisRound: 'text review of factory draft only; no preflight, no chain query, no broadcast',
      implemented: 'auto-exec R1 in repo; §0 single primary + §8b AGENT_GRANT; create draft AWAITING_FACTORY_DEPLOY with deviceAcceptance PASS',
      backgroundImportExit: 'killing long-lived passkey-server import → non-zero exit; annotate separately from draft success / smoke PASS',
      notAuthorized: 'deploy / account create / bind / grant not authorized; real-A auto-exec stays off',
    },
    p256Path: native ? 'P256VERIFY' : 'solidity',
  };

  fs.mkdirSync(path.dirname(DRAFT_FILE), { recursive: true });
  fs.writeFileSync(DRAFT_FILE, JSON.stringify(draft, null, 2) + '\n');
  console.log(`\nDraft written (nothing sent): ${path.relative(root, DRAFT_FILE)}`);
  console.log(`  buildId     ${buildId}`);
  console.log(`  creation    ${creationHash}`);
  console.log(`  simulate    energy ${simulatedEnergy}, fee_limit ${FEE_LIMIT / 1e6} TRX`);
  console.log(`  manifest    ${path.basename(MANIFEST_FILE)} (must not exist at execute time)`);
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}
