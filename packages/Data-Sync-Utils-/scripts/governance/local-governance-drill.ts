/**
 * Local Safe→Timelock→Factory rehearsal on Hardhat (in-process or localhost).
 *
 * The Safe is the official Safe v1.5.0 (SafeL2 singleton + SafeProxyFactory) deployed at its
 * canonical addresses through the Safe singleton factory — byte-identical to Sepolia — with
 * three owners and a 2-of-3 threshold. Every Timelock schedule/cancel is a Transaction Builder
 * file executed through the Safe with two EIP-712 owner signatures.
 *
 * Covers: bootstrap create → handoff → canary approve+set (MultiSendCallOnly batch) / upgrade
 * with initializeV2 (probe refuses the same upgrade without it) → clear → fleet template+batch
 * (MultiSendCallOnly batch) → create-spender via Timelock at its CREATE2-predicted address →
 * schedule+cancel → multisig/role negative checks → validator.
 */
import fs from 'fs';
import path from 'path';
import {
  Contract,
  ContractFactory,
  Interface,
  ZeroAddress,
  id,
  keccak256,
  type Signer,
  type TransactionReceipt,
} from 'ethers';
import { ethers, network } from 'hardhat';
import timelockArtifact from '@openzeppelin/contracts/build/contracts/TimelockController.json';
import {
  GOVERNANCE_ROLES,
  buildSafeTransactionBuilder,
  buildTimelockPayloads,
  type GovernanceConfig,
  type GovernanceOperation,
} from '../../utils/governance';
import { encodeFactoryOperation } from '../../utils/governance-operations';
import {
  SAFE_VERSION,
  SafeOperation,
  buildSafeTransaction,
  createSafe,
  ensureCanonicalSafeContracts,
  executeSafeTransaction,
  executeWithOwners,
  packSafeSignatures,
  parseSafeTransactionBuilderFile,
  readSafeState,
  safeTransactionFromBuilder,
  signSafeTransaction,
  type CanonicalSafeContracts,
  type SafeTransactionData,
} from '../../utils/governance-safe';
import { validateGovernanceTopology } from '../../utils/governance-validation';
import { verifyNodeOwnership } from '../../utils/node-ops-policy';
import { analyzeFactoryOperation, upgradeDataOfFactoryCall } from '../ops/upgrade-direction';
import {
  analyzeOperationInitializers,
  checkOperationInitializers,
  createInitializerStateReader,
} from '../ops/node-initializer';
import {
  assertCreateSpenderReceipt,
  checkCreateSpenderOperation,
  readCreateSpenderPrediction,
  type CreateSpenderCheck,
} from '../ops/spender-address-prediction';

const IMPL_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

function requireHardhatLike(): void {
  if (network.name !== 'hardhat' && network.name !== 'localhost') {
    throw new Error(
      `governance:local-drill only runs on hardhat/localhost (got ${network.name})`
    );
  }
}

