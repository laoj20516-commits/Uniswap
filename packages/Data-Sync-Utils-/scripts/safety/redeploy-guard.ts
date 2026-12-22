import fs from 'fs';
import path from 'path';
import { getAddress, isAddress } from 'ethers';
import { deploymentManifestPath } from '../../utils/deployments/path';
import type { SupportedChainId } from '../../utils/deployments/schema';

const PUBLIC_NETWORK_CHAIN_IDS: Record<string, SupportedChainId> = {
  mainnet: 1,
  sepolia: 11_155_111,
};

export interface RecordedFactory {
  recordPath: string;
  factory: `0x${string}`;
}

export interface RedeployGuardInput {
  networkName: string;
  /** `deployments/{network}-deployment.json` as written by deploy.ts */
  legacyRecordPath: string;
  /** Root passed to saveDeploymentManifest (resolves deployments/v3/{chainId}.json) */
  manifestRootDirectory: string;
  /** Must equal networkName to redeploy over an existing public deployment */
  allowRedeploy?: string;
  getChainId: () => Promise<number>;
  getCode: (address: `0x${string}`) => Promise<string | undefined>;
  now?: () => Date;
}

export type RedeployGuardResult =
  | { status: 'local' }
  | { status: 'fresh' }
  | { status: 'redeploy'; archived: string[] };

function readRecordedFactory(
  recordPath: string,
  pick: (record: Record<string, unknown>) => unknown
): RecordedFactory | null {
  if (!fs.existsSync(recordPath)) {
    return null;
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(fs.readFileSync(recordPath, 'utf8')) as unknown;
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`无法解析部署记录 ${recordPath}: ${reason}`);
  }
  const factory =
    decoded && typeof decoded === 'object'
      ? pick(decoded as Record<string, unknown>)
      : undefined;
  if (typeof factory !== 'string' || !isAddress(factory)) {
    throw new Error(`部署记录 ${recordPath} 没有有效的 Factory 地址`);
  }
  return { recordPath, factory: getAddress(factory) as `0x${string}` };
}

export function readRecordedFactories(
  legacyRecordPath: string,
  manifestPath: string
): RecordedFactory[] {
  return [
    readRecordedFactory(legacyRecordPath, record => record.spenderFactory),
    readRecordedFactory(manifestPath, record => {
      const contracts = record.contracts;
      return contracts && typeof contracts === 'object'
        ? (contracts as Record<string, unknown>).factory
        : undefined;
    }),
  ].filter((entry): entry is RecordedFactory => entry !== null);
}

function archiveRecords(
  records: RecordedFactory[],
  archiveDirectory: string,
  now: Date
): string[] {
  fs.mkdirSync(archiveDirectory, { recursive: true });
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  return records.map(({ recordPath }) => {
    const parent = path.basename(path.dirname(recordPath));
    const base = path.basename(recordPath, '.json');
    const name = parent === 'deployments' ? base : `${parent}-${base}`;
    const target = path.join(archiveDirectory, `${name}.${stamp}.json`);
    fs.copyFileSync(recordPath, target, fs.constants.COPYFILE_EXCL);
    return target;
  });
}

/**
 * Public networks: refuse to deploy over an existing deployment record unless
 * ALLOW_REDEPLOY names this network; then archive the records before they are
 * overwritten. Runs before any transaction is sent.
 */
export async function assertNoExistingPublicDeployment(
  input: RedeployGuardInput
): Promise<RedeployGuardResult> {
  const expectedChainId = PUBLIC_NETWORK_CHAIN_IDS[input.networkName];
  if (expectedChainId === undefined) {
    return { status: 'local' };
  }
  const chainId = await input.getChainId();
  if (chainId !== expectedChainId) {
    throw new Error(
      `网络 ${input.networkName} 的 RPC 返回 chainId ${chainId}，应为 ${expectedChainId}`
    );
  }

  const records = readRecordedFactories(
    input.legacyRecordPath,
    deploymentManifestPath(expectedChainId, input.manifestRootDirectory, 3)
  );
  if (records.length === 0) {
    return { status: 'fresh' };
  }

  if (input.allowRedeploy === input.networkName) {
    const archiveDirectory = path.join(path.dirname(input.legacyRecordPath), 'archive');
    const now = input.now ? input.now() : new Date();
    return { status: 'redeploy', archived: archiveRecords(records, archiveDirectory, now) };
  }

  const findings: string[] = [];
  for (const { recordPath, factory } of records) {
    const code = await input.getCode(factory);
    const onChain = code && code !== '0x'
      ? '链上有代码'
      : '链上没有代码（RPC/链不匹配或记录已失效）';
    findings.push(`${recordPath}: Factory ${factory} ${onChain}`);
  }
  throw new Error(
    `${input.networkName} 已有部署记录，拒绝重新部署:\n  ${findings.join('\n  ')}\n` +
      `如确需重新部署，在当前 shell 设置 ALLOW_REDEPLOY=${input.networkName}` +
      '（旧记录会先归档到 deployments/archive/）'
  );
}
