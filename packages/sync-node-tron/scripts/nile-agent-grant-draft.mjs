// Read-only review draft for route-C: LocalAgentRegistry bind (A → SyncAccount v1.1) and AGENT_GRANT.
// Sends nothing, reads no key and no .env. Bind success ≠ grant; this draft never enables auto-exec.
//
//   node scripts/nile-agent-grant-draft.mjs
//   node scripts/nile-agent-grant-draft.mjs --controller <base58>
// After A bind is on chain (controllerOf=TUXU, epoch≥1), the same command refreshes step2Grant for review.
// Factory membership is checked against nile-account-v11-manifest.local.json when present.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { NILE_HOST, BUILD_DIR, createChain, root, toEvm } from './chain.mjs';
import { hashExecute } from './account-core.mjs';
import { AGENT_TOKEN } from './local-wallet-agent-signing.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const OWNER = 'TCbZ6avoQM3isTbw1AbyU5598aze5aibwd';
const LEGACY_CONTROLLER = 'TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bn';
const TOKEN = 'TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf';
const RECIPIENT = 'TXX5AmtQzq8BAo9yny31hAWXmgoHK5CUyx';
const MAX_AMOUNT = 1_000_000n;
const VALIDITY_SECONDS = 24 * 60 * 60;
const EXECUTE_DEADLINE_SECONDS = 15 * 60;
/** Hard fee_limit for A's setController trigger; not an estimate. Bind only — no grant, no auto-exec. */
const SET_CONTROLLER_FEE_LIMIT_SUN = 50_000_000;
const EXECUTE_FEE_LIMIT_SUN = 200_000_000;
const V11_MANIFEST = path.join(root, 'nile-account-v11-manifest.local.json');
const V11_INSTANCE = path.join(root, 'nile-account-v11-instance.local.json');
const BIND_RESULT = path.join(root, 'cache', 'nile-agent-bind-result.json');
const PINNED_CONTROLLER = 'TUXUArRLY23dU73W2MGoDDjzDwceAcTTzK';
const PINNED_REGISTRY = 'TEk9HK1ReJvrNFwgW99HpfQzdqwFSdgJH6';

const argv = process.argv.slice(2);
let CONTROLLER_ARG = null;
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === '--controller') CONTROLLER_ARG = argv[++i] ?? null;
  else throw Error('Unknown argument ' + argv[i] + ' (route C expects optional --controller <base58>)');
}
// Post-create default: the reviewed TUXU controller (required for grant review after A bind).
if (!CONTROLLER_ARG) CONTROLLER_ARG = PINNED_CONTROLLER;

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const abi = (name) => new ethers.Interface(readJson(path.join(BUILD_DIR, name + '.json')).abi);
const ACC = abi('SyncAccount');
const FACTORY = abi('SyncAccountFactory');
const REG = abi('LocalAgentRegistry');
const ERC20 = new ethers.Interface(['function balanceOf(address) view returns (uint256)', 'function decimals() view returns (uint8)', 'function symbol() view returns (string)']);
const registryManifest = readJson(path.join(root, 'nile-agent-registry-manifest.local.json'));

