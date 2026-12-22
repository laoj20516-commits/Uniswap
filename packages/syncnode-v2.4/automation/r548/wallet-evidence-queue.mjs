import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

// A single workflow process owns this database. Filesystem publication is
// idempotent by job ID, since a crash may occur before SQLite records completion.
export function openWalletEvidenceQueue(file, write) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS wallet_evidence_jobs (
      sequence INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE,
      created INTEGER NOT NULL, payload TEXT NOT NULL
    )`);
  const insert = db.prepare('INSERT INTO wallet_evidence_jobs(id, created, payload) VALUES (?, ?, ?)');
  const pending = db.prepare('SELECT id, created, payload FROM wallet_evidence_jobs ORDER BY sequence');
  const complete = db.prepare('DELETE FROM wallet_evidence_jobs WHERE id = ?');
  const count = db.prepare('SELECT count(*) AS total FROM wallet_evidence_jobs');
  let chain = Promise.resolve();
  let blocked = false;
  let accepting = true;

  function schedule(job) {
    const result = chain.then(async () => {
      if (blocked) throw Object.assign(new Error('Prior evidence write requires recovery'), { code: 'EVIDENCE_BUSY' });
      try {
        const written = await write({ ...JSON.parse(job.payload), jobId: job.id, jobCreatedAt: job.created });
        complete.run(job.id);
        return written;
      } catch (error) {
        blocked = true;
        throw error;
      }
    });
    chain = result.catch(() => {});
    return result;
  }

  for (const job of pending.iterate()) void schedule(job).catch(() => {});
  return {
    submit(input) {
      if (!accepting || blocked || count.get().total >= 8) {
        throw Object.assign(new Error('Wallet connection evidence queue is unavailable'), { code: 'EVIDENCE_BUSY' });
      }
      const job = { id: randomUUID(), created: Date.now(), payload: JSON.stringify(input) };
      // A single autocommit INSERT, with FULL synchronization, precedes scheduling.
      insert.run(job.id, job.created, job.payload);
      return schedule(job);
    },
    async close() {
      accepting = false;
      await chain;
      db.close();
    },
  };
}
