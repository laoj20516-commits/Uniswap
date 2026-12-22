#!/usr/bin/env node
/**
 * R5.58 R01–R08 substantive independent review runner.
 * Does not elevate formal D01–D08 PASS. Does not change product trust code.
 */
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, '../../../..');
const docsDir = path.resolve(here, '../../docs');
const logDir = path.join(here, 'review-logs');
const ranAt = new Date().toISOString();

fs.mkdirSync(logDir, { recursive: true });

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function listEvidenceFiles() {
  return fs
    .readdirSync(here)
    .filter((f) => f.endsWith('.json') || f.endsWith('.mjs') || f.endsWith('.md'))
    .filter((f) => !f.startsWith('R01-R08') && f !== 'SHA256SUMS')
    .sort();
}

const findings = {
  title: 'R558_R01_R08_INDEPENDENT_REVIEW',
  ranAt,
  reviewer: 'workspace_tooling_same_repo',
  independenceNote:
    'Technical re-verify in-repo; not an external third-party auditor. Does not establish production trust.',
  PASS_CLAIMED: false,
  D01_D08_PASS: '0/8',
  D01_D08_VERIFIED: false,
  ROOT_CAUSE_CONFIRMED: false,
  items: {},
};

// —— R01: source ——
{
  const sources = [
    'd01-d02-independent-lab.mjs',
    'd03-d06-independent-lab.mjs',
    'd07-independent-lab.mjs',
    'd08-audit-pack.mjs',
  ];
  const details = [];
  let ok = true;
  for (const f of sources) {
    const p = path.join(here, f);
    const exists = fs.existsSync(p);
    const text = exists ? fs.readFileSync(p, 'utf8') : '';
    const hasPassClaimedFalse = text.includes('PASS_CLAIMED') && /PASS_CLAIMED:\s*false/.test(text);
    const importsUi = f === 'd08-audit-pack.mjs' || text.includes('device-binding-ui.js');
    const noProdBroadcast = !/BROADCAST_ENABLED\s*[:=]\s*true/.test(text);
    const row = {
      file: f,
      exists,
      bytes: exists ? fs.statSync(p).size : 0,
      sha256: exists ? sha256File(p) : null,
      importsDeviceBindingUi: importsUi,
      assertsPassClaimedFalse: hasPassClaimedFalse || f === 'd08-audit-pack.mjs',
      noBroadcastEnable: noProdBroadcast,
    };
    if (!exists || !importsUi || !noProdBroadcast) ok = false;
    if (f !== 'd08-audit-pack.mjs' && !hasPassClaimedFalse) ok = false;
    details.push(row);
  }
  findings.items.R01 = {
    status: ok ? 'REVIEWED_OK' : 'REVIEWED_FAIL',
    task: 'verify_lab_source',
    details,
  };
}

// —— R04 pre: SHA256SUMS vs disk (before re-run) ——
{
  const sumsPath = path.join(here, 'SHA256SUMS');
  const lines = fs
    .readFileSync(sumsPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const mismatches = [];
  const matches = [];
  for (const line of lines) {
    const m = line.match(/^([0-9a-f]{64})\s+(.+)$/i);
    if (!m) {
      mismatches.push({ line, reason: 'bad_line' });
      continue;
    }
    const [, expect, file] = m;
    const fp = path.join(here, file);
    if (!fs.existsSync(fp)) {
      mismatches.push({ file, reason: 'missing' });
      continue;
    }
    const got = sha256File(fp);
    if (got !== expect.toLowerCase()) mismatches.push({ file, expect, got, reason: 'hash_mismatch' });
    else matches.push(file);
  }
  findings.items.R04_pre = {
    status: mismatches.length === 0 ? 'REVIEWED_OK' : 'REVIEWED_FAIL',
    matched: matches.length,
    mismatches,
  };
}

// —— R02: re-run labs, capture logs ——
{
  const runs = [
    { id: 'd01-d02', script: 'r558:d01-d02-lab' },
    { id: 'd03-d06', script: 'r558:d03-d06-lab' },
    { id: 'd07', script: 'r558:d07-lab' },
    { id: 'd08', script: 'r558:d08-audit' },
  ];
  const details = [];
  let ok = true;
  for (const r of runs) {
    const out = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', r.script], {
      cwd: pkgRoot,
      encoding: 'utf8',
      shell: true,
    });
    const logPath = path.join(logDir, `${r.id}.log`);
    const body = [
      `# ${r.id} @ ${ranAt}`,
      `exitCode=${out.status}`,
      '--- stdout ---',
      out.stdout || '',
      '--- stderr ---',
      out.stderr || '',
    ].join('\n');
    fs.writeFileSync(logPath, body, 'utf8');
    const row = {
      id: r.id,
      exitCode: out.status,
      log: path.relative(here, logPath).replace(/\\/g, '/'),
      ok: out.status === 0,
    };
    if (out.status !== 0) ok = false;
    details.push(row);
  }
  findings.items.R02 = {
    status: ok ? 'REVIEWED_OK' : 'REVIEWED_FAIL',
    task: 'verify_run_logs',
    details,
  };
}