function check(name, pass, detail = null) {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
const addr = (raw, label) => {
  const t = normalizeTronAddress(raw);
  if (!t || /^410{40}$/.test(t.hex41)) throw Error(`${label} is not a TRON address`);
  return t;
};
const iso = (s) => new Date(s * 1000).toISOString();

try {
  const owner = addr(OWNER, 'owner A');
  const token = addr(TOKEN, 'token');
  const recipient = addr(RECIPIENT, 'recipient');
  const registry = addr(registryManifest.base58.registry, 'registry');
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, errors: REG });
  const view = (target, iface, method, args = []) => chain.view(target.hex41, iface, method, args);
  const draftFile = path.join(root, 'cache', `nile-agent-grant-draft.${owner.base58}.json`);
  const previous = fs.existsSync(draftFile) ? readJson(draftFile) : null;
  const agentId = previous?.ownerHex41 === owner.hex41 && /^0x[0-9a-f]{64}$/.test(previous?.agentId ?? '')
    ? previous.agentId
    : '0x' + randomBytes(32).toString('hex');

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  check('Nile USDT Base58 = agent signing policy hex', token.hex41 === AGENT_TOKEN, `${token.base58} = ${token.hex41}`);
  check('token reads as USDT with 6 decimals', (await view(token, ERC20, 'symbol')) === 'USDT' && Number(await view(token, ERC20, 'decimals')) === 6);
  check('registry runtime = manifest runtimeHash', (await chain.runtimeHash(registry.hex41)) === registryManifest.runtimeHashes.registry, registry.base58);
  check('registry version', (await view(registry, REG, 'version')) === 'LocalAgentRegistry v1-TRON');

  const ownerAccount = await chain.getAccount(owner.hex41);
  const ownerKeys = ownerAccount?.owner_permission?.keys ?? [];
  check('owner A exists on Nile', !!ownerAccount?.address, `${Number(ownerAccount?.balance ?? 0) / 1e6} TRX`);
  check('owner A is a plain single-key wallet', ownerKeys.length <= 1 && (ownerKeys[0]?.address ?? owner.hex41) === owner.hex41 && Number(ownerAccount?.owner_permission?.threshold ?? 1) === 1);
  const ownerUsdt = BigInt(await view(token, ERC20, 'balanceOf', [toEvm(owner.hex41)]));
  const currentController = String(await view(registry, REG, 'controllerOf', [toEvm(owner.hex41)])).toLowerCase();
  const epoch = BigInt(await view(registry, REG, 'epochOf', [toEvm(owner.hex41)]));
  const grantCount = BigInt(await view(registry, REG, 'grantCount'));
  const wantController = ('0x' + addr(CONTROLLER_ARG, 'controller').hex41.slice(2)).toLowerCase();
  const unbound = currentController === ethers.ZeroAddress && epoch === 0n;
  const boundToPinned = currentController === wantController && epoch >= 1n;
  check('Registry binding is unbound (awaiting A bind) or already bound to the reviewed TUXU controller',
    unbound || boundToPinned,
    `controller=${currentController} epoch=${epoch}`);
  if (boundToPinned) {
    check('post-bind epochOf(A) ≥ 1', epoch >= 1n, String(epoch));
    console.log(`note  A bind already on chain (controller=TUXU, epoch=${epoch}); drafting AGENT_GRANT review only`);
  } else {
    console.log('note  A not yet bound; draft still includes step1Bind for separate bind auth');
  }

  const fixed = {
    owner: owner.base58,
    agentId,
    agentIdNote: 'random label kept in this file; names the agent configuration, not a device identity',
    agentInstance: `agent-${owner.hex41.slice(2, 20)}`,
    token: `${token.base58} (${token.hex41})`,
    recipient: `${recipient.base58} (${recipient.hex41})`,
    maxAmount: String(MAX_AMOUNT),
    maxAmountText: '1 USDT per transfer; not a cumulative cap',
    validitySeconds: VALIDITY_SECONDS,
    registry: { base58: registry.base58, hex41: registry.hex41, runtimeHash: registryManifest.runtimeHashes.registry, grantCount: String(grantCount), epochOfOwner: String(epoch) },
    ownerState: { trx: Number(ownerAccount.balance ?? 0) / 1e6, usdt: ethers.formatUnits(ownerUsdt, 6) },
    recoveryLayers: {
      syncAccount: 'single primary Windows Hello Passkey; w=1 threshold=1; A 是代理授权的恢复控制者',
      notBackup: 'agent software P-256 ≠ backup Passkey',
      independence: 'A recovers Registry authorization only, not old SyncAccount control or assets',
      agentAuthorization: 'A can setController / revokeAll with its native key if A key remains',
    },
    authorizationModel: {
      name: 'Passkey authorizes the agent; the agent executes within the grant',
      not: 'unattended transfers each completed a person Passkey ceremony',
      uvRule: 'DPAPI unlock of A ≠ SyncAccount Passkey UV; agent must not forge UV',
      syncAccountManagement: 'AGENT_GRANT / revoke / revokeAll require person Passkey on SyncAccount',
      unattendedPath: 'within Registry grant: DPAPI unlock A then local secp256k1 sign; refuse on expiry/revoke/query failure',
    },
    acceptance: [
      'bind: A setController(new SyncAccount)',
      'grant: person Passkey AGENT_GRANT via executeWithSignatures (not auto)',
      'auto-exec: chain grant OK → DPAPI restore A → sign transfer; missing/expired/revoked → refuse',
      'revoke: person Passkey or A revoke/revokeAll → agent refuses all signing paths',
    ],
    agentGrantEntry: 'nile-passkey page §8b AGENT_GRANT/REVOKE/REVOKE_ALL (person Passkey); §0 single primary register → fill file',
    deviceAcceptance: {
      status: 'PENDING',
      agentGrantUi: [
        'AGENT_GRANT / REVOKE / REVOKE_ALL: signed operation digest matches what the page shows',
        'cancel, timeout, or wrong credential must not produce an executable / relayable result',
      ],
      order: 'finish primary real-device registration + UV prove before reviewing factory deploy and account create; A bind + grant still need separate broadcast auth; real-A auto-exec policy stays off',
    },
    verificationNotes: {
      unitAndSmoke: 'related unit tests 17/17 PASS; /v11/register/status smoked on 8797',
      backgroundImportExit: 'non-zero exit from killing a long-lived nile-passkey-server import — keep and annotate; separate from draft write success and smoke PASS',
      notReverifiedThisRound: 'no independent re-run or on-chain query in this note update',
    },
  };

  const controller = addr(CONTROLLER_ARG, 'controller');
  check('controller is the reviewed TUXU account', controller.base58 === PINNED_CONTROLLER, controller.base58);
  check('controller is not the legacy TF2GG account', controller.base58 !== LEGACY_CONTROLLER, controller.base58);
  check('registry is the pinned LocalAgentRegistry', registry.base58 === PINNED_REGISTRY, registry.base58);
  check('owner A is the pinned recovery controller owner', owner.base58 === OWNER, owner.base58);
  check('v11 factory manifest exists', fs.existsSync(V11_MANIFEST), 'nile-account-v11-manifest.local.json');
  check('v11 instance manifest exists', fs.existsSync(V11_INSTANCE), 'nile-account-v11-instance.local.json');
  const v11 = readJson(V11_MANIFEST);
  const instance = readJson(V11_INSTANCE);
  check('instance account = controller', instance.base58?.account === controller.base58
    && instance.hex41?.account === controller.hex41, instance.base58?.account);
  check('instance provenance records createTxID', typeof instance.provenance?.createTxID === 'string'
    && instance.provenance.createTxID.length === 64, instance.provenance?.createTxID);
  const factory = addr(v11.base58.factory, 'v11 factory');
  check('controller is registered on the v11 factory', (await view(factory, FACTORY, 'isAccount', [toEvm(controller.hex41)])) === true, factory.base58);

  const accountVersion = await view(controller, ACC, 'version');
  check('controller is SyncAccount v1.1', String(accountVersion).includes('v1.1'), accountVersion);
  const nonce = BigInt(await view(controller, ACC, 'nonce'));
  const threshold = BigInt(await view(controller, ACC, 'threshold'));
  const totalWeight = BigInt(await view(controller, ACC, 'totalWeight'));
  const [ids, kinds, weights] = await view(controller, ACC, 'getSigners');
  const signers = [];
  for (let i = 0; i < ids.length; i += 1) {
    const kind = Number(kinds[i]) === 2 ? 'P256' : 'K1';
    const row = { signerId: ids[i], kind, weight: String(weights[i]) };
    if (kind === 'K1') row.address = normalizeTronAddress('41' + ids[i].slice(-40)).base58;
    else {
      try {
        const [rpIdHash, originHashes] = await view(controller, ACC, 'webAuthnPolicy', [ids[i]]);
        row.webAuthn = { rpIdHash, originHashes: [...originHashes] };
      } catch (e) {
        row.webAuthn = 'ERR ' + e.message;
      }
    }
    signers.push(row);
  }
  const passkeys = signers.filter((s) => s.kind === 'P256');
  const soloK1 = signers.filter((s) => s.kind === 'K1' && BigInt(s.weight) >= threshold).map((s) => s.address);
  check('no K1 signers on route-C controller', soloK1.length === 0 && signers.every((s) => s.kind === 'P256'), JSON.stringify(soloK1));
  check('exactly one primary Passkey, weight 1 / threshold 1',
    passkeys.length === 1 && threshold === 1n && BigInt(passkeys[0].weight) === 1n
    && totalWeight === 1n, `signers=${passkeys.length} threshold=${threshold}`);
  check('every Passkey has on-chain origin policy', passkeys.every((s) => s.webAuthn?.originHashes?.length > 0));

  const energyFee = await chain.chainParameter('getEnergyFee');
  let step1Bind;
  if (boundToPinned) {
    const bindResult = fs.existsSync(BIND_RESULT) ? readJson(BIND_RESULT) : null;
    check('local bind result records this controller and epoch≥1',
      bindResult?.scope?.controller === controller.base58
      && bindResult?.binding?.firstBind === true
      && String(bindResult?.binding?.epochOf) === String(epoch)
      && typeof bindResult?.binding?.txID === 'string',
      bindResult?.binding?.txID ?? 'missing');
    step1Bind = {
      status: 'COMPLETED_ON_CHAIN',
      scope: 'bind already confirmed; this draft does not propose another setController (that would bump epoch)',
      controller: controller.base58,
      epochOf: String(epoch),
      eventEpoch: bindResult.binding.eventEpoch,
      txID: bindResult.binding.txID,
      feeLimitSun: SET_CONTROLLER_FEE_LIMIT_SUN,
      notIncluded: ['grant', 'AGENT_GRANT', 'auto-exec policy enablement'],
      authorization: 'bind already authorized and executed; do not re-broadcast setController',
    };
  } else {
    const setControllerData = REG.encodeFunctionData('setController', [toEvm(controller.hex41)]);
    const decodedController = REG.decodeFunctionData('setController', setControllerData)[0];
    check('calldata decodes to setController(TUXU…)', String(decodedController).toLowerCase() === toEvm(controller.hex41));
    check('setController selector', setControllerData.slice(0, 10) === REG.getFunction('setController').selector);
    const bindSim = await chain.simulate(owner.hex41, registry.hex41, REG, 'setController', [toEvm(controller.hex41)]);
    check('setController simulates from owner A', bindSim.ok, bindSim.ok ? `energy ${bindSim.energy}` : bindSim.reason);
    const bindBurnSun = Number(bindSim.energy) * Number(energyFee);
    check('hard fee_limit covers simulated bind burn with margin', SET_CONTROLLER_FEE_LIMIT_SUN >= bindBurnSun * 1.5,
      `fee_limit ${SET_CONTROLLER_FEE_LIMIT_SUN / 1e6} TRX vs sim ${(bindBurnSun / 1e6).toFixed(4)} TRX`);
    check('owner A TRX covers hard fee_limit', Number(ownerAccount.balance ?? 0) >= SET_CONTROLLER_FEE_LIMIT_SUN,
      `${Number(ownerAccount.balance ?? 0) / 1e6} TRX`);
    step1Bind = {
      status: 'READY_FOR_BIND_REVIEW',
      scope: 'bind only: A signs setController(controller); does not create a grant and does not enable auto-exec',
      signer: `owner A ${owner.base58} (native key; pays energy)`,
      target: registry.base58,
      method: 'setController',
      call: `LocalAgentRegistry.setController(${controller.base58})`,
      to: registry.base58,
      data: setControllerData,
      calldataKeccak256: ethers.keccak256(setControllerData),
      calldataBytes: (setControllerData.length - 2) / 2,
      decoded: { controller: { base58: controller.base58, hex41: controller.hex41, evm: toEvm(controller.hex41) } },
      callValue: 0,
      feeLimit: { sun: SET_CONTROLLER_FEE_LIMIT_SUN, trx: SET_CONTROLLER_FEE_LIMIT_SUN / 1e6, hard: true, note: 'hard cap for the bind broadcast; simulated burn is informational' },
      feeLimitSun: SET_CONTROLLER_FEE_LIMIT_SUN,
      simulatedEnergy: Number(bindSim.energy),
      energyFeeSun: Number(energyFee),
      estimatedBurnTrx: Number((bindBurnSun / 1e6).toFixed(6)),
      effect: `controllerOf(A) = ${controller.base58}; epochOf(A) ${epoch} → ${epoch + 1n}`,
      notIncluded: ['grant', 'AGENT_GRANT', 'auto-exec policy enablement'],
      authorization: 'bind broadcast requires separate explicit auth after this review; grant and auto-exec stay unauthorized',
    };
  }

  // Grant epoch must match the live binding epoch after A bind (not epoch+1).
  const grantEpoch = boundToPinned ? epoch : epoch + 1n;
  const now = Math.floor((await chain.latestBlock()).timestampMs / 1000);
  const notBefore = now;
  const notAfter = now + VALIDITY_SECONDS;
  const deadline = now + EXECUTE_DEADLINE_SECONDS;
  const expectedGrantId = grantCount + 1n;
  const grantArgs = [toEvm(owner.hex41), agentId, toEvm(token.hex41), toEvm(recipient.hex41), MAX_AMOUNT, BigInt(notBefore), BigInt(notAfter)];
  const calls = [{ targetHex41: registry.hex41, value: 0n, data: REG.encodeFunctionData('grant', grantArgs) }];
  const expectedGrant = [toEvm(owner.hex41), toEvm(controller.hex41), agentId, toEvm(token.hex41), toEvm(recipient.hex41), MAX_AMOUNT, BigInt(notBefore), BigInt(notAfter), grantEpoch, false];
  const grantChecks = [{
    targetHex41: registry.hex41,
    data: REG.encodeFunctionData('getGrant', [expectedGrantId]),
    resultHash: ethers.keccak256(REG.encodeFunctionResult('getGrant', [expectedGrant])),
  }];
  const digest = hashExecute(ethers, { chainId: NILE.chainId, accountHex41: controller.hex41, calls, checks: grantChecks, nonce, deadline });
  const onChainDigest = await view(controller, ACC, 'hashExecute', [
    calls.map((c) => [toEvm(c.targetHex41), c.value, c.data]),
    grantChecks.map((k) => [toEvm(k.targetHex41), k.data, k.resultHash]),
    nonce,
    deadline,
  ]);
  check('controller.hashExecute = local TIP-712 digest (sample times)', onChainDigest === digest, digest);

  if (boundToPinned) {
    const grantSim = await chain.simulate(
      controller.hex41,
      registry.hex41,
      REG,
      'grant',
      grantArgs,
    );
    check('registry.grant simulates from controller (post-bind)', grantSim.ok,
      grantSim.ok ? `energy ${grantSim.energy}` : grantSim.reason);
  }

  const draft = {
    kind: 'syncnode-agent-grant-draft',
    broadcast: false,
    status: boundToPinned ? 'READY_FOR_GRANT_REVIEW' : 'READY_FOR_REVIEW',
    generatedAt: new Date().toISOString(),
    chainTime: iso(now),
    network: 'nile',
    chainId: NILE.chainId,
    ownerHex41: owner.hex41,
    route: 'C',
    ...fixed,
    controller: {
      base58: controller.base58, hex41: controller.hex41, version: accountVersion, factory: factory.base58,
      nonce: String(nonce), threshold: String(threshold), totalWeight: String(totalWeight), signers,
      soloK1Signers: soloK1,
    },
    step1Bind,
    step2Grant: {
      scope: 'AGENT_GRANT only: person Passkey signs SyncAccount execute; does not enable auto-exec',
      signer: 'controller Passkey (WebAuthn, UP+UV) over SyncAccount Execute — AGENT_GRANT entry (§8b)',
      submitter: `relayer ${v11.base58.deployer} via executeWithSignatures`,
      feeLimitSun: EXECUTE_FEE_LIMIT_SUN,
      feeLimit: { sun: EXECUTE_FEE_LIMIT_SUN, trx: EXECUTE_FEE_LIMIT_SUN / 1e6, hard: true },
      recomputedAtSigning: ['notBefore', 'notAfter', 'deadline', 'nonce', 'expectedGrantId', 'digest'],
      grant: {
        owner: owner.base58, agentId, token: fixed.token, recipient: fixed.recipient,
        maxAmount: String(MAX_AMOUNT), maxAmountText: fixed.maxAmountText,
        notBefore, notAfter, notBeforeIso: iso(notBefore), notAfterIso: iso(notAfter),
        epoch: String(grantEpoch),
      },
      calls: calls.map((c) => ({ to: registry.base58, value: '0', data: c.data })),
      checks: grantChecks.map((k) => ({
        to: registry.base58, data: k.data, resultHash: k.resultHash,
        meaning: `getGrant(${expectedGrantId}) = exactly the grant above with controller ${controller.base58}, epoch ${grantEpoch}, not revoked`,
      })),
      nonce: String(nonce),
      deadline,
      deadlineIso: iso(deadline),
      digestSample: digest,
      precondition: boundToPinned
        ? `A bind confirmed on chain (controllerOf=TUXU, epochOf=${epoch}); grant broadcast still needs separate auth`
        : 'step 1 confirmed SUCCESS on chain; grant() reverts NotController before that',
      notIncluded: ['auto-exec policy enablement', 'DPAPI unlock as Passkey UV'],
      authorization: 'AGENT_GRANT broadcast requires separate explicit auth after Passkey signing; real-A auto-exec stays off',
    },
    agentRegistryConfig: {
      registry: registry.base58, runtimeHash: registryManifest.runtimeHashes.registry,
      controller: controller.base58, agentId, grantId: `${expectedGrantId} (confirm from the Granted event)`,
    },
    risks: [
      'maxAmount caps each transfer at 1 USDT; within 24 h the agent may sign any number of 1 USDT transfers to the recipient',
      'threshold 1 with one primary: compromise of primary is full SyncAccount control',
      'the registry binds only the cooperating agent; A keeps full native control of its key and funds',
    ],
  };
  // Keep registry.epochOfOwner in fixed accurate for the grant review surface.
  draft.registry = { ...draft.registry, epochOfOwner: String(epoch), bindingStatus: boundToPinned ? 'BOUND' : 'UNBOUND' };
  fs.mkdirSync(path.dirname(draftFile), { recursive: true });
  fs.writeFileSync(draftFile, JSON.stringify(draft, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 2) + '\n');
  console.log(`\nDraft written (nothing sent): ${path.relative(root, draftFile)}`);
  console.log(`  status   ${draft.status}`);
  console.log(`  agentId  ${agentId}${previous?.agentId === agentId ? ' (reused)' : ' (new)'}`);
  console.log(`  bind     ${boundToPinned ? `COMPLETED epoch=${epoch} tx ${step1Bind.txID}` : `pending review → setController(${controller.base58})`}`);
  console.log(`  grant    sample window ${iso(notBefore)} → ${iso(notAfter)} (recomputed at signing); epoch ${grantEpoch}`);
  console.log('  auto-exec stays off; grant broadcast not authorized by this draft.');
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
}
