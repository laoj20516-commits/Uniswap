import path from 'path';
import { Contract, Interface, getAddress, isAddress } from 'ethers';
import {
  NODE_ABI,
  loadRuntimeContext,
  option,
  requireOption,
  writeJson,
  type RuntimeContext,
} from './common';

const emergencyInterface = new Interface([
  'function emergencyPause()',
  'function unpause()',
  'function rescueETH(address to)',
  'function rescueERC20(address token,address to)',
]);

export type EmergencyAction = 'pause' | 'unpause' | 'rescue-eth' | 'rescue-erc20';

export const EMERGENCY_ACTIONS: readonly EmergencyAction[] = [
  'pause',
  'unpause',
  'rescue-eth',
  'rescue-erc20',
] as const;

export function parseEmergencyAction(raw: string): EmergencyAction {
  if (!(EMERGENCY_ACTIONS as readonly string[]).includes(raw)) {
    throw new Error('--action must be pause, unpause, rescue-eth, or rescue-erc20');
  }
  return raw as EmergencyAction;
}

export function requireAddress(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing required --${name} option`);
  if (!isAddress(value)) throw new Error(`--${name} must be a valid address`);
  return getAddress(value);
}

export function assertNodeInManifest(
  nodes: string[],
  nodeAddress: string,
  chainId: number
): void {
  const normalized = getAddress(nodeAddress);
  if (!nodes.some(node => getAddress(node) === normalized)) {
    throw new Error(`Node ${normalized} is not in chain ${chainId} manifest`);
  }
}

export function assertPausePreconditions(
  action: EmergencyAction,
  paused: boolean
): void {
  if (action === 'pause' && paused) throw new Error('Node is already paused');
  if (action === 'unpause' && !paused) throw new Error('Node is not paused');
}

export function encodeEmergencyCalldata(
  action: EmergencyAction,
  recipient?: string,
  token?: string
): string {
  if (action === 'pause') {
    return emergencyInterface.encodeFunctionData('emergencyPause');
  }
  if (action === 'unpause') {
    return emergencyInterface.encodeFunctionData('unpause');
  }
  if (action === 'rescue-eth') {
    if (!recipient) throw new Error('Missing required --to option');
    return emergencyInterface.encodeFunctionData('rescueETH', [recipient]);
  }
  if (!recipient) throw new Error('Missing required --to option');
  if (!token) throw new Error('Missing required --token option');
  return emergencyInterface.encodeFunctionData('rescueERC20', [token, recipient]);
}

export interface EmergencyPlanInput {
  chainId: number;
  manifestSchemaVersion: number;
  action: EmergencyAction;
  nodeAddress: string;
  owner: string;
  paused: boolean;
  recipient?: string;
  token?: string;
  generatedAt?: string;
}

export interface UnsignedEmergencyPlan {
  schemaVersion: 1;
  generatedAt: string;
  chainId: number;
  manifestSchemaVersion: number;
  status: 'unsigned';
  broadcast: false;
  authorityModel: 'node-owner-only';
  guardian: null;
  action: EmergencyAction;
  preconditions: {
    nodeInChainManifest: true;
    currentPausedState: boolean;
    observedOwner: string;
    requiredSigner: string;
    recipient: string | null;
    token: string | null;
  };
  transaction: {
    from: string;
    to: string;
    value: '0';
    data: string;
  };
  instructions: string[];
}

export function buildUnsignedEmergencyPlan(
  input: EmergencyPlanInput
): UnsignedEmergencyPlan {
  assertPausePreconditions(input.action, input.paused);
  const nodeAddress = getAddress(input.nodeAddress);
  const owner = getAddress(input.owner);
  const recipient = input.recipient ? getAddress(input.recipient) : undefined;
  const token = input.token ? getAddress(input.token) : undefined;
  const data = encodeEmergencyCalldata(input.action, recipient, token);

  return {
    schemaVersion: 1,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    chainId: input.chainId,
    manifestSchemaVersion: input.manifestSchemaVersion,
    status: 'unsigned',
    broadcast: false,
    authorityModel: 'node-owner-only',
    guardian: null,
    action: input.action,
    preconditions: {
      nodeInChainManifest: true,
      currentPausedState: input.paused,
      observedOwner: owner,
      requiredSigner: owner,
      recipient: recipient ?? null,
      token: token ?? null,
    },
    transaction: {
      from: owner,
      to: nodeAddress,
      value: '0',
      data,
    },
    instructions: [
      'Independently verify chain ID, node owner, calldata, balances, and destination.',
      'Obtain incident-commander and owner approval under the emergency runbook.',
      'Sign and broadcast outside this repository; this tool never sends transactions.',
      'Record the transaction hash and post-action checks in the incident log.',
    ],
  };
}

export async function planFromContext(
  context: RuntimeContext,
  action: EmergencyAction,
  nodeAddress: string,
  recipient?: string,
  token?: string
): Promise<UnsignedEmergencyPlan> {
  assertNodeInManifest(context.manifest.nodes, nodeAddress, context.chainId);
  const node = new Contract(nodeAddress, NODE_ABI, context.provider);
  const owner = getAddress(await node.owner());
  let paused = false;
  try {
    paused = Boolean(await node.paused());
  } catch {
    if (action === 'pause' || action === 'unpause') {
      throw new Error(
        `Node ${nodeAddress} has no Pausable surface (DataNode phase); upgrade to SyncEngine first`
      );
    }
  }
  return buildUnsignedEmergencyPlan({
    chainId: context.chainId,
    manifestSchemaVersion: context.manifest.schemaVersion,
    action,
    nodeAddress,
    owner,
    paused,
    recipient,
    token,
  });
}

async function main(): Promise<void> {
  const context = await loadRuntimeContext();
  const action = parseEmergencyAction(requireOption('action'));
  const nodeAddress = requireAddress('node', requireOption('node'));
  const recipient = action.startsWith('rescue-')
    ? requireAddress('to', option('to'))
    : undefined;
  const token =
    action === 'rescue-erc20'
      ? requireAddress('token', option('token'))
      : undefined;

  const plan = await planFromContext(
    context,
    action,
    nodeAddress,
    recipient,
    token
  );
  const output =
    option('output') ??
    path.join(
      'results',
      'operations',
      `emergency-plan-${context.chainId}-${nodeAddress}-${Date.now()}.json`
    );
  console.log(writeJson(output, plan));
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}

export { main, emergencyInterface };
