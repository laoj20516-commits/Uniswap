// One broadcasting process per relayer R. Each instance keeps its own sponsor ledger, so two instances broadcasting
// with the same R could delegate the same staked TRX twice and reclaim each other's view of it. A broadcasting
// server takes an exclusive lock file named after R (outside the repository) and refreshes its mtime as a heartbeat.
// The lock is held only while its PID is alive AND the heartbeat is recent: Windows reuses PIDs quickly, so a PID
// alone cannot prove the original holder still runs. The lock records only the PID, instance, port and time.
import fs from 'node:fs';
import path from 'node:path';
import { defaultKeyDir } from './local-wallet-keyfile.mjs';

const BASE58_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
/** A lock file that cannot be parsed yet may be one another process has just created; treat it as held this long. */
const FRESH_UNREADABLE_MS = 5_000;
export const RELAYER_LOCK_HEARTBEAT_MS = 10_000;
export const RELAYER_LOCK_STALE_MS = 30_000;

export const relayerLockDir = (env = process.env) => path.join(path.dirname(defaultKeyDir(env)), 'relayer-broadcast');

export class RelayerBroadcastLockError extends Error {
  constructor(holder, file) {
    super(holder
      ? `R 已被另一个广播进程占用（PID ${holder.pid}，实例 ${holder.instance ?? 'default'}，端口 ${holder.port ?? '—'}，自 ${holder.acquiredAt ?? '—'}）。请先停止它；该进程停止后约 ${RELAYER_LOCK_STALE_MS / 1000} 秒锁自动失效（文件 ${file}）`
      : `R 的广播锁 ${file} 正在被创建或已损坏；稍后重试，确认无其他广播进程后可删除该文件`);
    this.code = 'BROADCAST_LOCK_HELD';
    this.holder = holder;
    this.file = file;
  }
}

export function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e?.code === 'EPERM';
  }
}

function readHolder(file) {
  try {
    const h = JSON.parse(fs.readFileSync(file, 'utf8'));
    return h && Number.isInteger(h.pid) && h.pid > 0 ? h : null;
  } catch {
    return null;
  }
}

function ageMs(file, nowMs) {
  try { return nowMs() - fs.statSync(file).mtimeMs; } catch { return Infinity; }
}

/**
 * Take R's broadcast lock or throw RelayerBroadcastLockError. Returns { file, release, heartbeat }: the holder calls
 * heartbeat() every RELAYER_LOCK_HEARTBEAT_MS (false = the lock no longer names this process); release removes the
 * file only while it still names this process.
 */
export function acquireRelayerBroadcastLock({ dir, relayerBase58, instance = null, port = null, pid = process.pid, isAlive = pidAlive, nowMs = Date.now }) {
  if (!BASE58_ADDRESS.test(String(relayerBase58))) throw Error('relayer address must be a base58 TRON address');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${relayerBase58}.lock`);
  const body = JSON.stringify({ pid, instance, port, acquiredAt: new Date(nowMs()).toISOString() }) + '\n';
  const touch = () => {
    const t = new Date(nowMs());
    fs.utimesSync(file, t, t);
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let fd;
    try {
      fd = fs.openSync(file, 'wx');
    } catch (e) {
      if (e?.code !== 'EEXIST') throw e;
      const holder = readHolder(file);
      const age = ageMs(file, nowMs);
      if (holder && holder.pid !== pid && isAlive(holder.pid) && age < RELAYER_LOCK_STALE_MS) throw new RelayerBroadcastLockError(holder, file);
      if (!holder && age < FRESH_UNREADABLE_MS) throw new RelayerBroadcastLockError(null, file);
      fs.rmSync(file, { force: true });
      continue;
    }
    try {
      fs.writeFileSync(fd, body);
    } finally {
      fs.closeSync(fd);
    }
    touch();
    const ours = () => readHolder(file)?.pid === pid;
    const heartbeat = () => {
      if (!ours()) return false;
      touch();
      return true;
    };
    const release = () => {
      if (ours()) fs.rmSync(file, { force: true });
    };
    return { file, release, heartbeat };
  }
  throw new RelayerBroadcastLockError(readHolder(file), file);
}
