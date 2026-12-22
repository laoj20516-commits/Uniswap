// Nile deployer for SyncNodeMultiSigVault (V3.3). Preflight by default; --execute broadcasts once.
// Uses NILE_DEPLOYER_PRIVATE_KEY from ../tron-policy/.env (never printed). The deployer must not be
// an owner (it may be the collection operator). Domain fingerprint = Nile genesis + config.checkpoint
// only; the current solid head is logged as preflight evidence and never enters the domain.
// Token returndata is probed like the vault: empty or true is required; explicit false / malformed /
// revert refuses deploy. With tokenManifest, config.expectedTestToken must pin the full canonical
// address + deployment txID; preflight re-checks the solidified receipt and runtime hash on chain.
// Crash recovery: writeJsonAtomic of {txID, expiration, unsignedTx, buildHeadBlock} before broadcast; resume
// looks up that txID first. Lock release / missing manifest / query timeout / an expired NOT_FOUND alone must
// not rebuild — only proven absence (v33-deploy-resume rebuildVerdict), else WAIT / MANUAL_REVIEW. Collection
// policy and V→C approve are NOT created here.
//
//   node scripts/nile-deploy-v33-vault.mjs [--config nile-v33-vault-config.local.json]
//   node scripts/nile-deploy-v33-vault.mjs --execute [--config nile-v33-vault-config.local.json]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { NILE } from './gov-core.mjs';
import { NILE_HOST, BUILD_DIR, createChain, currentBuildId, maskImmutables, readEnvValue, root, toEvm } from './chain.mjs';
import {
  assertTestManifestMatchesExpected,
  classifyTokenReturn,
  encodeVaultConstructor,
  parseExpectedTestToken,
  parseVaultConfig,
  readVaultOnChain,
  resolveDeploymentDomain,
  vaultConstructorProblems,
  vaultDeployChecks,
} from './v33-deploy.mjs';
import { clearPendingDeploy, persistPendingDeploy, resumePendingDeploy, writeJsonAtomic } from './v33-deploy-resume.mjs';
import { NILE_GENESIS_BLOCK_ID, verifyNileNetwork, waitSolidDeployment } from './v33-network.mjs';
import { acquireRunLock, writeJsonExclusive } from './v33-run-lock.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const MAX_FEE_LIMIT_SUN = 1_000_000_000;
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const TRC20_VIEW = new ethers.Interface([
  'function decimals() view returns (uint8)',
  'function transfer(address to, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
]);

const argv = process.argv.slice(2);
let execute = false;
let configPath = path.join(root, 'nile-v33-vault-config.local.json');
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--execute') execute = true;
    else if (argv[i] === '--config' && argv[i + 1]) configPath = path.resolve(root, argv[(i += 1)]);
    else throw Error('Unknown argument ' + argv[i]);
  }
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const manifestFile = configPath.replace(/config(\.local)?\.json$/, 'manifest$1.json');
const stateFile = path.join(root, 'cache', 'nile-v33-vault-deploy-state.json');
const lockFile = path.join(root, 'cache', 'nile-v33-vault-deploy.lock');
const preflightEvidenceFile = path.join(root, 'cache', 'nile-v33-vault-preflight.local.json');

const checks = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
};

async function waitFinal(chain, txID) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const s = await chain.chainStatus(txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    } catch {
      /* node busy */
    }
    await sleep(3000);
  }
  return null;
}

