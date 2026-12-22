import path from 'path';
import { Interface, Log } from 'ethers';
import { loadRuntimeContext, option, writeJson } from './operations/common';
import type { DeploymentManifest } from '../utils/deployments/schema';
import {
  loadCheckpoint,
  saveCheckpoint,
  verifiedStartBlock,
} from './operations/checkpoints';

const FACTORY_EVENTS = new Interface([
  'event SpenderCreated(address indexed owner,address indexed spender)',
  'event SpenderUpgraded(address indexed proxy,address indexed oldImplementation,' +
    'address indexed newImplementation,bytes data)',
  'event UpgradeFailed(address indexed proxy,address indexed targetImplementation,string reason)',
  'event OpsSynced(address indexed oldOps,address indexed newOps,address indexed proxy)',
  'event OpsMappingOverwritten(address indexed newOps,address indexed existingProxy,address indexed newProxy)',
  'event ImplementationApproved(address indexed implementation,uint64 version,bytes32 codeHash)',
  'event ImplementationRevoked(address indexed implementation)',
  'event ImplementationTemplateChanged(address indexed oldImpl,address indexed newImpl)',
  'event ProxyUpgradeTargetSet(address indexed proxy,address indexed oldTarget,address indexed newTarget)',
  'event BatchOperationStarted(uint256 totalSpenders)',
  'event BatchOperationCompleted(uint256 total,uint256 success,uint256 failed)',
  'event UpgradePageProcessed(uint256 indexed cursor,uint256 indexed nextCursor,' +
    'uint256 totalSpenders,uint256 processed)',
  'event RoleGranted(bytes32 indexed role,address indexed account,address indexed sender)',
  'event RoleRevoked(bytes32 indexed role,address indexed account,address indexed sender)',
]);

const NODE_EVENTS = new Interface([
  'event PauseStatusChanged(bool paused,address indexed operator)',
  'event RescueETH(address indexed to,uint256 amount)',
  'event RescueERC20(address indexed token,address indexed to,uint256 amount)',
  'event ConfigUpdate(address indexed oldOps,address indexed newOps)',
  'event RoleGranted(bytes32 indexed role,address indexed account,address indexed sender)',
  'event RoleRevoked(bytes32 indexed role,address indexed account,address indexed sender)',
]);

/** True incidents — fail the poll with exit 2. */
const CRITICAL_SEVERITY = new Set([
  'UpgradeFailed',
  'OpsMappingOverwritten',
  'RescueETH',
  'RescueERC20',
]);

/**
 * Security-relevant but expected during bootstrap / governance.
 * Reported for audit; do not fail the poll by themselves.
 */
const ELEVATED_SEVERITY = new Set([
  'ImplementationTemplateChanged',
  'ProxyUpgradeTargetSet',
  'RoleGranted',
  'RoleRevoked',
]);

type EventSeverity = 'critical' | 'elevated' | 'info';

function severityOf(eventName: string): EventSeverity {
  if (CRITICAL_SEVERITY.has(eventName)) return 'critical';
  if (ELEVATED_SEVERITY.has(eventName)) return 'elevated';
  return 'info';
}

function serialize(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(serialize);
  return value;
}

function decodeLog(log: Log, kind: 'factory' | 'node') {
  const parsed = (kind === 'factory' ? FACTORY_EVENTS : NODE_EVENTS).parseLog({
    topics: [...log.topics],
    data: log.data,
  });
  if (!parsed) return undefined;
  return {
    severity: severityOf(parsed.name),
    contract: kind,
    address: log.address,
    event: parsed.name,
    args: parsed.fragment.inputs.reduce<Record<string, unknown>>(
      (result, input, index) => {
        result[input.name || String(index)] = serialize(parsed.args[index]);
        return result;
      },
      {}
    ),
    blockNumber: log.blockNumber,
    blockHash: log.blockHash,
    transactionHash: log.transactionHash,
    transactionIndex: log.transactionIndex,
    logIndex: log.index,
  };
}

