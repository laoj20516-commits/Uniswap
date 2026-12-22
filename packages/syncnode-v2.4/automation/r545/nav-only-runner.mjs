/**
 * R5.45 NAV_ONLY runner — sole preferred real-device path for this phase.
 * Order: probeTool → discoverSession → navigateTronLink → evidence → PWA on failure.
 * Does NOT claim V3 export / KeyVault / on-chain success.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createIctrlAdapter } from './ictrl-adapter.mjs';
import { createExportHandoffOrchestrator } from './export-handoff-orchestrator.mjs';
import { createPwaFallbackController } from './fallback-pwa.mjs';
import { createSessionMonitor } from './session-monitor.mjs';
import { buildLiveIctrlDeps } from './live-injections.mjs';

function evidenceDir() {
  return process.env.R545_EVIDENCE_DIR
    || path.join(process.env.USERPROFILE || process.env.HOME || '.', 'SyncNodeEvidence', 'R545');
}

export function writeNavOnlyEvidence(record, {
  dir = evidenceDir(),
  fileName = 'R545_NAV_ONLY.json',
} = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, fileName);
  const body = {
    ...record,
    schema: 1,
    kind: 'syncnode-r545-nav-only-evidence',
    writtenAt: new Date().toISOString(),
    baseline: 'R5.45',
    claims: {
      offlineOrchestrationTests: 'not_a_device_pass',
      navOnlyComplete: record?.result?.NAV_ONLY_COMPLETE === true,
      v3ExportSuccess: false,
      keyVaultReady: false,
      onChainExecuted: false,
    },
    policy: {
      ictrlPreferredWhenReady: true,
      pwaIsFallbackOnly: true,
    },
  };
  fs.writeFileSync(file, `${JSON.stringify(body, null, 2)}\n`);
  return file;
}

/**
 * @param {object} ctx migration-like context { taskId, ownerAddress, ... }
 * @param {object} [opts]
 */
export async function runR545NavOnly(ctx, opts = {}) {
  if (!ctx?.ownerAddress) throw Object.assign(Error('ownerAddress required'), { code: 'PLAN_OWNER' });
  if (!ctx?.taskId) throw Object.assign(Error('taskId required'), { code: 'TASK_REQUIRED' });

  const monitor = opts.monitor || createSessionMonitor();
  const channels = [];
  const deps = buildLiveIctrlDeps(opts.injections || {});
  const ictrl = createIctrlAdapter(deps);
  const orch = createExportHandoffOrchestrator({
    ictrl,
    pwa: opts.pwa || createPwaFallbackController(opts.pwaDeps || {}),
    onChannel: (e) => {
      channels.push(e);
      if (e.channel === 'ICTRL') {
        monitor.transition(ctx.taskId, 'ICTRL_READY', { channel: 'ICTRL' });
        monitor.transition(ctx.taskId, 'ICTRL_NAVIGATING', { channel: 'ICTRL' });
      } else if (e.channel === 'PWA') {
        if (channels.some(entry => entry.channel === 'ICTRL')) {
          monitor.transition(ctx.taskId, 'ICTRL_FAILED', { channel: 'ICTRL' });
        }
        monitor.transition(ctx.taskId, 'PWA_WAITING_HOLDER', { channel: 'PWA' });
      }
      opts.onChannel?.(e);
    },
  });

  monitor.transition(ctx.taskId, 'DISCOVERING');
  let result;
  try {
    result = await orch.preferIctrlOrFallback(ctx, opts);
    if (result.used === 'ICTRL' && result.NAV_ONLY_COMPLETE) {
      monitor.transition(ctx.taskId, 'NAV_ONLY_COMPLETE', { channel: 'ICTRL' });
    }
  } catch (e) {
    monitor.transition(ctx.taskId, 'STOPPED', { error: String(e.message || e) });
    const file = writeNavOnlyEvidence({
      ok: false,
      error: String(e.message || e),
      code: e.code || null,
      channels,
      readiness: null,
      monitor: monitor.snapshot(ctx.taskId),
    }, opts.evidence);
    throw Object.assign(e, { evidenceFile: file });
  }

  const file = writeNavOnlyEvidence({
    ok: result.ok !== false,
    result: {
      preferred: result.preferred,
      used: result.used,
      NAV_ONLY_COMPLETE: result.NAV_ONLY_COMPLETE === true,
      V3_EXPORT_SUCCESS: false,
      HOLDER_EXPORT_CONFIRMED: false,
      channel: result.channel || result.used,
      fallback: result.fallback === true,
      reason: result.reason || null,
      ictrlError: result.ictrlError || null,
      pages: result.pages || null,
      backend: result.backend || null,
    },
    readiness: result.readiness,
    channels,
    monitor: monitor.snapshot(ctx.taskId),
    ctx: {
      taskId: ctx.taskId,
      ownerAddress: ctx.ownerAddress,
      importMode: ctx.importMode || null,
    },
  }, opts.evidence);

  return Object.freeze({
    ...result,
    V3_EXPORT_SUCCESS: false,
    evidenceFile: file,
    monitor: monitor.snapshot(ctx.taskId),
  });
}
