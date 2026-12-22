/**
 * Encode the Safe -> Timelock payloads to move one or more node proxies one step along the
 * strict line: EmptyLogic -(datanode)-> DataNode -(v2)-> SyncEngineV2 -(v3)-> SyncEngineV3.
 * READ-ONLY: it never sends a transaction. Feed the output to the real Gnosis Safe.
 *
 *   $env:STEP='datanode'|'v2'|'v3'; $env:NODE_PROXY='0x...[,0x...]'; $env:NEW_IMPL=0x...;
 *   $env:OPS='0x...[,0x...]'  (STEP=v2 only); [$env:SALT=0x...]; [$env:MIN_DELAY=172800];
 *   npx hardhat run scripts/propose-upgrade.ts --network sepolia
 *
 * NODE_PROXY (and OPS) accept a comma/space/newline separated list. One proxy emits
 * schedule/execute; many proxies emit a single scheduleBatch/executeBatch so the Safe signs
 * one round for the whole fleet. All proxies must be on the same step, and OPS is either one
 * address (applied to all) or one per proxy.
 *
 * Before encoding it reads (no writes) each node's current version and NEW_IMPL's version, and
 * refuses to propose anything but the next step of the line.
 *
 * Each ProxyAdmin is read from its proxy's ERC-1967 admin slot (set PROXY_ADMIN to skip the read;
 * single-proxy mode only). The init call always rides inside upgradeAndCall, because
 * initializeV2/initializeV3 are ProxyAdmin-only.
 */
import hre, { ethers } from 'hardhat';
import { EmptyLogic__factory, SyncEngineV2__factory, SyncEngineV3__factory } from '../types/generated';
import { buildTimelockProposal, UpgradeCall } from './lib/upgradeProposal';

const ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';

const STEPS = {
  datanode: { from: 'EmptyLogic ', to: 'DataNode ' },
  v2: { from: 'DataNode ', to: 'SyncEngineV2 ' },
  v3: { from: 'SyncEngineV2 ', to: 'SyncEngineV3 ' },
} as const;
type Step = keyof typeof STEPS;

function isStep(value: string): value is Step {
  return Object.prototype.hasOwnProperty.call(STEPS, value);
}

function parseAddrList(name: string): string[] {
  const raw = process.env[name]?.trim();
  if (!raw) {
    throw new Error(`${name} env var is required`);
  }
  return raw
    .split(/[\s,]+/)
    .filter((s) => s.length > 0)
    .map((s) => ethers.getAddress(s));
}

/** One address applied to every proxy, or exactly one address per proxy. */
function resolveOps(count: number): string[] {
  const ops = parseAddrList('OPS');
  if (ops.length === 1) {
    return Array<string>(count).fill(ops[0]);
  }
  if (ops.length !== count) {
    throw new Error(`OPS must be 1 address or ${count} (one per NODE_PROXY); got ${ops.length}`);
  }
  return ops;
}

function initDataFor(step: Step, ops: string | undefined): string {
  switch (step) {
    case 'datanode':
      return '0x';
    case 'v2':
      if (!ops) {
        throw new Error('STEP=v2 requires OPS');
      }
      return SyncEngineV2__factory.createInterface().encodeFunctionData('initializeV2', [ops]);
    case 'v3':
      return SyncEngineV3__factory.createInterface().encodeFunctionData('initializeV3');
  }
}

async function readProxyAdmin(proxyAddr: string, allowOverride: boolean): Promise<string> {
  const override = process.env.PROXY_ADMIN?.trim();
  if (override) {
    if (!allowOverride) {
      throw new Error('PROXY_ADMIN override is only supported with a single NODE_PROXY');
    }
    return ethers.getAddress(override);
  }
  const raw = await ethers.provider.getStorage(proxyAddr, ADMIN_SLOT);
  return ethers.getAddress('0x' + raw.slice(26));
}

async function main(): Promise<void> {
  const stepInput = process.env.STEP?.trim().toLowerCase() ?? '';
  if (!isStep(stepInput)) {
    throw new Error(`STEP must be one of: ${Object.keys(STEPS).join(', ')}`);
  }
  const step = stepInput;
  const proxies = parseAddrList('NODE_PROXY');
  if (new Set(proxies).size !== proxies.length) {
    throw new Error('NODE_PROXY contains duplicate addresses');
  }
  const [newImpl] = parseAddrList('NEW_IMPL');
  const salt = process.env.SALT?.trim() || ethers.id(`syncnode.upgrade.${step}`);
  const minDelay = Number(process.env.MIN_DELAY ?? 2 * 24 * 60 * 60);
  const opsList = step === 'v2' ? resolveOps(proxies.length) : [];

  const newImplVersion = await EmptyLogic__factory.connect(newImpl, ethers.provider).version();
  if (!newImplVersion.startsWith(STEPS[step].to)) {
    throw new Error(`STEP=${step} expects NEW_IMPL to be ${STEPS[step].to.trim()}; it reports "${newImplVersion}"`);
  }

  const nodes: (UpgradeCall & { ops?: string; currentVersion: string })[] = [];
  for (let i = 0; i < proxies.length; i++) {
    const nodeProxy = proxies[i];
    const currentVersion = await EmptyLogic__factory.connect(nodeProxy, ethers.provider).version();
    if (!currentVersion.startsWith(STEPS[step].from)) {
      throw new Error(`STEP=${step} expects ${nodeProxy} on ${STEPS[step].from.trim()}; it reports "${currentVersion}"`);
    }
    const ops = opsList[i];
    nodes.push({
      nodeProxy,
      proxyAdmin: await readProxyAdmin(nodeProxy, proxies.length === 1),
      newImpl,
      initData: initDataFor(step, ops),
      ops,
      currentVersion,
    });
  }

  const proposal = buildTimelockProposal(nodes, salt, minDelay);
  const scheduleFn = proposal.mode === 'batch' ? 'scheduleBatch' : 'schedule';
  const executeFn = proposal.mode === 'batch' ? 'executeBatch' : 'execute';

  // Timelock address is only known from a deployment record; print a placeholder note.
  console.log(JSON.stringify(
    {
      network: hre.network.name,
      mode: proposal.mode,
      inputs: {
        step,
        newImpl,
        newImplVersion,
        salt,
        minDelaySeconds: minDelay,
        nodes: nodes.map(({ nodeProxy, proxyAdmin, ops, currentVersion, initData }) => ({
          nodeProxy,
          proxyAdmin,
          ops,
          currentVersion,
          initData,
        })),
      },
      operationId: proposal.operationId,
      note: `Send both Safe txs to the TimelockController (to = timelock). ${executeFn}() only succeeds after minDelay.`,
      [`safeTx1_${scheduleFn}`]: { to: '<TIMELOCK_ADDRESS>', value: '0', data: proposal.scheduleData },
      [`safeTx2_${executeFn}`]: { to: '<TIMELOCK_ADDRESS>', value: '0', data: proposal.executeData },
      innerUpgradeCalls: proposal.targets.map((to, i) => ({ to, value: '0', data: proposal.payloads[i] })),
    },
    null,
    2,
  ));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
