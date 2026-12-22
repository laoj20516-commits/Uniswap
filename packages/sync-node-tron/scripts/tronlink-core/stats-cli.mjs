#!/usr/bin/env node
/**
 * userStatistics operator CLI.
 *
 *   node scripts/tronlink-core/stats-cli.mjs status
 *   node scripts/tronlink-core/stats-cli.mjs consent [--scope local_only|local_and_report] [--chains tron]
 *   node scripts/tronlink-core/stats-cli.mjs report
 *   node scripts/tronlink-core/stats-cli.mjs pending
 *
 * Runtime still needs SYNCNODE_TRONLINK_STATS=1 (and consent) for hooks to record.
 */
import {
  createUserStatisticsService,
  defaultStatsDataDir,
  resolveUserStatisticsPolicy,
  writeConsentFile,
} from './user-statistics-node.mjs';

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  if (i < 0 || i + 1 >= process.argv.length) return fallback;
  return process.argv[i + 1];
}

const cmd = process.argv[2] || 'status';
const env = process.env;
const dataDir = arg('--dir') || defaultStatsDataDir(env);

if (cmd === 'status') {
  const policy = resolveUserStatisticsPolicy(env, {dataDir});
  const svc = createUserStatisticsService({env, dataDir});
  const pending = svc.enabled ? await svc.pendingCounts() : {assets: 0, transactions: 0};
  console.log(JSON.stringify({...svc.status(), pending, policyReason: policy.reason || null}, null, 2));
  process.exit(svc.enabled ? 0 : 2);
}

if (cmd === 'consent') {
  const scope = arg('--scope', 'local_only');
  const chains = (arg('--chains', 'tron') || 'tron').split(/[,;\s]+/).filter(Boolean);
  const by = arg('--by', 'operator');
  const consent = writeConsentFile(dataDir, {scope, chains, acceptedBy: by});
  console.log(JSON.stringify({ok: true, dataDir, consent, next: 'Set SYNCNODE_TRONLINK_STATS=1 to enable recording'}, null, 2));
  process.exit(0);
}

if (cmd === 'report') {
  const svc = createUserStatisticsService({env, dataDir});
  if (!svc.enabled) {
    console.error(JSON.stringify({ok: false, reason: svc.disabledReason || 'STATS_DISABLED', dataDir}, null, 2));
    process.exit(2);
  }
  const out = await svc.reportXY();
  const pending = await svc.pendingCounts();
  console.log(JSON.stringify({...out, pending}, null, 2));
  process.exit(0);
}

if (cmd === 'pending') {
  const svc = createUserStatisticsService({env, dataDir});
  if (!svc.enabled) {
    console.error(JSON.stringify({ok: false, reason: svc.disabledReason}, null, 2));
    process.exit(2);
  }
  console.log(JSON.stringify(await svc.pendingCounts(), null, 2));
  process.exit(0);
}

console.error(`Unknown command: ${cmd}
Usage: status | consent | report | pending`);
process.exit(1);
