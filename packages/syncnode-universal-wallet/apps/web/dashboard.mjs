import { compatibilitySnapshot } from '../../packages/compatibility-status/index.mjs';
import { buildAuditReport } from './audit-report.mjs';

const $ = (id) => document.getElementById(id);

async function announcedProviders() {
  try {
    const mod = await import('/workflow/wallet-discovery.mjs');
    const found = await mod.discoverTronWallets({ window, timeoutMs: 300 });
    return found.map((row) => ({
      name: row.info?.name ?? 'unknown',
      rdns: row.info?.rdns ?? null,
      source: row.source,
    }));
  } catch {
    return [];
  }
}

async function refresh() {
  $('status').textContent = '正在读取本页公开 Provider 公告…';
  const announcements = await announcedProviders();
  const snapshot = compatibilitySnapshot({
    host: {
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      maxTouchPoints: navigator.maxTouchPoints,
      standalone: navigator.standalone === true,
    },
    announcements,
    network: null,
    session: { connected: false, qrShown: false },
  });
  const report = buildAuditReport({ lab: null });
  $('report').textContent = JSON.stringify({ snapshot, report }, null, 2);
  $('status').textContent = announcements.length
    ? `本页收到 ${announcements.length} 个 Provider 公告。目录中的其他钱包仍未记为已安装。`
    : '本页没有收到 Provider 公告。这不等于设备未安装钱包。';
}

$('refresh').addEventListener('click', () => { void refresh(); });
void refresh();
