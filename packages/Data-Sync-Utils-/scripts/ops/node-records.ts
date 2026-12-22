import fs from 'fs';
import path from 'path';
import { getAddress, isAddress } from 'ethers';
import {
  deploymentManifestPath,
  loadDeploymentEvidenceManifest,
  saveDeploymentManifest,
  type SupportedChainId,
} from '../../utils/deployments';

export type NodeRecordOutcome = 'added' | 'already-recorded' | 'no-record' | 'other-factory';

export interface NodeRecordResult {
  /** `deployments/{network}-deployment.json` (spenders), read by node:verify and audit. */
  legacy: NodeRecordOutcome;
  /** `deployments/v3/{chainId}.json` (nodes), read by ops:readiness and audit. */
  manifest: NodeRecordOutcome;
}

function isSupportedChainId(chainId: number): chainId is SupportedChainId {
  return chainId === 1 || chainId === 11_155_111 || chainId === 31_337;
}

function sameAddress(left: unknown, right: string): boolean {
  return typeof left === 'string' && isAddress(left) && getAddress(left) === getAddress(right);
}

function recordInLegacyFile(recordPath: string, factory: string, node: string): NodeRecordOutcome {
  if (!fs.existsSync(recordPath)) return 'no-record';
  const decoded: unknown = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
  if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
    throw new Error(`Deployment record ${recordPath} is not a JSON object`);
  }
  const record: Record<string, unknown> = { ...decoded };
  if (!sameAddress(record.spenderFactory, factory)) return 'other-factory';
  const spenders = Array.isArray(record.spenders)
    ? record.spenders.filter((entry): entry is string => typeof entry === 'string')
    : [];
  if (spenders.some(entry => sameAddress(entry, node))) return 'already-recorded';
  record.spenders = [...spenders, node];
  fs.writeFileSync(recordPath, JSON.stringify(record, null, 2));
  return 'added';
}

function recordInManifest(
  rootDirectory: string,
  chainId: number,
  factory: string,
  node: string
): NodeRecordOutcome {
  if (!isSupportedChainId(chainId)) return 'no-record';
  if (!fs.existsSync(deploymentManifestPath(chainId, rootDirectory, 3))) return 'no-record';
  const manifest = loadDeploymentEvidenceManifest(chainId, rootDirectory);
  if (!sameAddress(manifest.contracts.factory, factory)) return 'other-factory';
  if (manifest.nodes.some(entry => sameAddress(entry, node))) return 'already-recorded';
  saveDeploymentManifest({ ...manifest, nodes: [...manifest.nodes, node] }, rootDirectory);
  return 'added';
}

/**
 * Adds a node created by a governance-executed createSpender to the local
 * deployment records, as node:create does for nodes it creates. Records that
 * belong to another Factory (an archived or parallel deployment) stay untouched.
 */
export function recordCreatedNode(input: {
  rootDirectory: string;
  networkName: string;
  chainId: number;
  factory: string;
  node: string;
}): NodeRecordResult {
  const node = getAddress(input.node);
  const factory = getAddress(input.factory);
  return {
    legacy: recordInLegacyFile(
      path.join(input.rootDirectory, 'deployments', `${input.networkName}-deployment.json`),
      factory,
      node
    ),
    manifest: recordInManifest(input.rootDirectory, input.chainId, factory, node),
  };
}
