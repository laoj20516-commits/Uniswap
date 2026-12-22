// Pure helpers for nile-account-v11-create.mjs: atomic JSON persistence, resume decisions for a recorded create
// txID, AccountCreated provenance, and instance-manifest merging. Configuration checks and creation provenance are
// separate facts: a later run that cannot establish the creating transaction never erases evidence already proven.
import fs from 'node:fs';
import path from 'node:path';

/**
 * Writes JSON through a sibling temp file, fsync, then rename.
 *
 * Readers never see a torn destination. Crash / power-loss durability:
 *   - the temp file's data is fsync'd before rename; if fsync throws, the error propagates and the
 *     create script must not broadcast (state is persisted before send);
 *   - a crash after fsync but before rename may leave only the temp sibling — there is no recorded
 *     txID yet, which is safe because nothing was sent;
 *   - on Windows, directory fsync is not portable; after a successful rename NTFS journals the
 *     directory entry, so recovery sees either the previous destination or the new one. That is the
 *     durability boundary this helper claims: file data durable before rename, rename itself covered
 *     by NTFS metadata journaling — not a full POSIX "fsync the directory" guarantee.
 *
 * @param {{ fsyncSync?: (fd: number) => void }} [io]  inject fsync for tests; production uses fs.fsyncSync
 */
export function writeJsonAtomic(file, value, { fsyncSync = (fd) => fs.fsyncSync(fd) } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  let fd;
  let renamed = false;
  try {
    fd = fs.openSync(tmp, 'wx');
    fs.writeFileSync(fd, JSON.stringify(value, null, 2) + '\n');
    fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(tmp, file);
    renamed = true;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch { /* already closed or never opened */ }
    }
    if (!renamed) fs.rmSync(tmp, { force: true });
  }
}

/** Moves a resolved state file aside (never deletes it) so every txID this script recorded stays auditable. */
export function archiveState(file, reason, nowMs = Date.now()) {
  const target = file.replace(/\.json$/, `.${reason}-${nowMs}.json`);
  fs.renameSync(file, target);
  return target;
}

/**
 * What to do with a recorded create txID, given its chain status. Only a txID that is NOT_FOUND after its expiration
 * (plus a minute of slack) may be replaced by a new transaction; every other non-final status means "query only".
 * @returns {{ action: 'resolved' | 'failed' | 'rebuild' | 'wait', reason: string }}
 */
export function resumeDecision({ state, status, nowMs }) {
  if (status === 'SUCCESS') return { action: 'resolved', reason: `recorded create ${state.txID} is SUCCESS` };
  if (status === 'FAILED') return { action: 'failed', reason: `recorded create ${state.txID} FAILED on chain; inspect it before creating again` };
  if (status === 'NOT_FOUND' && Number.isFinite(state.expiration) && nowMs > state.expiration + 60_000) {
    return { action: 'rebuild', reason: `recorded create ${state.txID} expired without reaching the chain` };
  }
  return { action: 'wait', reason: `recorded create ${state.txID} is ${status} and not provably dead; query the chain later, do not resend` };
}

/** AccountCreated(account, …, creator) emitted by `factoryHex41` for `accountEvm` in a TRON receipt's logs, or null. */
export function findAccountCreated({ AF, logs, factoryHex41, accountEvm }) {
  const event = AF.getEvent('AccountCreated');
  for (const log of logs ?? []) {
    if (('41' + String(log.address ?? '').toLowerCase()) !== factoryHex41) continue;
    const topics = (log.topics ?? []).map((t) => '0x' + String(t).toLowerCase().replace(/^0x/, ''));
    if (topics[0] !== event.topicHash) continue;
    const parsed = AF.parseLog({ topics, data: '0x' + String(log.data ?? '').replace(/^0x/, '') });
    if (String(parsed.args.account).toLowerCase() === accountEvm.toLowerCase()) {
      return { creatorHex41: '41' + String(parsed.args.creator).slice(2).toLowerCase() };
    }
  }
  return null;
}

/** Provenance for one observation. `created` is findAccountCreated() on `txID`'s receipt (null when no txID). */
export function provenanceFrom({ discovery, txID, created, submitterHex41, observedAt }) {
  if (txID && created) {
    return {
      discovery,
      createdByThisScript: created.creatorHex41 === submitterHex41,
      createTxID: txID,
      creatorHex41: created.creatorHex41,
      submittedTxID: txID,
      observedAt,
      note: 'AccountCreated for this account found in this transaction\'s receipt',
    };
  }
  if (txID) {
    return {
      discovery,
      createdByThisScript: false,
      createTxID: null,
      creatorHex41: null,
      submittedTxID: txID,
      observedAt,
      note: 'transaction succeeded without AccountCreated for this account (factory reused an existing account); creating tx not established',
    };
  }
  return {
    discovery,
    createdByThisScript: null,
    createTxID: null,
    creatorHex41: null,
    submittedTxID: null,
    observedAt,
    note: 'creating transaction not established by this run — no attribution',
  };
}

const established = (p) => typeof p?.createTxID === 'string' && p.createTxID.length > 0;

/**
 * Merge a new run into the instance manifest. configVerified is replaced by the latest check; provenance is only
 * ever upgraded: an established createTxID is kept when the new run could not establish one, and two different
 * established createTxIDs are a conflict. Observations that did not change provenance are kept in a history list.
 */
export function mergeInstanceManifest(prev, next) {
  if (!prev) return { ...next, provenanceObservations: [next.provenance] };
  if (prev.hex41?.account !== next.hex41?.account) throw Error('instance manifest records a different account; refuse overwrite');
  if (prev.hex41?.factory !== next.hex41?.factory) throw Error('instance manifest records a different factory; refuse overwrite');
  const observations = [...(prev.provenanceObservations ?? (prev.provenance ? [prev.provenance] : [])), next.provenance];
  let provenance = next.provenance;
  if (established(prev.provenance)) {
    if (established(next.provenance) && next.provenance.createTxID !== prev.provenance.createTxID) {
      throw Error(`conflicting createTxID: manifest has ${prev.provenance.createTxID}, this run found ${next.provenance.createTxID}`);
    }
    if (!established(next.provenance)) provenance = prev.provenance;
  }
  return { ...next, provenance, provenanceObservations: observations };
}
