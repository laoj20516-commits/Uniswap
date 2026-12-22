/**
 * Execute a scheduled Timelock operation from an allowlisted executor EOA.
 *
 * Flow: governance:encode-operation → governance:safe-builder --kind schedule
 * → Safe signs/executes → wait minDelay → this script.
 *
 * `hardhat run` does not forward CLI flags, so inputs come from the
 * environment: GOVERNANCE_CONFIG and GOVERNANCE_OPERATION (operation.json).
 * Without PUBLIC_NETWORK_CONFIRM the write policy rejects the send; the
 * operation state is still printed, so the script doubles as a status probe.
 *
 * Factory upgrade calls are checked against the registry versions of each
 * node's live and target implementation; a downgrade is refused (even in
 * probe mode, so it surfaces before scheduling) unless ALLOW_DOWNGRADE names
 * this network. Template/override changes upgrade nothing, so they only warn
 * when the next upgrade after execution would downgrade a node.
 *
 * Upgrade calls must also carry exactly the reinitializer each node still needs
 * (initializeV2 / initializeV3, read from the node's Initializable version);
 * calldata that would skip a pending reinitializer or rerun one is refused.
 *
 * A pending predecessor is reported and blocks the send. The direction and
 * initializer checks read current chain state, so while the predecessor is
 * pending they only warn.
 *
 * createSpender deploys with CREATE2. When safe:prepare recorded the address as
 * `expectedSpender`, it is re-predicted here and a moved address is refused
 * (also in probe mode); after execution SpenderCreated must match it, and the
 * node is added to the local deployment records when they belong to this Factory.
 */
import path from 'path';
import { ethers, network } from 'hardhat';
import { Contract, ZeroAddress, ZeroHash } from 'ethers';
import {
  GOVERNANCE_ROLES,
  buildTimelockPayloads,
  loadGovernanceConfig,
  parseOperation,
} from '../../utils/governance';
import { parseExpectedSpender, timelockOperationState } from '../../utils/governance-operations';
import { assertCreateSpenderReceipt, checkCreateSpenderOperation } from '../ops/spender-address-prediction';
import { recordCreatedNode } from '../ops/node-records';
import {
  analyzeFactoryOperation,
  assertNoDowngrade,
  describeUpgradeStep,
  isDowngrade,
  upgradeDataOfFactoryCall,
} from '../ops/upgrade-direction';
import {
  analyzeOperationInitializers,
  checkOperationInitializers,
  createInitializerStateReader,
  describeInitializerStep,
} from '../ops/node-initializer';
import { assertHardhatSignerWriteAllowed } from '../safety/hardhat-write-policy';
import { fail, readJson } from './common';

const timelockAbi = [
  'function hasRole(bytes32 role,address account) view returns (bool)',
  'function getTimestamp(bytes32 id) view returns (uint256)',
];

function requireEnvPath(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return path.resolve(value);
}