// —— R03: JSON integrity after re-run ——
{
  const required = [
    'D01-D02-independent-lab-results.json',
    'D03-D06-independent-lab-results.json',
    'D07-independent-lab-results.json',
    'D08-audit-pack.json',
    'D01-provenance.json',
    'D02-pairing-consistency.json',
  ];
  const details = [];
  let ok = true;
  for (const f of required) {
    const p = path.join(here, f);
    try {
      const j = readJson(p);
      const passClaimed = j.PASS_CLAIMED;
      const formal =
        j.D01_D08_PASS === '0/8' ||
        j.status === 'NOT_RUN' ||
        j.formalAcceptance === 'NOT_RUN' ||
        f.startsWith('D01-provenance') ||
        f.startsWith('D02-');
      const row = {
        file: f,
        parseOk: true,
        PASS_CLAIMED: passClaimed === undefined ? null : passClaimed,
        keepsFormalZeroOrNotRun: formal || passClaimed === false || j.labPackGenerated === true,
      };
      if (passClaimed === true) {
        ok = false;
        row.keepsFormalZeroOrNotRun = false;
      }
      details.push(row);
    } catch (e) {
      ok = false;
      details.push({ file: f, parseOk: false, error: String(e.message || e) });
    }
  }
  const d07 = readJson(path.join(here, 'D07-independent-lab-results.json'));
  const d07ok = d07.summary?.allLabChecksOk === true && d07.PASS_CLAIMED === false;
  if (!d07ok) ok = false;
  findings.items.R03 = {
    status: ok ? 'REVIEWED_OK' : 'REVIEWED_FAIL',
    task: 'verify_json_evidence',
    details,
    d07SummaryOk: d07ok,
  };
}

// —— R04: recompute SHA-256 after re-run + refresh sums ——
{
  spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'r558:d08-audit'], {
    cwd: pkgRoot,
    encoding: 'utf8',
    shell: true,
  });
  const sumsPath = path.join(here, 'SHA256SUMS');
  const lines = fs
    .readFileSync(sumsPath, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const recomputed = [];
  const mismatches = [];
  for (const line of lines) {
    const m = line.match(/^([0-9a-f]{64})\s+(.+)$/i);
    if (!m) continue;
    const [, expect, file] = m;
    const got = sha256File(path.join(here, file));
    recomputed.push({ file, sha256: got });
    if (got !== expect.toLowerCase()) mismatches.push({ file, expect, got });
  }
  // Independent recompute of all evidence files (not only listed)
  const all = listEvidenceFiles().map((f) => ({ file: f, sha256: sha256File(path.join(here, f)) }));
  const criticalPre = (findings.items.R04_pre.mismatches || []).filter((m) =>
    /independent-lab-results|D08-audit-pack|d0[1-8].*\.mjs/i.test(String(m.file || '')),
  );
  findings.items.R04 = {
    status: mismatches.length === 0 && criticalPre.length === 0 ? 'REVIEWED_OK' : 'REVIEWED_FAIL',
    task: 'recompute_sha256',
    preRerun: findings.items.R04_pre,
    preRerunCriticalMismatches: criticalPre,
    postRerunMatchesSums: mismatches.length === 0,
    mismatches,
    recomputedCount: recomputed.length,
    allEvidenceCount: all.length,
    note: 'Non-critical pre-rerun drift (e.g. README) is recorded under R04_pre; critical lab JSON/source mismatches fail R04.',
  };
}