/**
 * First block to scan when no checkpoint exists: the recorded deployment block,
 * or (v3 manifests written before deployment.blockNumber existed) the block of
 * the verified Factory deployment evidence.
 */
function manifestScanStartBlock(manifest: DeploymentManifest): number | undefined {
  if (manifest.deployment.blockNumber !== undefined) {
    return manifest.deployment.blockNumber;
  }
  return manifest.schemaVersion === 3
    ? manifest.evidence.contracts.factory?.blockNumber
    : undefined;
}

async function main(): Promise<void> {
  if (process.argv.includes('--watch')) {
    throw new Error(
      '--watch is intentionally unsupported: run this bounded poll repeatedly so checkpoints remain reorg-safe'
    );
  }
  const context = await loadRuntimeContext();
  const { provider, manifest, chainId } = context;
  const head = await provider.getBlockNumber();
  const confirmations = Math.max(1, manifest.deployment.confirmations);
  const safeHead = head - confirmations;
  if (safeHead < 0) throw new Error('Chain has no sufficiently confirmed block');

  const startOption = option('from-block');
  const manifestStart = manifestScanStartBlock(manifest);
  if (
    !loadCheckpoint(chainId) &&
    startOption === undefined &&
    manifestStart === undefined
  ) {
    throw new Error(
      'No checkpoint or manifest deployment block; pass an approved --from-block'
    );
  }
  const configuredStart = Number(startOption ?? manifestStart ?? 0);
  if (!Number.isSafeInteger(configuredStart) || configuredStart < 0) {
    throw new Error('--from-block must be a non-negative integer');
  }
  const fromBlock = await verifiedStartBlock(
    provider,
    chainId,
    configuredStart
  );
  if (fromBlock > safeHead) {
    console.log(
      JSON.stringify({
        chainId,
        fromBlock,
        safeHead,
        events: [],
        message: 'No confirmed blocks to scan',
      })
    );
    return;
  }

  const maxBlocks = Number(option('max-blocks') ?? 2000);
  if (!Number.isSafeInteger(maxBlocks) || maxBlocks < 1 || maxBlocks > 10000) {
    throw new Error('--max-blocks must be an integer from 1 to 10000');
  }
  const toBlock = Math.min(safeHead, fromBlock + maxBlocks - 1);
  const addresses = [manifest.contracts.factory, ...manifest.nodes];
  const rawLogs = await provider.getLogs({
    address: addresses,
    fromBlock,
    toBlock,
  });
  const factoryAddress = manifest.contracts.factory.toLowerCase();
  const events = rawLogs
    .map(log => {
      try {
        return decodeLog(
          log,
          log.address.toLowerCase() === factoryAddress ? 'factory' : 'node'
        );
      } catch {
        return undefined;
      }
    })
    .filter((event): event is NonNullable<typeof event> => event !== undefined);

  const critical = events.filter(event => event.severity === 'critical').length;
  const elevated = events.filter(event => event.severity === 'elevated').length;
  const report = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    readOnly: true,
    chainId,
    manifestSchemaVersion: manifest.schemaVersion,
    range: {
      fromBlock,
      toBlock,
      confirmations,
      observedHead: head,
      safeHead,
    },
    events,
    summary: {
      total: events.length,
      critical,
      elevated,
      // Backward-compatible alias: former "high" == critical incidents only.
      highSeverity: critical,
    },
  };
  const output =
    option('output') ??
    path.join(
      'results',
      'operations',
      `events-${chainId}-${fromBlock}-${toBlock}.json`
    );
  const outputPath = writeJson(output, report);
  const savedCheckpoint = await saveCheckpoint(provider, chainId, toBlock);
  console.log(
    JSON.stringify(
      { outputPath, checkpoint: savedCheckpoint, summary: report.summary },
      null,
      2
    )
  );
  if (critical > 0) process.exitCode = 2;
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}

export { main, manifestScanStartBlock, CRITICAL_SEVERITY, ELEVATED_SEVERITY, severityOf };
