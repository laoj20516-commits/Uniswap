import fs from 'fs';
import path from 'path';
import type { Provider } from 'ethers';

export interface EventCheckpoint {
  schemaVersion: 1;
  chainId: number;
  nextBlock: number;
  verifiedBlock: number;
  verifiedBlockHash: string;
  updatedAt: string;
}

export function checkpointPath(chainId: number): string {
  return path.resolve('results', 'operations', 'checkpoints', `${chainId}.json`);
}

function decodeCheckpoint(value: unknown, chainId: number): EventCheckpoint {
  if (typeof value !== 'object' || value === null) throw new Error('Checkpoint must be an object');
  const candidate = value as Partial<EventCheckpoint>;
  if (
    candidate.schemaVersion !== 1 ||
    candidate.chainId !== chainId ||
    !Number.isSafeInteger(candidate.nextBlock) ||
    !Number.isSafeInteger(candidate.verifiedBlock) ||
    typeof candidate.verifiedBlockHash !== 'string' ||
    !/^0x[0-9a-fA-F]{64}$/.test(candidate.verifiedBlockHash) ||
    typeof candidate.updatedAt !== 'string'
  ) {
    throw new Error(`Invalid or cross-chain checkpoint for chain ${chainId}`);
  }
  return candidate as EventCheckpoint;
}

export function loadCheckpoint(chainId: number): EventCheckpoint | undefined {
  const filePath = checkpointPath(chainId);
  if (!fs.existsSync(filePath)) return undefined;
  return decodeCheckpoint(JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown, chainId);
}

export async function verifiedStartBlock(
  provider: Provider,
  chainId: number,
  fallback: number
): Promise<number> {
  const checkpoint = loadCheckpoint(chainId);
  if (!checkpoint) return fallback;
  const block = await provider.getBlock(checkpoint.verifiedBlock);
  if (!block || block.hash !== checkpoint.verifiedBlockHash) {
    // Hardhat / Anvil ephemeral chains rewrite history on every restart.
    if (isEphemeralLocalChain(chainId)) {
      clearCheckpoint(chainId);
      console.warn(
        `Local chain ${chainId} checkpoint stale at block ` +
          `${checkpoint.verifiedBlock}; reset and resuming from ${fallback}`
      );
      return fallback;
    }
    throw new Error(
      `Reorg detected at checkpoint block ${checkpoint.verifiedBlock}; ` +
        `remove ${checkpointPath(chainId)} only after incident review`
    );
  }
  return checkpoint.nextBlock;
}

function isEphemeralLocalChain(chainId: number): boolean {
  return chainId === 31337 || process.env.OPS_ALLOW_LOCAL_CHECKPOINT_RESET === '1';
}

export function clearCheckpoint(chainId: number): void {
  const filePath = checkpointPath(chainId);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

export async function saveCheckpoint(
  provider: Provider,
  chainId: number,
  verifiedBlock: number
): Promise<string> {
  const block = await provider.getBlock(verifiedBlock);
  if (!block?.hash) throw new Error(`Cannot checkpoint unavailable block ${verifiedBlock}`);
  const checkpoint: EventCheckpoint = {
    schemaVersion: 1,
    chainId,
    nextBlock: verifiedBlock + 1,
    verifiedBlock,
    verifiedBlockHash: block.hash,
    updatedAt: new Date().toISOString(),
  };
  const filePath = checkpointPath(chainId);
  const directory = path.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(checkpoint, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
    mode: 0o600,
  });
  fs.renameSync(temporaryPath, filePath);
  return filePath;
}