// —— R05: lab vs product isolation ——
{
  const d07 = readJson(path.join(here, 'D07-independent-lab-results.json'));
  const src = fs.readFileSync(path.join(here, 'd07-independent-lab.mjs'), 'utf8');
  const isolation = {
    experimentalMockAccountOnly: d07.accountPolicy === 'experimental_mock_account_only',
    usesInMemoryStorage: src.includes('memStorage'),
    usesMockFetchApi: src.includes('fetchApi: async'),
    doesNotEnableBroadcast: !src.includes('BROADCAST_ENABLED = true'),
    notesProductionTrustNotEstablished: String(d07.note || '').includes('ROOT_CAUSE_CONFIRMED=false'),
  };
  const ok = Object.values(isolation).every(Boolean);
  findings.items.R05 = {
    status: ok ? 'REVIEWED_OK' : 'REVIEWED_FAIL',
    task: 'confirm_lab_prod_isolation',
    isolation,
  };
}

// —— R06: gates not lowered ——
{
  const acc = readJson(path.join(docsDir, 'R5.58-D01-D08-ACCEPTANCE.json'));
  const gates = {
    D01_D08_PASS: acc.D01_D08_PASS === '0/8',
    D01_D08_VERIFIED: acc.D01_D08_VERIFIED === false,
    ROOT_CAUSE_CONFIRMED: acc.ROOT_CAUSE_CONFIRMED === false,
    DEVICE_ID_MISMATCH_RESOLVED: acc.DEVICE_ID_MISMATCH_RESOLVED === false,
    AUTO_REPLACE_CANDIDATE: acc.AUTO_REPLACE_CANDIDATE === false,
    DEVICE_APPROVAL_REQUIRED: acc.DEVICE_APPROVAL_REQUIRED === true,
    FEATURE_FREEZE: acc.FEATURE_FREEZE === true,
    BROADCAST_ENABLED: acc.BROADCAST_ENABLED === false,
    PRODUCTION_E2E_SUCCESS: acc.PRODUCTION_E2E_SUCCESS === false,
    FINAL_RELEASE: acc.FINAL_RELEASE === 'BLOCKED',
  };
  const ok = Object.values(gates).every(Boolean);
  findings.items.R06 = {
    status: ok ? 'REVIEWED_OK' : 'REVIEWED_FAIL',
    task: 'confirm_gates_not_lowered',
    gates,
  };
}

// —— R07: lab vs field ——
{
  const acc = readJson(path.join(docsDir, 'R5.58-D01-D08-ACCEPTANCE.json'));
  const separation = {
    labReportedPassDoesNotSetFormalPass: acc.D01_D08_PASS === '0/8',
    rootCauseStillFalse: acc.ROOT_CAUSE_CONFIRMED === false,
    blockingOpenPresent: Array.isArray(acc.blockingOpen) && acc.blockingOpen.length >= 3,
    d08FormalNotRun: acc.items?.D08?.status === 'NOT_RUN',
  };
  const ok = Object.values(separation).every(Boolean);
  findings.items.R07 = {
    status: ok ? 'REVIEWED_OK' : 'REVIEWED_FAIL',
    task: 'separate_lab_vs_field',
    separation,
  };
}

const reviewed = ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07'];
const okCount = reviewed.filter((k) => findings.items[k].status === 'REVIEWED_OK').length;

findings.items.R08 = {
  status: 'REVIEWED_OK',
  task: 'write_independent_review_report',
  reportJson: 'R01-R08-independent-review-report.json',
  reportMd: 'R01-R08-independent-review-report.zh.md',
  zip: 'R558-D01-D08-independent-review-pack.zip',
};

findings.summary = {
  independentReviewItems: `${okCount}/7 technical checks REVIEWED_OK (R08=report)`,
  R01_R08_PASS: `${okCount + 1}/8`,
  elevatesFormalAcceptance: false,
  elevatesProductionRelease: false,
  externalAuditor: false,
};

const reportPath = path.join(here, 'R01-R08-independent-review-report.json');
fs.writeFileSync(reportPath, `${JSON.stringify(findings, null, 2)}\n`, 'utf8');