let releaseLock = null;
try {
  if (execute) releaseLock = acquireRunLock(lockFile);
  if (!fs.existsSync(configPath)) {
    throw Error(`Missing ${path.basename(configPath)}; copy nile-v33-vault-config.example.json and fill addresses / limits / checkpoint`);
  }
  if (manifestFile === configPath) throw Error('Config file name must end in config.json or config.local.json');
  if (fs.existsSync(manifestFile)) {
    throw Error(`${path.basename(manifestFile)} already exists; that vault is recorded as deployed`);
  }

  const rawConfig = readJson(configPath);
  let testToken = null;
  let expectedTestToken = null;
  let tokenManifestBody = null;
  if (rawConfig.tokenManifest !== undefined) {
    if (typeof rawConfig.tokenManifest !== 'string' || !/^[A-Za-z0-9._-]+\.json$/.test(rawConfig.tokenManifest)) {
      throw Error('config.tokenManifest must be a plain .json file name in the package root');
    }
    expectedTestToken = parseExpectedTestToken(rawConfig.expectedTestToken);
    const tokenManifestFile = path.join(root, rawConfig.tokenManifest);
    if (!fs.existsSync(tokenManifestFile)) {
      throw Error(`${rawConfig.tokenManifest} not found; deploy the TEST token first (npm run nile:deploy-v33-test-usdt -- --execute)`);
    }
    tokenManifestBody = readJson(tokenManifestFile);
    testToken = assertTestManifestMatchesExpected(tokenManifestBody, expectedTestToken);
  } else if (rawConfig.expectedTestToken !== undefined) {
    throw Error('config.expectedTestToken is only valid together with tokenManifest');
  }
  const config = parseVaultConfig(rawConfig, { testToken });
  if (config.token.isTestToken) {
    console.log(
      `TEST TOKEN — vault token ${config.token.base58} is SyncNodeNileTestUSDT, not USDT; this rehearsal is not evidence of real USDT compatibility.`,
    );
    console.log(`note  expectedTestToken pin ${expectedTestToken.base58} / tx ${expectedTestToken.deploymentTxID}`);
  }
  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const buildId = currentBuildId();
  const art = readJson(path.join(BUILD_DIR, 'SyncNodeMultiSigVault.json'));
  const V = new ethers.Interface(art.abi);
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors: V });
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  const network = await verifyNileNetwork(chain, { checkpoint: config.checkpoint });
  check('solid genesis is the pinned Nile genesis', network.genesisBlockId === NILE_GENESIS_BLOCK_ID, network.genesisBlockId);
  check(
    'config checkpoint is solidified and matches walletsolidity',
    network.checkpointHeight === config.checkpoint.height && network.checkpointBlockId === config.checkpoint.blockId,
    `#${network.checkpointHeight} ${network.checkpointBlockId}`,
  );
  const head = network.solidHeadEvidence;
  check('deployer is not a vault owner', !config.owners.some((o) => o.hex41 === deployer.hex41), deployer.base58);
  if (deployer.hex41 === config.operator.hex41) {
    console.log(`note  deployer is the configured collection operator (${deployer.base58}); that is allowed`);
  }

  const tokenCode = await chain.runtimeCode(config.token.hex41);
  check('token has runtime code (constructor requires it)', !!tokenCode, config.token.base58);

  if (config.token.isTestToken) {
    check(
      'manifest token is the expectedTestToken full address',
      config.token.base58 === expectedTestToken.base58 && config.token.hex41 === expectedTestToken.hex41,
      config.token.base58,
    );
    check(
      'manifest deployment txID is the expectedTestToken deploymentTxID',
      testToken.deploymentTxID === expectedTestToken.deploymentTxID,
      testToken.deploymentTxID,
    );
    const solidToken = await waitSolidDeployment(chain, expectedTestToken.deploymentTxID, { rounds: 3 });
    check(
      'expectedTestToken deployment is solidified CreateSmartContract (live walletsolidity)',
      !!solidToken && solidToken.contractHex41 === expectedTestToken.hex41,
      solidToken
        ? `${expectedTestToken.deploymentTxID} → ${solidToken.contractHex41} block ${solidToken.blockNumber}`
        : `${expectedTestToken.deploymentTxID} not solidified or query failed`,
    );
    check(
      'on-chain token runtime hash matches test-token manifest',
      !!tokenCode && ethers.keccak256(tokenCode).toLowerCase() === testToken.runtimeHash,
      tokenCode ? ethers.keccak256(tokenCode) : 'no code',
    );
    const testArt = readJson(path.join(BUILD_DIR, 'SyncNodeNileTestUSDT.json'));
    check(
      'on-chain token runtime matches build-tvm SyncNodeNileTestUSDT (immutables masked)',
      !!tokenCode &&
        maskImmutables(tokenCode, testArt.evm.deployedBytecode.immutableReferences) ===
          maskImmutables(testArt.evm.deployedBytecode.object, testArt.evm.deployedBytecode.immutableReferences),
      config.token.base58,
    );
  }

  const decimals = Number(await chain.view(config.token.hex41, TRC20_VIEW, 'decimals'));
  check('token decimals match config (maxBatchTotal units)', decimals === config.token.decimals, `on-chain ${decimals}, config ${config.token.decimals}`);
  console.log(
    `note  maxBatchTotal ${config.maxBatchTotal.toString(10)} with decimals=${decimals} ⇒ ${Number(config.maxBatchTotal) / 10 ** decimals} token units per batch`,
  );

  // Probe transfer returndata the same way _callToken will (self-transfer of 1 unit when balance allows).
  const bal = BigInt(await chain.view(config.token.hex41, TRC20_VIEW, 'balanceOf', [toEvm(deployer.hex41)]));
  check('deployer holds ≥1 token unit to probe transfer returndata', bal >= 1n, bal.toString(10));
  const probeData = TRC20_VIEW.encodeFunctionData('transfer', [toEvm(deployer.hex41), 1n]);
  const probe = await chain.http('wallet/triggerconstantcontract', {
    owner_address: deployer.hex41,
    contract_address: config.token.hex41,
    data: probeData.slice(2),
    visible: false,
  });
  const probeOk = probe?.result?.result === true && probe?.transaction?.ret?.[0]?.ret !== 'FAILED';
  const kind = classifyTokenReturn(probe?.constant_result?.[0], probeOk);
  check(
    'token transfer returndata is empty or true (vault rejects explicit false / malformed / revert)',
    kind === 'empty' || kind === 'ok',
    kind === 'empty' || kind === 'ok'
      ? `classified=${kind}; scoped to ${config.token.base58} only`
      : `classified=${kind}; this token address does not pass the vault's return-data rule`,
  );

  const fingerprint = resolveDeploymentDomain({
    network: config.network,
    genesisBlockId: network.genesisBlockId,
    checkpoint: config.checkpoint,
    solidHead: head,
  });
  check('deploymentDomain is non-zero', fingerprint.deploymentDomain !== ethers.ZeroHash, fingerprint.deploymentDomain);
  check(
    'deployment domain uses config checkpoint, not solid head',
    fingerprint.checkpointHeight === config.checkpoint.height && fingerprint.checkpointBlockId === config.checkpoint.blockId,
    `domain checkpoint #${fingerprint.checkpointHeight}`,
  );

  writeJson(preflightEvidenceFile, {
    writtenAt: new Date().toISOString(),
    network: 'nile',
    chainId: NILE.chainId,
    genesisBlockId: network.genesisBlockId,
    configCheckpoint: config.checkpoint,
    solidHeadEvidence: head,
    deploymentDomain: fingerprint.deploymentDomain,
    token: {
      base58: config.token.base58,
      decimals,
      transferReturn: kind,
      probeBalance: bal.toString(10),
      ...(expectedTestToken
        ? { expectedTestToken, deploymentTxID: testToken.deploymentTxID, runtimeHash: testToken.runtimeHash }
        : {}),
    },
    note: 'solidHeadEvidence is preflight-only and must not be substituted into deploymentDomain',
  });
  console.log(`note  preflight evidence written to ${path.relative(root, preflightEvidenceFile)} (solid head is evidence only)`);

  let state = fs.existsSync(stateFile) ? readJson(stateFile) : null;
  if (state?.fingerprint) {
    check(
      'resumable fingerprint matches config domain',
      state.fingerprint.deploymentDomain === fingerprint.deploymentDomain,
      state.fingerprint.deploymentDomain,
    );
  }

  const configDigest = ethers.id(
    JSON.stringify({
      chainId: NILE.chainId,
      deployer: deployer.hex41,
      owners: config.owners.map((o) => o.hex41),
      token: config.token.hex41,
      maxBatchItems: config.maxBatchItems,
      maxBatchTotal: config.maxBatchTotal.toString(10),
      deploymentDomain: fingerprint.deploymentDomain,
    }),
  );
  if (state) {
    check(
      'resumable state matches this build / deployer / config',
      state.buildId === buildId && state.deployerHex41 === deployer.hex41 && state.configDigest === configDigest,
      state.txID ?? 'no tx yet',
    );
  }

  const parameter = encodeVaultConstructor({
    tokenHex41: config.token.hex41,
    ownersHex41: config.owners.map((o) => o.hex41),
    virtualAddressHex41: config.virtualAddress.hex41,
    deploymentDomain: fingerprint.deploymentDomain,
    maxBatchItems: config.maxBatchItems,
    maxBatchTotal: config.maxBatchTotal,
  });
  const ctorProblems = vaultConstructorProblems(parameter, { config, deploymentDomain: fingerprint.deploymentDomain });
  check(
    'encoded constructor decodes back to config (token, owners, virtualAddress, domain, limits)',
    ctorProblems.length === 0,
    ctorProblems.join(', ') || null,
  );
  const creation = (art.evm.bytecode.object.replace(/^0x/, '') + parameter).toLowerCase();
  const sim = await chain.http('wallet/triggerconstantcontract', {
    owner_address: deployer.hex41,
    data: creation,
    visible: false,
  });
  const simulatedEnergy = Number(sim?.energy_used ?? 0);
  check('creation simulates successfully', sim?.result?.result === true && simulatedEnergy > 0, `energy ${simulatedEnergy}`);
  const energyFee = await chain.chainParameter('getEnergyFee');
  const estimatedEnergy = Math.ceil(simulatedEnergy * 1.2);
  const feeLimit = Math.min(MAX_FEE_LIMIT_SUN, Math.ceil(simulatedEnergy * 1.5) * energyFee);
  const res = await chain.http('wallet/getaccountresource', { address: deployer.hex41, visible: false });
  const energyAvailable = Math.max(0, Number(res?.EnergyLimit ?? 0) - Number(res?.EnergyUsed ?? 0));
  const balanceTrx = Number((await chain.getAccount(deployer.hex41))?.balance ?? 0) / 1e6;
  const needTrx = Math.ceil((Math.max(0, estimatedEnergy - energyAvailable) * energyFee) / 1e6) + 10;
  check(
    'deployer can pay for the deployment (estimate only — not a success guarantee)',
    balanceTrx >= needTrx,
    `${deployer.base58}: balance ${balanceTrx} TRX, staked energy ${energyAvailable}, estimate ~${needTrx} TRX (${estimatedEnergy} energy at ${energyFee} sun), fee_limit ${feeLimit / 1e6} TRX`,
  );
  console.log('note  energy / fee_limit above are preflight estimates; on-chain fee_limit and available energy still govern the real create');

  console.log(`build  ${buildId}`);
  console.log(`token  ${config.token.base58}`);
  console.log(`owners ${config.owners.map((o) => o.base58).join(' / ')}`);
  console.log(`operator (policy later) ${config.operator.base58}`);
  console.log(`limits maxBatchItems=${config.maxBatchItems} maxBatchTotal=${config.maxBatchTotal.toString(10)}`);
  console.log(`domain ${fingerprint.deploymentDomain}`);
  console.log(`checkpoint solid #${fingerprint.checkpointHeight} ${fingerprint.checkpointBlockId}`);
  console.log(`solidHead (evidence) #${head.height} ${head.blockId}`);

  if (state?.txID) {
    state = await resumePendingDeploy(chain, stateFile, state);
  } else if (state) {
    throw Error(`${path.basename(stateFile)} has no txID; inspect it by hand (MANUAL_REVIEW), do not deploy`);
  }

  if (!execute && !state?.txID) {
    console.log('\nPreflight PASS. Nothing was sent. Re-run with --execute to deploy SyncNodeMultiSigVault on Nile.');
    console.log('After deploy: 2/3 owners setCollectionPolicy for the operator; each V owner must still approve(C) for route A.');
  } else {
    if (!state?.txID) {
      if (!execute) throw Error('no pending deploy state; nothing to resume (preflight only)');
      const buildHead = await chain.latestBlock();
      const tx = await chain.buildDeploy({
        ownerHex41: deployer.hex41,
        name: 'SyncNodeMultiSigVault',
        abi: art.abi,
        bytecode: art.evm.bytecode.object.replace(/^0x/, ''),
        parameter,
        feeLimit,
      });
      state = persistPendingDeploy(stateFile, {
        buildId,
        deployerHex41: deployer.hex41,
        configDigest,
        fingerprint,
        buildHeadBlock: buildHead.number,
        txID: tx.txID,
        expiration: tx.raw_data.expiration,
        feeLimit,
        unsignedTx: tx,
        recordedAt: new Date().toISOString(),
      });
      const signer = new TronWeb({ fullHost: NILE_HOST, headers, privateKey: key });
      const signed = await signer.trx.sign(structuredClone(tx));
      if (signed.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex) {
        throw Error('signed deployment differs from the persisted unsignedTx; not sent');
      }
      const sent = await chain.broadcastOnce(signed);
      writeJsonAtomic(stateFile, {
        ...state,
        broadcast: { result: sent.result, code: sent.code ?? null, message: sent.message ?? sent.error ?? null, at: new Date().toISOString() },
      });
      if (sent.result === false) {
        throw Error(
          `node refused the deployment (${sent.code}): ${sent.message}; txID ${tx.txID} kept in ${path.basename(stateFile)} — ` +
            'a new create is built only after confirmed NOT_FOUND past expiration',
        );
      }
      console.log(
        sent.result === true
          ? `sent  ${tx.txID}`
          : `note  broadcast response unknown (${sent.error}); checking the chain for ${tx.txID}, not resending`,
      );
    }

    const r = await waitFinal(chain, state.txID);
    if (!r) throw Error(`outcome of ${state.txID} unknown after ~2 minutes; state kept, query the chain, do not resend`);
    check(
      'SyncNodeMultiSigVault deployment SUCCESS (full node)',
      r.status === 'SUCCESS' && !!r.contractHex41,
      `${state.txID} block ${r.blockNumber} energy ${r.energy} fee ${r.feeSun / 1e6} TRX`,
    );
    const solid = await waitSolidDeployment(chain, state.txID);
    if (!solid) throw Error(`${state.txID} is not solidified yet; re-run later (the state file resumes it), do not resend`);
    check('deployment receipt is solidified (walletsolidity, SUCCESS, CreateSmartContract)', true, `block ${solid.blockNumber} ≤ solid head ${solid.solidHeight}`);
    check('solidified contract address = full-node contract address', solid.contractHex41 === r.contractHex41, solid.contractHex41);

    const vault = normalizeTronAddress(solid.contractHex41);
    const code = await chain.runtimeCode(vault.hex41);
    const refs = art.evm.deployedBytecode.immutableReferences;
    check(
      'vault runtime = build-tvm SyncNodeMultiSigVault (immutables masked)',
      !!code && maskImmutables(code, refs) === maskImmutables(art.evm.deployedBytecode.object, refs),
      code ? ethers.keccak256(code) : 'no code',
    );

    const onChain = await readVaultOnChain(chain, vault.hex41, V, {
      deployerHex41: deployer.hex41,
      operatorHex41: config.operator.hex41,
      ownersHex41: config.owners.map((o) => o.hex41),
    });
    for (const c of vaultDeployChecks({
      config,
      fingerprint: state.fingerprint,
      onChain,
      deployerHex41: deployer.hex41,
    })) {
      check(c.name, c.pass, c.detail);
    }
    for (let i = 0; i < 3; i += 1) {
      check(`isOwner(owner ${i + 1})`, onChain.ownerFlags[`owner${i}`] === true, config.owners[i].base58);
    }

    const runtimeHash = ethers.keccak256(code);
    writeJsonExclusive(manifestFile, {
      network: 'nile',
      chainId: NILE.chainId,
      buildId,
      token: {
        decimals: config.token.decimals,
        hex41: config.token.hex41,
        base58: config.token.base58,
        isTestToken: config.token.isTestToken,
        ...(config.token.isTestToken ? { warning: 'TEST token (SyncNodeNileTestUSDT); not USDT, not evidence of real USDT compatibility' } : {}),
      },
      owners: config.owners.map((o) => o.base58),
      ownersHex41: config.owners.map((o) => o.hex41),
      operator: config.operator.base58,
      operatorHex41: config.operator.hex41,
      maxBatchItems: config.maxBatchItems,
      maxBatchTotal: config.maxBatchTotal.toString(10),
      fingerprint: state.fingerprint,
      hex41: { vault: vault.hex41, deployer: deployer.hex41, token: config.token.hex41 },
      base58: { vault: vault.base58, deployer: deployer.base58, token: config.token.base58 },
      runtimeHashes: { vault: runtimeHash },
      deployment: { txID: state.txID, blockNumber: r.blockNumber, energy: r.energy, feeSun: r.feeSun, feeLimit },
      solidReceipt: { txID: state.txID, blockNumber: solid.blockNumber, solidHeightAtCheck: solid.solidHeight, energy: solid.energy, feeSun: solid.feeSun },
      preflightSolidHeadEvidence: head,
      checks,
      writtenAt: new Date().toISOString(),
      note: 'setCollectionPolicy (2/3) does not replace each V owner approve(vault). Route A needs both.',
    });
    clearPendingDeploy(stateFile, 'deployed');
    console.log(`\nNile SyncNodeMultiSigVault deployment PASS. Manifest: ${path.basename(manifestFile)}`);
    console.log(`  vault        ${vault.base58}`);
    console.log(`  runtimeHash  ${runtimeHash}`);
    console.log(`  domain       ${state.fingerprint.deploymentDomain}`);
  }
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
} finally {
  releaseLock?.();
}