async function main(): Promise<void> {
  const config = loadGovernanceConfig(requireEnvPath('GOVERNANCE_CONFIG'));
  const artifact = readJson(requireEnvPath('GOVERNANCE_OPERATION'));
  const operation = parseOperation(artifact, config.minDelay);
  const expectedSpender = parseExpectedSpender(artifact);
  const chainId = (await ethers.provider.getNetwork()).chainId;
  if (chainId !== BigInt(config.chainId)) {
    throw new Error(
      `RPC chainId ${chainId} does not match governance config chainId ${config.chainId}`
    );
  }

  const [signer] = await ethers.getSigners();
  if (!signer) {
    throw new Error(`Hardhat network ${network.name} has no configured signer`);
  }
  const signerAddress = await signer.getAddress();
  const timelock = new Contract(config.timelock, timelockAbi, ethers.provider);
  const isExecutor =
    (await timelock.hasRole(GOVERNANCE_ROLES.executor, signerAddress)) ||
    (await timelock.hasRole(GOVERNANCE_ROLES.executor, ZeroAddress));
  if (!isExecutor) {
    throw new Error(`Signer ${signerAddress} does not hold Timelock EXECUTOR_ROLE`);
  }

  const payloads = buildTimelockPayloads(operation);
  const latestBlock = await ethers.provider.getBlock('latest');
  if (!latestBlock) {
    throw new Error('Unable to read the latest block');
  }
  const state = timelockOperationState(
    (await timelock.getTimestamp(payloads.operationId)) as bigint,
    BigInt(latestBlock.timestamp)
  );
  const predecessorState = operation.predecessor === ZeroHash
    ? undefined
    : timelockOperationState(
      (await timelock.getTimestamp(operation.predecessor)) as bigint,
      BigInt(latestBlock.timestamp)
    ).state;
  const predecessorPending = predecessorState !== undefined && predecessorState !== 'done';
  const direction = await analyzeFactoryOperation(config.factory, operation, ethers.provider);
  const initializers = direction
    ? await analyzeOperationInitializers(
      direction,
      upgradeDataOfFactoryCall(operation.data),
      createInitializerStateReader(ethers.provider)
    )
    : undefined;
  console.log(JSON.stringify({
    operationId: payloads.operationId,
    timelock: config.timelock,
    target: operation.target,
    executor: signerAddress,
    ...state,
    ...(predecessorState && {
      predecessor: { operationId: operation.predecessor, state: predecessorState },
    }),
    ...(direction && {
      [direction.afterConfigChange ? 'nextUpgradeDirection' : 'upgradeDirection']:
        direction.steps.map(step => ({
          step: describeUpgradeStep(step),
          downgrade: isDowngrade(step),
        })),
    }),
    ...(initializers && {
      initializers: initializers.steps.map(describeInitializerStep),
    }),
  }, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value), 2));

  if (state.state === 'done') {
    console.log('Operation already executed; nothing to send');
    return;
  }
  const pendingPredecessorNote = predecessorPending
    ? `\n前置操作 ${operation.predecessor} 尚未执行（${predecessorState}）；以上按当前链上状态计算，前置执行后结果可能不同`
    : '';
  if (direction?.afterConfigChange) {
    const downgrades = direction.steps.filter(isDowngrade);
    if (downgrades.length > 0) {
      console.warn(
        `警告：执行后，下一次 Factory 升级会降级以下节点（届时升级会被拒绝）:\n  ${
          downgrades.map(describeUpgradeStep).join('\n  ')}\n` +
          '如需新节点使用该模板，先用 canary-set 把这些节点钉在当前实现上' +
          pendingPredecessorNote
      );
    }
  } else if (direction && predecessorPending) {
    const downgrades = direction.steps.filter(isDowngrade);
    if (downgrades.length > 0) {
      console.warn(
        `警告：按当前状态，以下节点会被降级:\n  ${
          downgrades.map(describeUpgradeStep).join('\n  ')}${pendingPredecessorNote}`
      );
    }
  } else if (direction) {
    assertNoDowngrade(direction.steps, {
      networkName: network.name,
      allowDowngrade: process.env.ALLOW_DOWNGRADE,
    });
  }
  if (initializers) {
    for (const warning of checkOperationInitializers(initializers, { predecessorPending })) {
      console.warn(`警告：${warning}${pendingPredecessorNote}`);
    }
  }
  const createSpender = await checkCreateSpenderOperation({
    factory: config.factory,
    data: operation.data,
    expected: predecessorPending ? undefined : expectedSpender,
    provider: ethers.provider,
  });
  if (createSpender) {
    const { prediction } = createSpender;
    console.log(
      prediction.supported
        ? `createSpender(${createSpender.owner}) 将部署到 ${prediction.address}` +
            `（owner 序号 ${prediction.ownerNonce}，模板 ${prediction.template}）` +
            `${createSpender.expected ? '，与排期时记录一致' : '；操作文件未记录 expectedSpender'}` +
            pendingPredecessorNote
        : `createSpender(${createSpender.owner})：${prediction.reason}`
    );
  }
  if (state.state === 'unset') {
    throw new Error('Operation is not scheduled on the Timelock; execute the Safe schedule bundle first');
  }
  if (state.state === 'waiting') {
    throw new Error(`Operation is not ready; ${state.secondsRemaining}s remaining`);
  }
  if (predecessorPending) {
    throw new Error(
      `Predecessor ${operation.predecessor} is ${predecessorState}; execute it first (the Timelock would revert)`
    );
  }

  await assertHardhatSignerWriteAllowed(
    `Timelock execute ${payloads.operationId}`,
    signer
  );
  const response = await signer.sendTransaction({
    to: config.timelock,
    value: operation.value,
    data: payloads.execute,
  });
  console.log(`execute tx: ${response.hash}`);
  const receipt = await response.wait();
  if (!receipt || receipt.status !== 1) {
    throw new Error(`Timelock execute reverted: ${response.hash}`);
  }
  const after = timelockOperationState(
    (await timelock.getTimestamp(payloads.operationId)) as bigint,
    BigInt(latestBlock.timestamp)
  );
  if (after.state !== 'done') {
    throw new Error(`Execute mined but operation state is ${after.state}`);
  }
  console.log(`Operation ${payloads.operationId} executed in block ${receipt.blockNumber}`);
  if (createSpender) {
    const node = assertCreateSpenderReceipt(createSpender, config.factory, receipt.logs);
    console.log(`新节点: ${node}${createSpender.prediction.supported ? '（与 CREATE2 预测一致）' : ''}`);
    const recorded = recordCreatedNode({
      rootDirectory: process.cwd(),
      networkName: network.name,
      chainId: Number(chainId),
      factory: config.factory,
      node,
    });
    console.log(`本地部署记录: ${network.name}-deployment.json ${recorded.legacy}；v3 manifest ${recorded.manifest}`);
  }
}

main().catch(fail);
