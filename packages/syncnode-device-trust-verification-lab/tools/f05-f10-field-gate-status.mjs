/**
 * F05—F10 gate status (field-gated items). Records honest PENDING vs lab-reported.
 * Never flips FINAL_RELEASE / DEVICE_TRUST_VERIFIED / AT_INDEPENDENT_VERIFIED.
 */
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const v24 = path.resolve(root, '../syncnode-v2.4');
const outDir = path.join(root, 'evidence', 'p0-remediation');

function get(url) {
  return new Promise((resolve) => {
    const req = https.request(url, {method: 'GET', rejectUnauthorized: false, timeout: 8000}, (res) => {
      let text = '';
      res.on('data', (b) => (text += b));
      res.on('end', () => {
        let body = null;
        try {
          body = text ? JSON.parse(text) : null;
        } catch {
          body = {raw: text.slice(0, 200)};
        }
        resolve({status: res.statusCode, headers: res.headers, body});
      });
    });
    req.on('error', (e) => resolve({status: 0, headers: {}, body: {error: String(e.message || e)}}));
    req.end();
  });
}

function readJson(rel) {
  const p = path.join(root, rel);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

const at = readJson('evidence/at-defense/AT01-AT16-CHECK.json');
const kv = readJson('evidence/p0-remediation/FIELD-TRUST-R02-ALIGN.json');
const f04 = readJson('evidence/p0-remediation/F04-VUE-SUPPLY-CHAIN-CHECK.json');

const labKv = spawnSync(process.execPath, ['--test', 'test/p09-lab-keyvault-security.test.mjs'], {
  cwd: root,
  encoding: 'utf8',
  timeout: 120_000,
});
const labKvOk = labKv.status === 0;

const r52 = await get('https://127.0.0.1:8785/api/r52/status');
const indexProbe = await get('https://127.0.0.1:8785/');
const cspHeader =
  indexProbe.headers?.['content-security-policy']
  || indexProbe.headers?.['content-security-policy-report-only']
  || null;
const swPath = path.join(v24, 'web/pwa-dist/service-worker.js');
const swPresent = fs.existsSync(swPath);

const stages = [
  {
    id: 'F05',
    title: 'iPhone Safari 真机测试',
    status: 'PENDING_FIELD',
    note: 'Requires physical Safari session against served pwa-dist; not runnable on this host alone',
  },
  {
    id: 'F06',
    title: 'CSP 安全验证',
    status: cspHeader ? 'REPORTED_HEADER_PRESENT' : 'PENDING_FIELD',
    detail: {
      cspPresent: Boolean(cspHeader),
      cspPreview: typeof cspHeader === 'string' ? cspHeader.slice(0, 160) : null,
      indexStatus: indexProbe.status,
      note: 'Header presence ≠ policy adequacy; independent CSP review still required',
    },
  },
  {
    id: 'F07',
    title: 'Service Worker 验证',
    status: swPresent ? 'REPORTED_ARTIFACT_PRESENT' : 'PENDING_FIELD',
    detail: {
      swPath: 'web/pwa-dist/service-worker.js',
      present: swPresent,
      note: 'Artifact present after pwa:vite:build; Safari SW update/no-mix still FIELD',
    },
  },
  {
    id: 'F08',
    title: '实验密钥边界验证',
    status: labKvOk ? 'REPORTED_PASS_LAB' : 'FAILED',
    detail: {
      labKeyVaultTestExit: labKv.status,
      ACCOUNT_KEYVAULT_CONFIGURED: false,
      REAL_WALLET_KEY_IMPORT: false,
      note: 'Lab synthetic keys only; independent account isolation still required',
    },
  },
  {
    id: 'F09',
    title: '授权防御回归',
    status:
      at?.cases?.filter((c) => ['AT11', 'AT12', 'AT13', 'AT14'].includes(c.id)).every((c) => c.status === 'REPORTED_PASS')
        ? 'REPORTED_PASS_LAB'
        : 'FAILED',
    detail: {
      cases: (at?.cases || [])
        .filter((c) => ['AT11', 'AT12', 'AT13', 'AT14'].includes(c.id))
        .map((c) => ({id: c.id, status: c.status})),
      DEVICE_APPROVAL_REQUIRED: true,
      BROADCAST_ENABLED: false,
    },
  },
  {
    id: 'F10',
    title: '最终独立复核',
    status: 'BLOCKED',
    detail: {
      AT_INDEPENDENT_VERIFIED: '0/16',
      DEVICE_TRUST_VERIFIED: false,
      FINAL_RELEASE: 'BLOCKED',
      formalPassAdded: false,
      f04: f04?.F04 || null,
      priorAlign: Boolean(kv),
      r52: r52.body,
    },
  },
];

const report = {
  id: 'F05-F10-FIELD-GATE-STATUS',
  generatedAt: new Date().toISOString(),
  FIELD_BASELINE: 'SyncNode R5.48 + V2.5 — FIELD VALIDATION BASELINE',
  FEATURE_EXPANSION_THIS_ROUND: false,
  stages,
  DEVICE_TRUST_VERIFIED: false,
  ACCOUNT_KEYVAULT_CONFIGURED: false,
  DEVICE_APPROVAL_REQUIRED: true,
  BROADCAST_ENABLED: false,
  PRODUCTION_E2E_SUCCESS: false,
  FINAL_RELEASE: 'BLOCKED',
  formalPassAdded: false,
  AT_INDEPENDENT_VERIFIED: '0/16',
  note: 'F05 Safari + full CSP/SW field paint remain PENDING. F08/F09 lab-reported only. F10 blocked until independent sign-off.',
};

fs.mkdirSync(outDir, {recursive: true});
fs.writeFileSync(
  path.join(outDir, 'F05-F10-FIELD-GATE-STATUS.json'),
  `${JSON.stringify(report, null, 2)}\n`,
);
console.log(JSON.stringify(report, null, 2));
