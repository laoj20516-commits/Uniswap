/**
 * One command from intent to a Safe Transaction Builder file:
 *
 *   npm.cmd run safe:prepare -- --kind <kind> [args]
 *
 * Factory kinds go through the Timelock: encode operation.json, read chain state
 * (operation/predecessor state, upgrade direction, downgrade refusal), then write
 * the Safe schedule bundle. `node-set-ops` (node-level owner call) and `transfer-eth`
 * (plain ETH out of the Safe) are sent by the Safe directly. Config comes from
 * GOVERNANCE_CONFIG, chain reads from GOVERNANCE_RPC_URL; nothing is signed or sent.
 */
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import minimist from 'minimist';
import { Contract, ZeroAddress, ZeroHash, formatEther, getAddress, type Provider } from 'ethers';
import {
  GOVERNANCE_ROLES,
  buildSafeTransactionBuilder,
  buildTimelockPayloads,
  loadGovernanceConfig,
  type GovernanceConfig,
} from '../../utils/governance';
import {
  FACTORY_OPERATION_KINDS,
  buildOperationArtifact,
  describeFactoryCall,
  encodeFactoryOperation,
  timelockOperationState,
  type FactoryOperationKind,
  type ScheduledSpender,
} from '../../utils/governance-operations';
import { createSpenderOwnerOfCall, readCreateSpenderPrediction } from '../ops/spender-address-prediction';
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
import { connectGovernanceRpc, fail, readJson } from './common';
import { buildNodeSetOpsTransaction } from './node-set-ops';
import { buildEthTransferTransaction } from './transfer-eth';

const USAGE = `用法: npm.cmd run safe:prepare -- --kind <类型> [参数] [--name <文件名>] [--out-dir <目录>]

Factory 操作（经 Timelock）:
  create-spender          --owner 0x…（CREATE2：排期时打印并记录新节点地址，执行时复核）
  approve-implementation  --implementation 0x… --version <整数>
  set-template            --implementation 0x…
  canary-set              --node 0x… --implementation 0x…
  canary-clear            --node 0x…
  canary-upgrade          --node 0x… [--initializer initializeV2|initializeV3]
  batch-upgrade-all       （不带 data；有待执行的 initializer 时会被拒绝）
  upgrade-page            --cursor <整数> --page-size <整数> [--initializer initializeV2|initializeV3]
  update-batch-limit      --batch-limit <整数>
  可选 --predecessor <operationId 或 前一笔的 .operation.json>

Safe 直接调用（不经 Timelock）:
  node-set-ops            --node 0x… --ops 0x…
  transfer-eth            --to 0x… --amount <ETH，如 0.01>

默认读取 .env 的 GOVERNANCE_CONFIG 与 GOVERNANCE_RPC_URL；只读链上状态，不签名、不发送。`;

const NETWORK_NAMES: Record<number, string> = { 1: 'mainnet', 11155111: 'sepolia', 31337: 'localhost' };

function isFactoryKind(value: string): value is FactoryOperationKind {
  return (FACTORY_OPERATION_KINDS as string[]).includes(value);
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function resolvePredecessor(value: string | undefined): string | undefined {
  if (!value || !value.toLowerCase().endsWith('.json')) return value;
  const artifact = readJson(path.resolve(value));
  const operationId =
    artifact && typeof artifact === 'object' && 'operationId' in artifact ? artifact.operationId : undefined;
  if (typeof operationId !== 'string') {
    throw new Error(`${value} has no operationId`);
  }
  return operationId;
}

function timestampName(kind: string): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  return `${kind}-${stamp}`;
}