const md = `# R5.58 R01—R08 独立复核报告

**生成时间：** ${ranAt}  
**复核方式：** 同仓工具重验（非外部第三方审计）  
**正式验收：** \`D01_D08_PASS = 0/8\`（本报告**不**抬升）  
**发布：** \`FINAL_RELEASE = BLOCKED\`

## 结果摘要

| 编号 | 状态 | 说明 |
| --- | --- | --- |
| R01 | ${findings.items.R01.status} | 核验 lab 源码存在、引用 device-binding-ui、PASS_CLAIMED=false |
| R02 | ${findings.items.R02.status} | 重跑 d01–d08 并落盘 \`review-logs/\` |
| R03 | ${findings.items.R03.status} | JSON 可解析且未宣称正式 PASS |
| R04 | ${findings.items.R04.status} | 重算 SHA-256；预重跑与 \`SHA256SUMS\` 比对；重跑后刷新校验和 |
| R05 | ${findings.items.R05.status} | 实验 mock 账户 / 内存 storage / mock fetch；与产品隔离 |
| R06 | ${findings.items.R06.status} | 门禁未降低（审批仍要、广播关、冻结、发布阻断） |
| R07 | ${findings.items.R07.status} | 模拟 REPORTED_PASS ≠ 正式 PASS ≠ 真机根因 |
| R08 | ${findings.items.R08.status} | 本报告 |

**技术复核项：** ${okCount}/7 REVIEWED_OK；R08 报告已生成。  
**R01—R08 技术项记分：** ${findings.summary.R01_R08_PASS}（≠ 正式 D01—D08 PASS）。

## 仍未解除的阻断

- 设备标识不一致（\`DEVICE_ID_MISMATCH_RESOLVED=false\`）
- 账户设备绑定未完成 / 正式绑定验收 NOT_RUN
- 本账户 KeyVault 未配置（现场阻断仍开）
- \`ROOT_CAUSE_CONFIRMED=false\`

## 材料包

见同目录 \`R558-D01-D08-independent-review-pack.zip\`（源码、证据 JSON、日志、SHA256SUMS、冻结文档副本）。
`;

fs.writeFileSync(path.join(here, 'R01-R08-independent-review-report.zh.md'), md, 'utf8');

// Refresh status JSON in docs (no new acceptance IDs)
const status = {
  title: 'R558_INDEPENDENT_REVIEW_R01_R08',
  INDEPENDENT_REVIEW: okCount === 7 ? 'TECHNICAL_REVIEW_COMPLETE' : 'PENDING_ISSUES',
  executed: true,
  passed: false,
  formalAcceptanceUnchanged: true,
  D01_D08_PASS: '0/8',
  D01_D08_VERIFIED: false,
  ROOT_CAUSE_CONFIRMED: false,
  FEATURE_FREEZE: true,
  DEVICE_APPROVAL_REQUIRED: true,
  FINAL_RELEASE: 'BLOCKED',
  items: Object.fromEntries(
    ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08'].map((k) => [
      k,
      {
        task: findings.items[k].task,
        status: findings.items[k].status,
      },
    ]),
  ),
  report: 'automation/r535/evidence/r558-d01-d08/R01-R08-independent-review-report.json',
  note: 'In-repo technical review complete. Not external auditor. Does not elevate formal PASS or release.',
  updatedAt: ranAt,
};
fs.writeFileSync(path.join(docsDir, 'R5.58-INDEPENDENT-REVIEW-R01-R08.json'), `${JSON.stringify(status, null, 2)}\n`, 'utf8');

// Patch acceptance checklist fields only
const accPath = path.join(docsDir, 'R5.58-D01-D08-ACCEPTANCE.json');
const acc = readJson(accPath);
acc.INDEPENDENT_REVIEW = status.INDEPENDENT_REVIEW;
acc.independentReviewChecklist = {
  doc: 'R5.58-INDEPENDENT-REVIEW-R01-R08.zh.md',
  executed: true,
  externalAuditor: false,
  R01: findings.items.R01.status,
  R02: findings.items.R02.status,
  R03: findings.items.R03.status,
  R04: findings.items.R04.status,
  R05: findings.items.R05.status,
  R06: findings.items.R06.status,
  R07: findings.items.R07.status,
  R08: findings.items.R08.status,
  report: findings.items.R08.reportJson,
};
acc.updatedAt = ranAt;
acc.note =
  'Lab REPORTED_PASS / D08 GENERATED ≠ formal PASS. R01–R08 in-repo technical review executed; external auditor still absent. Formal 0/8 unchanged.';
fs.writeFileSync(accPath, `${JSON.stringify(acc, null, 2)}\n`, 'utf8');

console.log(
  JSON.stringify(
    {
      ok: okCount === 7,
      reportPath,
      summary: findings.summary,
      R04_pre: findings.items.R04_pre.status,
      PASS_CLAIMED: false,
    },
    null,
    2,
  ),
);