async function readImplementation(proxy: string): Promise<string> {
  const raw = await ethers.provider.getStorage(proxy, IMPL_SLOT);
  return ethers.getAddress(`0x${raw.slice(-40)}`);
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

/** `AccessControlUnauthorizedAccount(address,bytes32)`; Hardhat only names it when the ABI is compiled locally. */
const UNAUTHORIZED = ['AccessControlUnauthorizedAccount', '0xe2517d3f'];
/** `TimelockUnexecutedPredecessor(bytes32)`; same naming caveat as above. */
const UNEXECUTED_PREDECESSOR = ['TimelockUnexecutedPredecessor', '0x90a9a618'];

async function expectRevert(
  label: string,
  action: () => Promise<unknown>,
  reason?: string | string[]
): Promise<string> {
  try {
    await action();
  } catch (error: unknown) {
    const message = errorText(error);
    if (reason === undefined) {
      return 'reverted';
    }
    const accepted = Array.isArray(reason) ? reason : [reason];
    const matched = accepted.find(candidate => message.includes(candidate));
    if (!matched) {
      throw new Error(`${label}: expected revert containing ${accepted.join(' | ')}, got: ${message}`);
    }
    return accepted[0];
  }
  throw new Error(`${label}: expected a revert but the transaction succeeded`);
}

async function advance(delaySeconds: number): Promise<void> {
  await ethers.provider.send('evm_increaseTime', [delaySeconds]);
  await ethers.provider.send('evm_mine', []);
}

interface SafeExecutionRecord {
  name: string;
  bundle: string;
  signers: string[];
  operation: 'CALL' | 'DELEGATECALL(MultiSendCallOnly)';
  safeNonce: string;
  safeTxHash: string;
  transactionHash: string;
}

async function main(): Promise<void> {
  requireHardhatLike();
  const delaySeconds = Math.max(
    1,
    Number(process.env.GOVERNANCE_DRILL_DELAY_SECONDS ?? 2)
  );
  const [deployer, ownerA, ownerB, ownerC, executor, outsider, treasury] = await ethers.getSigners();
  if (!deployer || !ownerA || !ownerB || !ownerC || !executor || !outsider || !treasury) {
    throw new Error('Need at least 7 Hardhat signers for the governance drill');
  }
  const treasuryAddress = await treasury.getAddress();
  const chainId = (await ethers.provider.getNetwork()).chainId;

  console.log('=== Local governance drill ===');
  console.log(`network=${network.name} minDelay=${delaySeconds}s`);

  const safeContracts: CanonicalSafeContracts = await ensureCanonicalSafeContracts(deployer);
  const owners = [ownerA, ownerB, ownerC];
  const ownerAddresses = await Promise.all(owners.map(owner => owner.getAddress()));
  const safeAddress = await createSafe(deployer, safeContracts, {
    owners: ownerAddresses,
    threshold: 2,
    saltNonce: BigInt(await ethers.provider.getBlockNumber()),
  });
  const safeStateAtCreation = await readSafeState(ethers.provider, safeAddress);
  console.log(`safe=${safeAddress} (SafeL2 v${safeStateAtCreation.version}, 2-of-3)`);

  const emptyLogic = await (await ethers.getContractFactory('EmptyLogic')).deploy();
  await emptyLogic.waitForDeployment();
  const emptyLogicAddress = await emptyLogic.getAddress();

  const engine = await (
    await ethers.getContractFactory('SyncEngineV2')
  ).deploy(ZeroAddress);
  await engine.waitForDeployment();
  const engineAddress = await engine.getAddress();

  const factory = await (
    await ethers.getContractFactory('SyncNodeFactory')
  ).deploy(
    emptyLogicAddress,
    await deployer.getAddress(),
    await deployer.getAddress()
  );
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();

  const timelockFactory = new ContractFactory(
    timelockArtifact.abi,
    timelockArtifact.bytecode,
    deployer
  );
  const timelock = (await timelockFactory.deploy(
    delaySeconds,
    [safeAddress],
    [await executor.getAddress()],
    await deployer.getAddress()
  )) as Contract;
  await timelock.waitForDeployment();
  const timelockAddress = await timelock.getAddress();

  console.log(`factory=${factoryAddress}`);
  console.log(`timelock=${timelockAddress}`);
  console.log(`executor=${await executor.getAddress()}`);

  // Node owner is the Safe multisig (governance), not an EOA; ops is set to the treasury below.
  await (await factory.createSpender(safeAddress)).wait();
  const node = (await factory.userToSpender(safeAddress)) as string;
  console.log(`node=${node} owner=safe impl=${await readImplementation(node)}`);

  for (const role of [GOVERNANCE_ROLES.defaultAdmin, GOVERNANCE_ROLES.factoryAdmin, GOVERNANCE_ROLES.factoryUpgrader]) {
    await (await factory.grantRole(role, timelockAddress)).wait();
  }
  for (const role of [GOVERNANCE_ROLES.factoryAdmin, GOVERNANCE_ROLES.factoryUpgrader, GOVERNANCE_ROLES.defaultAdmin]) {
    await (await factory.renounceRole(role, await deployer.getAddress())).wait();
  }
  await (
    await timelock.renounceRole(GOVERNANCE_ROLES.defaultAdmin, await deployer.getAddress())
  ).wait();

  const config: GovernanceConfig = {
    chainId: Number(chainId),
    safe: safeAddress,
    timelock: timelockAddress,
    factory: factoryAddress,
    deployer: await deployer.getAddress(),
    timelockAdmin: await deployer.getAddress(),
    minDelay: delaySeconds,
    executors: [await executor.getAddress()],
    allowOpenExecutor: false,
    safeOwners: ownerAddresses,
    safeThreshold: 2,
    safeCodeHash: safeStateAtCreation.proxyCodeHash,
    timelockCodeHash: keccak256(await ethers.provider.getCode(timelockAddress)),
    treasury: treasuryAddress,
  };

  const opsDir = path.join(process.cwd(), 'results', 'governance', 'drill-ops');
  fs.mkdirSync(opsDir, { recursive: true });
  const safeExecutions: SafeExecutionRecord[] = [];

  const writeOpArtifacts = (
    name: string,
    operation: GovernanceOperation,
    payloads: ReturnType<typeof buildTimelockPayloads>
  ): void => {
    fs.writeFileSync(
      path.join(opsDir, `${name}.operation.json`),
      `${JSON.stringify(operation, null, 2)}\n`
    );
    fs.writeFileSync(
      path.join(opsDir, `${name}.payload.json`),
      `${JSON.stringify(
        {
          operationId: payloads.operationId,
          schedule: payloads.schedule,
          execute: payloads.execute,
          cancel: payloads.cancel,
        },
        null,
        2
      )}\n`
    );
  };

  /** Writes the Transaction Builder file, reloads it from disk, and executes it through the Safe. */
  const loadBundle = (name: string, calls: string[]): { file: string; data: SafeTransactionData } => {
    const bundle = buildSafeTransactionBuilder(
      config,
      name,
      calls.map(data => ({ actor: config.safe, to: config.timelock, value: '0', data }))
    );
    const file = path.join(opsDir, `safe-builder-${name}.json`);
    fs.writeFileSync(file, `${JSON.stringify(bundle, null, 2)}\n`);
    const reloaded = parseSafeTransactionBuilderFile(JSON.parse(fs.readFileSync(file, 'utf8')) as unknown);
    return { file, data: safeTransactionFromBuilder(reloaded, config.safe, chainId, safeContracts) };
  };

  const viaSafe = async (name: string, calls: string[], signers: [Signer, Signer]): Promise<void> => {
    const { file, data } = loadBundle(name, calls);
    const result = await executeWithOwners(signers, signers[1], config.safe, data);
    safeExecutions.push({
      name,
      bundle: path.relative(process.cwd(), file).replace(/\\/g, '/'),
      signers: await Promise.all(signers.map(signer => signer.getAddress())),
      operation: data.operation === 0 ? 'CALL' : 'DELEGATECALL(MultiSendCallOnly)',
      safeNonce: result.transaction.nonce.toString(),
      safeTxHash: result.safeTxHash,
      transactionHash: result.receipt.hash,
    });
  };

  const scheduleAndExecute = async (
    name: string,
    operation: GovernanceOperation,
    signers: [Signer, Signer],
    beforeExecute?: () => Promise<void>
  ): Promise<TransactionReceipt> => {
    const payloads = buildTimelockPayloads(operation);
    writeOpArtifacts(name, operation, payloads);
    await viaSafe(`schedule-${name}`, [payloads.schedule], signers);
    await advance(delaySeconds);
    await beforeExecute?.();
    const receipt = await (await executor.sendTransaction({ to: timelockAddress, data: payloads.execute })).wait();
    if (!receipt) throw new Error(`${name}: missing execute receipt`);
    return receipt;
  };

  // SyncEngineV2 is first approved post-handoff: approve-implementation + chained canary-set
  // are scheduled atomically in one MultiSendCallOnly batch.
  const approveEngine = encodeFactoryOperation({
    kind: 'approve-implementation',
    factory: factoryAddress,
    delay: delaySeconds,
    implementation: engineAddress,
    implementationVersion: 2,
    salt: id('drill-approve-implementation'),
  });
  const approveEnginePayloads = buildTimelockPayloads(approveEngine);
  const canarySet = encodeFactoryOperation({
    kind: 'canary-set',
    factory: factoryAddress,
    delay: delaySeconds,
    node,
    implementation: engineAddress,
    predecessor: approveEnginePayloads.operationId,
    salt: id('drill-canary-set'),
  });
  const canarySetPayloads = buildTimelockPayloads(canarySet);
  writeOpArtifacts('approve-implementation', approveEngine, approveEnginePayloads);
  writeOpArtifacts('canary-set', canarySet, canarySetPayloads);
  await viaSafe(
    'schedule-canary-rollout',
    [approveEnginePayloads.schedule, canarySetPayloads.schedule],
    [ownerA, ownerB]
  );
  await advance(delaySeconds);
  const canaryPredecessorEnforced = await expectRevert(
    'canary-set before its approve-implementation predecessor',
    async () => (await executor.sendTransaction({ to: timelockAddress, data: canarySetPayloads.execute })).wait(),
    UNEXECUTED_PREDECESSOR
  );
  await (await executor.sendTransaction({ to: timelockAddress, data: approveEnginePayloads.execute })).wait();
  const engineApproval = (await factory.implementations(engineAddress)) as { approved: boolean; version: bigint };
  if (!engineApproval.approved || engineApproval.version !== 2n) {
    throw new Error(
      'Timelock approve-implementation expected approved v2, got ' +
        `approved=${String(engineApproval.approved)} version=${engineApproval.version}`
    );
  }
  await (await executor.sendTransaction({ to: timelockAddress, data: canarySetPayloads.execute })).wait();
  const canaryOverride = (await factory.proxyUpgradeTarget(node)) as string;
  if (canaryOverride.toLowerCase() !== engineAddress.toLowerCase()) {
    throw new Error(`Canary override expected ${engineAddress}, got ${canaryOverride}`);
  }

  const initializerReader = createInitializerStateReader(ethers.provider);
  /** Same initializer check governance:execute runs before sending (settled state). */
  const probeInitializers = async (operation: GovernanceOperation): Promise<void> => {
    const direction = await analyzeFactoryOperation(factoryAddress, operation, ethers.provider);
    if (!direction) throw new Error('Expected a Factory upgrade operation');
    checkOperationInitializers(
      await analyzeOperationInitializers(
        direction,
        upgradeDataOfFactoryCall(operation.data),
        initializerReader
      ),
      { predecessorPending: false }
    );
  };

  const initializerProbeEnforced = await expectRevert(
    'canary-upgrade without the pending initializeV2',
    () => probeInitializers(encodeFactoryOperation({
      kind: 'canary-upgrade',
      factory: factoryAddress,
      delay: delaySeconds,
      node,
      salt: id('drill-canary-upgrade-no-initializer'),
    })),
    '拒绝升级'
  );
  const canaryUpgrade = encodeFactoryOperation({
    kind: 'canary-upgrade',
    factory: factoryAddress,
    delay: delaySeconds,
    node,
    initializer: 'initializeV2',
    salt: id('drill-canary-upgrade'),
  });
  await probeInitializers(canaryUpgrade);
  await scheduleAndExecute('canary-upgrade', canaryUpgrade, [ownerB, ownerC]);
  const afterCanary = await readImplementation(node);
  if (afterCanary.toLowerCase() !== engineAddress.toLowerCase()) {
    throw new Error(`Canary upgrade expected ${engineAddress}, got ${afterCanary}`);
  }
  const initializedAfterCanary = await initializerReader.initializedVersion(node);
  if (initializedAfterCanary !== 2n) {
    throw new Error(`Canary upgrade expected initialized v2, got v${initializedAfterCanary}`);
  }

  // Clear canary override
  await scheduleAndExecute(
    'canary-clear',
    encodeFactoryOperation({
      kind: 'canary-clear',
      factory: factoryAddress,
      delay: delaySeconds,
      node,
      salt: id('drill-canary-clear'),
    }),
    [ownerA, ownerC]
  );
  const override = (await factory.proxyUpgradeTarget(node)) as string;
  if (override !== ZeroAddress) {
    throw new Error(`Expected cleared canary override, got ${override}`);
  }

  // Fleet rollout: template + batch upgrade scheduled atomically in one MultiSendCallOnly batch,
  // with the batch upgrade chained on the template operation.
  const setTemplate = encodeFactoryOperation({
    kind: 'set-template',
    factory: factoryAddress,
    delay: delaySeconds,
    implementation: engineAddress,
    salt: id('drill-set-template'),
  });
  const setTemplatePayloads = buildTimelockPayloads(setTemplate);
  const batchUpgrade = encodeFactoryOperation({
    kind: 'batch-upgrade-all',
    factory: factoryAddress,
    delay: delaySeconds,
    predecessor: setTemplatePayloads.operationId,
    salt: id('drill-batch-upgrade'),
  });
  const batchPayloads = buildTimelockPayloads(batchUpgrade);
  writeOpArtifacts('set-template', setTemplate, setTemplatePayloads);
  writeOpArtifacts('batch-upgrade-all', batchUpgrade, batchPayloads);
  await viaSafe('schedule-fleet-rollout', [setTemplatePayloads.schedule, batchPayloads.schedule], [ownerA, ownerB]);
  await advance(delaySeconds);
  const predecessorEnforced = await expectRevert(
    'batch-upgrade before its predecessor',
    async () => (await executor.sendTransaction({ to: timelockAddress, data: batchPayloads.execute })).wait()
  );
  await (await executor.sendTransaction({ to: timelockAddress, data: setTemplatePayloads.execute })).wait();
  await probeInitializers(batchUpgrade);
  await (await executor.sendTransaction({ to: timelockAddress, data: batchPayloads.execute })).wait();

  // Post-handoff node creation: ADMIN_ROLE is Timelock-only, and CREATE2 fixes the node
  // address when the operation is prepared, before minDelay elapses.
  const directCreateBlocked = await expectRevert(
    'deployer createSpender after handoff',
    async () => (await factory.createSpender(safeAddress)).wait(),
    UNAUTHORIZED
  );
  const createPrediction = await readCreateSpenderPrediction(factoryAddress, safeAddress, ethers.provider);
  if (!createPrediction.supported) throw new Error(createPrediction.reason);
  const expectedSpender = {
    owner: createPrediction.owner,
    address: createPrediction.address,
    ownerNonce: createPrediction.ownerNonce,
    template: createPrediction.template,
  };
  const createSpenderOp = encodeFactoryOperation({
    kind: 'create-spender',
    factory: factoryAddress,
    delay: delaySeconds,
    owner: safeAddress,
    salt: id('drill-create-spender'),
  });
  const checkCreateSpender = () => checkCreateSpenderOperation({
    factory: factoryAddress,
    data: createSpenderOp.data,
    expected: expectedSpender,
    provider: ethers.provider,
  });
  const createChecks: CreateSpenderCheck[] = [];
  const createReceipt = await scheduleAndExecute('create-spender', createSpenderOp, [ownerA, ownerC], async () => {
    const check = await checkCreateSpender();
    if (check) createChecks.push(check);
  });
  const [createCheck] = createChecks;
  if (!createCheck) throw new Error('create-spender pre-execute check did not run');
  const timelockNode = assertCreateSpenderReceipt(createCheck, factoryAddress, createReceipt.logs);
  const staleCreateRefused = await expectRevert(
    'create-spender whose CREATE2 address moved after scheduling',
    checkCreateSpender,
    '拒绝执行'
  );

  // Separation of duties: the node owner (Safe) assigns a distinct treasury as ops (owner ≠ ops).
  // config() is onlyOwner, so it runs as a direct Safe call to each node, approved 2-of-3.
  const setOpsData = new Interface(['function config(address _ops)'])
    .encodeFunctionData('config', [treasuryAddress]);
  for (const [name, target] of [['node-set-ops-treasury', node], ['timelock-node-set-ops-treasury', timelockNode]]) {
    const opsResult = await executeWithOwners(
      [ownerA, ownerC],
      ownerA,
      safeAddress,
      { to: target, value: 0n, data: setOpsData, operation: SafeOperation.Call }
    );
    safeExecutions.push({
      name,
      bundle: '(direct Safe call to node.config)',
      signers: [await ownerA.getAddress(), await ownerC.getAddress()],
      operation: 'CALL',
      safeNonce: opsResult.transaction.nonce.toString(),
      safeTxHash: opsResult.safeTxHash,
      transactionHash: opsResult.receipt.hash,
    });
  }
  const nodeOwnership = await verifyNodeOwnership(ethers.provider, node, {
    owner: safeAddress,
    ops: treasuryAddress,
  });
  const timelockNodeOwnership = await verifyNodeOwnership(ethers.provider, timelockNode, {
    owner: safeAddress,
    ops: treasuryAddress,
  });

  // Schedule then cancel (Safe is the canceller)
  const toCancel = encodeFactoryOperation({
    kind: 'update-batch-limit',
    factory: factoryAddress,
    delay: delaySeconds,
    batchLimit: 33,
    salt: id('drill-cancel-me'),
  });
  const cancelPayloads = buildTimelockPayloads(toCancel);
  writeOpArtifacts('cancel-target', toCancel, cancelPayloads);
  await viaSafe('schedule-cancel-target', [cancelPayloads.schedule], [ownerB, ownerC]);
  await viaSafe('cancel', [cancelPayloads.cancel], [ownerA, ownerC]);
  await advance(delaySeconds);
  const cancelledBlocked = await expectRevert(
    'cancelled operation execute',
    async () => (await executor.sendTransaction({ to: timelockAddress, data: cancelPayloads.execute })).wait()
  );
  if ((await factory.batchUpgradeLimit()) === 33n) {
    throw new Error('batch limit changed despite cancel');
  }

  // Multisig negative checks against a fresh schedule
  const probeOp = encodeFactoryOperation({
    kind: 'update-batch-limit',
    factory: factoryAddress,
    delay: delaySeconds,
    batchLimit: 40,
    salt: id('drill-outsider'),
  });
  const probePayloads = buildTimelockPayloads(probeOp);
  writeOpArtifacts('outsider-probe', probeOp, probePayloads);
  const { data: probeData } = loadBundle('schedule-outsider-probe', [probePayloads.schedule]);
  const probeNonce = (await readSafeState(ethers.provider, config.safe)).nonce;
  const probeTx = buildSafeTransaction(probeData, probeNonce);
  const sign = (signer: Signer) => signSafeTransaction(signer, chainId, config.safe, probeTx);

  const singleSignature = await expectRevert(
    'Safe execution with 1 of 3 signatures',
    async () => executeSafeTransaction(ownerA, config.safe, probeTx, packSafeSignatures([await sign(ownerA)])),
    'GS020'
  );
  const outsiderSignature = await expectRevert(
    'Safe execution signed by an owner and a non-owner',
    async () => executeSafeTransaction(
      outsider,
      config.safe,
      probeTx,
      packSafeSignatures([await sign(ownerA), await sign(outsider)])
    ),
    'GS026'
  );
  const signaturesA = await sign(ownerA);
  const signaturesB = await sign(ownerB);
  const sortedPair = packSafeSignatures([signaturesA, signaturesB]);
  const unsortedPair = `0x${sortedPair.slice(132)}${sortedPair.slice(2, 132)}`;
  const unsortedSignatures = await expectRevert(
    'Safe execution with owner signatures out of order',
    () => executeSafeTransaction(ownerA, config.safe, probeTx, unsortedPair),
    'GS026'
  );
  const probeExecution = await executeSafeTransaction(ownerB, config.safe, probeTx, sortedPair);
  safeExecutions.push({
    name: 'schedule-outsider-probe',
    bundle: 'results/governance/drill-ops/safe-builder-schedule-outsider-probe.json',
    signers: [signaturesA.owner, signaturesB.owner],
    operation: 'CALL',
    safeNonce: probeTx.nonce.toString(),
    safeTxHash: probeExecution.safeTxHash,
    transactionHash: probeExecution.receipt.hash,
  });
  const replayBlocked = await expectRevert(
    'replay of an executed Safe transaction',
    () => executeSafeTransaction(ownerB, config.safe, probeTx, sortedPair),
    'GS026'
  );
  const ownerBypassBlocked = await expectRevert(
    'Safe owner scheduling on the Timelock directly',
    async () => (await ownerA.sendTransaction({ to: timelockAddress, data: cancelPayloads.schedule })).wait(),
    UNAUTHORIZED
  );
  await advance(delaySeconds);
  const outsiderExecuteBlocked = await expectRevert(
    'outsider Timelock execute',
    async () => (await outsider.sendTransaction({ to: timelockAddress, data: probePayloads.execute })).wait(),
    UNAUTHORIZED
  );

  const version = await (
    await ethers.getContractAt('SyncEngineV2', node)
  ).version();

  const validation = await validateGovernanceTopology(ethers.provider, config);
  const failedChecks = validation.checks.filter(check => !check.ok);
  if (!validation.topologyReady || !validation.renunciationComplete) {
    throw new Error(`Governance validator rejected the drill topology: ${JSON.stringify(failedChecks)}`);
  }

  const safeState = await readSafeState(ethers.provider, config.safe);
  const outDir = path.join(process.cwd(), 'results', 'governance');
  fs.mkdirSync(outDir, { recursive: true });
  const configOut = path.join(outDir, 'localhost-drill-config.json');
  const evidenceOut = path.join(outDir, 'localhost-drill-evidence.json');
  fs.writeFileSync(configOut, `${JSON.stringify(config, null, 2)}\n`);
  fs.writeFileSync(
    evidenceOut,
    `${JSON.stringify(
      {
        status: 'passed',
        network: network.name,
        chainId: config.chainId,
        delaySeconds,
        safe: {
          address: safeState.address,
          version: safeState.version,
          expectedVersion: SAFE_VERSION,
          singleton: safeState.singleton,
          fallbackHandler: safeState.fallbackHandler,
          proxyCodeHash: safeState.proxyCodeHash,
          owners: safeState.owners,
          threshold: safeState.threshold.toString(),
          nonce: safeState.nonce.toString(),
          canonicalContracts: Object.fromEntries(
            Object.values(safeContracts).map(contract => [
              contract.name,
              { address: contract.address, codeHash: contract.codeHash },
            ])
          ),
        },
        emptyLogic: emptyLogicAddress,
        engine: engineAddress,
        node,
        nodeSeparation: {
          owner: nodeOwnership.owner,
          ops: nodeOwnership.ops,
          separated: nodeOwnership.separated,
          ownerIsSafe: nodeOwnership.owner === safeState.address,
          opsIsTreasury: nodeOwnership.ops === treasuryAddress,
        },
        timelockCreatedNode: {
          owner: expectedSpender.owner,
          predictedBeforeScheduling: expectedSpender.address,
          ownerNonce: expectedSpender.ownerNonce,
          template: expectedSpender.template,
          created: timelockNode,
          matchesPrediction: timelockNode === expectedSpender.address,
          separated: timelockNodeOwnership.separated,
        },
        implementationAfterUpgrade: afterCanary,
        initializedVersionAfterUpgrade: initializedAfterCanary.toString(),
        version,
        steps: [
          'canary-rollout (MultiSendCallOnly: approve-implementation + canary-set)',
          'canary-upgrade',
          'canary-clear',
          'fleet-rollout (MultiSendCallOnly: set-template + batch-upgrade-all)',
          'create-spender (Timelock; CREATE2 address recorded before scheduling, re-checked before execute)',
          'node-set-ops-treasury (Safe → node.config on both nodes, owner ≠ ops)',
          'schedule-cancel',
          'multisig-negative-checks',
          'outsider-blocked',
          'validator',
        ],
        safeExecutions,
        negativeChecks: {
          singleSignature,
          outsiderSignature,
          unsortedSignatures,
          replayBlocked,
          ownerBypassBlocked,
          outsiderExecuteBlocked,
          cancelledBlocked,
          predecessorEnforced,
          canaryPredecessorEnforced,
          initializerProbeEnforced,
          directCreateBlocked,
          staleCreateRefused,
        },
        validator: {
          topologyReady: validation.topologyReady,
          renunciationComplete: validation.renunciationComplete,
          checks: validation.checks.length,
          nodeSeparation: validation.observations.nodeSeparation,
        },
        artifactsDir: opsDir,
      },
      null,
      2
    )}\n`
  );

  console.log(`Wrote ${configOut}`);
  console.log(`Wrote ${evidenceOut}`);
  console.log(`Wrote drill ops under ${opsDir}`);
  console.log('✅ Local governance drill passed');
}

main().catch(error => {
  console.error(errorText(error));
  process.exitCode = 1;
});