function writeNew(filePath: string, value: unknown): void {
  if (fs.existsSync(filePath)) {
    throw new Error(`${filePath} already exists; pass a different --name`);
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

async function readSafeNonce(config: GovernanceConfig, provider: Provider): Promise<bigint> {
  const safe = new Contract(config.safe, ['function nonce() view returns (uint256)'], provider);
  return BigInt(await safe.getFunction('nonce')());
}

async function readTimelockState(
  config: GovernanceConfig,
  provider: Provider,
  operationId: string,
  blockTimestamp: bigint
): Promise<string> {
  const timelock = new Contract(
    config.timelock,
    ['function getTimestamp(bytes32 id) view returns (uint256)'],
    provider
  );
  const timestamp = BigInt(await timelock.getFunction('getTimestamp')(operationId));
  return timelockOperationState(timestamp, blockTimestamp).state;
}

/**
 * CREATE2 lets the node address be known while the operation waits out minDelay.
 * It is only recorded when nothing scheduled ahead of it can still move it.
 */
async function planCreateSpender(
  config: GovernanceConfig,
  provider: Provider,
  owner: string,
  predecessorPending: boolean
): Promise<{ expectedSpender?: ScheduledSpender; lines: string[]; warnings: string[] }> {
  const factory = new Contract(
    config.factory,
    [
      'function hasRole(bytes32 role, address account) view returns (bool)',
      'function userToSpender(address owner) view returns (address)',
    ],
    provider
  );
  const [timelockIsAdmin, existingNode, prediction] = await Promise.all([
    factory.getFunction('hasRole')(GOVERNANCE_ROLES.factoryAdmin, config.timelock) as Promise<boolean>,
    factory.getFunction('userToSpender')(owner) as Promise<string>,
    readCreateSpenderPrediction(config.factory, owner, provider),
  ]);
  const warnings: string[] = [];
  if (!timelockIsAdmin) {
    warnings.push(
      `Timelock ${config.timelock} 没有 Factory ADMIN_ROLE（仍在 bootstrap 阶段），执行会 revert；` +
        'bootstrap 期间用 node:create'
    );
  }
  if (getAddress(existingNode) !== ZeroAddress) {
    warnings.push(
      `userToSpender(${owner})（按 ops 取最新节点）现指向 ${getAddress(existingNode)}；` +
        '新节点初始 ops = owner，执行后该映射改指新节点（OpsMappingOverwritten）'
    );
  }
  if (!prediction.supported) {
    warnings.push(prediction.reason);
    return { lines: [], warnings };
  }
  if (prediction.ownerNonce !== '0') {
    warnings.push(
      `该 owner 已经通过 Factory 创建过 ${prediction.ownerNonce} 个节点，` +
        `这会是第 ${BigInt(prediction.ownerNonce) + 1n} 个`
    );
  }
  const predictedLine =
    `新节点地址 (CREATE2 预测): ${prediction.address}` +
    `（owner 序号 ${prediction.ownerNonce}，模板 ${prediction.template}）`;
  if (predecessorPending) {
    warnings.push('前置操作尚未执行，它可能改变模板或 owner 序号；预测地址不写入操作文件，执行时才确定');
    return { lines: [`${predictedLine} [仅供参考]`], warnings };
  }
  return {
    expectedSpender: {
      owner: prediction.owner,
      address: prediction.address,
      ownerNonce: prediction.ownerNonce,
      template: prediction.template,
    },
    lines: [
      predictedLine,
      '  已写入操作文件 expectedSpender；Timelock 等待期间可把它交给客户（如作为 Permit2 spender）',
      '  若执行前模板被替换或该 owner 先创建了别的节点，地址会变，governance:execute 会拒绝执行',
    ],
    warnings,
  };
}

async function prepareFactoryOperation(
  config: GovernanceConfig,
  provider: Provider,
  kind: FactoryOperationKind,
  args: minimist.ParsedArgs,
  outDir: string,
  name: string
): Promise<string[]> {
  const operation = encodeFactoryOperation({
    kind,
    factory: config.factory,
    delay: String(config.minDelay),
    owner: optionalString(args.owner),
    node: optionalString(args.node),
    implementation: optionalString(args.implementation),
    implementationVersion: optionalString(args.version),
    batchLimit: optionalString(args['batch-limit']) === undefined ? undefined : Number(args['batch-limit']),
    initializer: optionalString(args.initializer),
    cursor: optionalString(args.cursor) === undefined ? undefined : Number(args.cursor),
    pageSize: optionalString(args['page-size']) === undefined ? undefined : Number(args['page-size']),
    predecessor: resolvePredecessor(optionalString(args.predecessor)),
  });
  const { operationId } = buildTimelockPayloads(operation);

  const latest = await provider.getBlock('latest');
  if (!latest) throw new Error('Unable to read the latest block');
  const blockTimestamp = BigInt(latest.timestamp);
  const ownState = await readTimelockState(config, provider, operationId, blockTimestamp);
  if (ownState !== 'unset') {
    throw new Error(`Operation ${operationId} is already ${ownState} on the Timelock`);
  }
  const predecessorState = operation.predecessor === ZeroHash
    ? undefined
    : await readTimelockState(config, provider, operation.predecessor, blockTimestamp);
  if (predecessorState === 'unset') {
    throw new Error(`Predecessor ${operation.predecessor} is not scheduled on the Timelock`);
  }
  const predecessorPending = predecessorState !== undefined && predecessorState !== 'done';

  const warnings: string[] = [];
  const direction = await analyzeFactoryOperation(config.factory, operation, provider);
  const downgrades = direction?.steps.filter(isDowngrade) ?? [];
  if (direction && !direction.afterConfigChange && !predecessorPending) {
    assertNoDowngrade(direction.steps, {
      networkName: NETWORK_NAMES[config.chainId] ?? String(config.chainId),
      allowDowngrade: process.env.ALLOW_DOWNGRADE,
    });
  } else if (downgrades.length > 0) {
    warnings.push(
      `${direction?.afterConfigChange ? '执行后下一次 Factory 升级' : '按当前状态'}会降级: ` +
        downgrades.map(describeUpgradeStep).join('; ')
    );
  }
  const initializers = direction
    ? await analyzeOperationInitializers(
      direction,
      upgradeDataOfFactoryCall(operation.data),
      createInitializerStateReader(provider)
    )
    : undefined;
  if (initializers) {
    warnings.push(...checkOperationInitializers(initializers, { predecessorPending }));
  }
  if (predecessorPending) {
    warnings.push(`前置操作尚未执行（${predecessorState}）；方向分析按当前链上状态计算`);
  }
  const createOwner = createSpenderOwnerOfCall(operation.data);
  const createPlan = createOwner
    ? await planCreateSpender(config, provider, createOwner, predecessorPending)
    : undefined;
  warnings.push(...(createPlan?.warnings ?? []));
  const artifact = buildOperationArtifact(operation, { expectedSpender: createPlan?.expectedSpender });

  const operationPath = path.join(outDir, `${name}.operation.json`);
  const safePath = path.join(outDir, `${name}.schedule.safe.json`);
  writeNew(operationPath, artifact);
  writeNew(
    safePath,
    buildSafeTransactionBuilder(config, `Governance schedule: ${kind}`, [{
      actor: config.safe,
      to: config.timelock,
      value: '0',
      data: buildTimelockPayloads(operation).schedule,
    }])
  );

  const executeScript = config.chainId === 11155111 ? 'governance:execute:sepolia' : 'governance:execute:<network>';
  return [
    `Factory 调用: ${describeFactoryCall(operation.data)}`,
    `operationId: ${artifact.operationId}`,
    `前置操作: ${operation.predecessor === ZeroHash ? '无' : `${operation.predecessor}（${predecessorState}）`}`,
    `Timelock 延迟: ${config.minDelay} 秒`,
    ...(direction
      ? direction.steps.map(step =>
        `${direction.afterConfigChange ? '执行后下一次升级' : '升级'}: ${describeUpgradeStep(step)}` +
          `${isDowngrade(step) ? ' [降级]' : ''}`)
      : []),
    ...(initializers?.steps.map(step => `initializer: ${describeInitializerStep(step)}`) ?? []),
    ...(createPlan?.lines ?? []),
    ...warnings.map(warning => `警告: ${warning}`),
    `操作文件: ${operationPath}`,
    `Safe 文件: ${safePath}`,
    '',
    '下一步:',
    `  1. Safe Transaction Builder 导入 Safe 文件；目标应为 Timelock ${config.timelock}`,
    '  2. 2/3 签名，最后一人点 Execute',
    `  3. 等满 ${config.minDelay} 秒后，由执行者运行:`,
    `     $env:GOVERNANCE_OPERATION = "${operationPath}"; npm.cmd run ${executeScript}`,
  ];
}

async function prepareNodeSetOps(
  config: GovernanceConfig,
  provider: Provider,
  args: minimist.ParsedArgs,
  outDir: string,
  name: string
): Promise<string[]> {
  const transaction = await buildNodeSetOpsTransaction(config, provider, args.node, args.ops);
  const safePath = path.join(outDir, `${name}.safe.json`);
  writeNew(
    safePath,
    buildSafeTransactionBuilder(config, 'Node set ops', [{
      actor: config.safe,
      to: transaction.to,
      value: '0',
      data: transaction.data,
    }])
  );
  return [
    `节点调用: ${transaction.to}.${transaction.method}(${transaction.newOps})`,
    `当前 ops: ${transaction.currentOps}`,
    `节点实现: ${transaction.implementation}`,
    `已以 Safe ${config.safe} 身份模拟，不会 revert`,
    `Safe 文件: ${safePath}`,
    '',
    '下一步:',
    `  1. Safe Transaction Builder 导入 Safe 文件；目标应为节点 ${transaction.to}`,
    '  2. 2/3 签名，最后一人点 Execute（不经 Timelock，无需等待）',
  ];
}

async function prepareTransferEth(
  config: GovernanceConfig,
  provider: Provider,
  args: minimist.ParsedArgs,
  outDir: string,
  name: string
): Promise<string[]> {
  const transaction = await buildEthTransferTransaction(config.safe, provider, args.to, args.amount);
  const safePath = path.join(outDir, `${name}.safe.json`);
  writeNew(
    safePath,
    buildSafeTransactionBuilder(config, 'Transfer ETH', [{
      actor: config.safe,
      to: transaction.to,
      value: transaction.value.toString(),
      data: '0x',
    }])
  );
  return [
    `转账: ${formatEther(transaction.value)} ETH（${transaction.value} wei）→ ${transaction.to}`,
    `Safe 余额: ${formatEther(transaction.safeBalance)} ETH → ` +
      `${formatEther(transaction.safeBalance - transaction.value)} ETH`,
    ...(transaction.recipientIsContract
      ? ['警告: 收款方是合约，模拟显示它接受 ETH；请确认它有取出 ETH 的方法，否则资金会被锁住']
      : []),
    `Safe 文件: ${safePath}`,
    '',
    '下一步:',
    `  1. Safe Transaction Builder 导入 Safe 文件；核对收款地址 ${transaction.to} 与金额`,
    '  2. 2/3 签名，最后一人点 Execute（gas 由执行人付，转出金额从 Safe 余额扣）',
  ];
}

async function main(): Promise<void> {
  dotenv.config();
  const args = minimist(process.argv.slice(2), {
    string: [
      'kind', 'config', 'node', 'implementation', 'version', 'ops', 'batch-limit', 'predecessor', 'name', 'out-dir',
      'to', 'amount', 'initializer', 'cursor', 'page-size', 'owner',
    ],
    boolean: ['help'],
    alias: { h: 'help' },
  });
  const kind = optionalString(args.kind);
  if (args.help || !kind) {
    console.log(USAGE);
    if (!args.help) process.exitCode = 1;
    return;
  }
  if (kind !== 'node-set-ops' && kind !== 'transfer-eth' && !isFactoryKind(kind)) {
    throw new Error(`Unknown --kind ${kind}\n\n${USAGE}`);
  }
  const configPath = optionalString(args.config) ?? process.env.GOVERNANCE_CONFIG?.trim();
  if (!configPath) {
    throw new Error('Provide --config or set GOVERNANCE_CONFIG in .env');
  }
  const config = loadGovernanceConfig(path.resolve(configPath));
  const provider = await connectGovernanceRpc(config);
  const outDir = path.resolve(optionalString(args['out-dir']) ?? path.join('results', 'governance'));
  const name = optionalString(args.name) ?? timestampName(kind);

  const lines = kind === 'node-set-ops'
    ? await prepareNodeSetOps(config, provider, args, outDir, name)
    : kind === 'transfer-eth'
      ? await prepareTransferEth(config, provider, args, outDir, name)
      : await prepareFactoryOperation(config, provider, kind, args, outDir, name);
  console.log([
    `网络 chainId ${config.chainId}；Safe ${config.safe}；当前 Safe nonce ${await readSafeNonce(config, provider)}`,
    ...lines,
  ].join('\n'));
}

main().catch(fail);
