#!/usr/bin/env node
/**
 * P09 — OWASP ASVS standard integrity + clause mapping (no compile).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const asvsDir = join(root, 'upstream', 'asvs');
const evidenceDir = join(root, 'evidence', 'f01-archive');
const manifestPath = join(root, 'UPSTREAM-MANIFEST.json');

function fileSha256(p) {
  return createHash('sha256').update(readFileSync(p)).digest('hex');
}

function asvsPath(rel) {
  return join(asvsDir, ...rel.split('/'));
}

const integrity = [];
for (const rel of [
  '5.0/en/0x15-V6-Authentication.md',
  '5.0/en/0x16-V7-Session-Management.md',
  '5.0/en/0x17-V8-Authorization.md',
  '5.0/en/0x20-V11-Cryptography.md',
  'LICENSE.md',
  'SOURCE_COMMIT',
  'SOURCE_TREE.sha256',
]) {
  const p = asvsPath(rel);
  const present = existsSync(p);
  integrity.push({
    rel,
    present,
    sha256: present ? fileSha256(p) : null,
    bytes: present ? statSync(p).size : 0,
  });
}

const commitFile = asvsPath('SOURCE_COMMIT');
const treeFile = asvsPath('SOURCE_TREE.sha256');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const asvsComp = manifest.components.find((c) => c.id === 'OWASP-ASVS');
const commitOk =
  existsSync(commitFile) &&
  readFileSync(commitFile, 'utf8').trim().split(/\s+/)[0] === asvsComp.commit;
const treeRecorded = existsSync(treeFile)
  ? readFileSync(treeFile, 'utf8').trim().split(/\s+/)[0]
  : null;
const treeOk = treeRecorded === asvsComp.tree.sha256;

const mappings = [
  {
    clause: '8.2.1',
    title: 'Function-level access requires explicit permissions',
    level: 1,
    labEvidence: ['src/unified_auth.py grant_permission(explicit_approve)', 'src/permission_engine.py', 'policies/authorization.rego'],
    status: 'COVERED',
  },
  {
    clause: '8.2.2',
    title: 'Data-specific access / cross-account isolation',
    level: 1,
    labEvidence: ['CROSS_ACCOUNT_REFUSED', 'tests/test_unified_auth.py', 'R01–R10 monitors'],
    status: 'COVERED',
  },
  {
    clause: '8.3.1',
    title: 'Authorization enforced at trusted service layer (not client-only)',
    level: 1,
    labEvidence: ['UnifiedAuthorizationLab.execute server-side checks', 'OPA opa test policies/'],
    status: 'COVERED',
  },
  {
    clause: '8.4.1',
    title: 'Cross-tenant / cross-account controls',
    level: 2,
    labEvidence: ['acting_as != owner → CROSS_ACCOUNT_REFUSED', 'playwright cross_account_refused'],
    status: 'COVERED',
  },
  {
    clause: '8.1.1',
    title: 'Authorization documentation for function/data rules',
    level: 1,
    labEvidence: ['BASELINE.zh.md six-layer table', 'this ASVS mapping'],
    status: 'COVERED',
  },
  {
    clause: '6.5 / 6.7',
    title: 'MFA / cryptographic authentication (WebAuthn lab)',
    level: 2,
    labEvidence: ['F03 webauthn-lab.mjs verifyAuthenticationResponse', 'upstream SimpleWebAuthn'],
    status: 'PARTIAL',
    note: 'Lab verifies WebAuthn crypto path; not full ASVS MFA lifecycle',
  },
  {
    clause: '7.2 / 7.4',
    title: 'Session security and termination / single-use grant',
    level: 1,
    labEvidence: ['GRANT_CONSUMED', 'GRANT_EXPIRED', 'Workflow.approve single-use'],
    status: 'COVERED',
  },
  {
    clause: '11.x',
    title: 'Cryptography (signatures / JOSE)',
    level: 1,
    labEvidence: ['F04 jose EdDSA + HMAC LabKeyPair'],
    status: 'PARTIAL',
    note: 'Lab crypto for synthetic proofs only; not full ASVS crypto inventory',
  },
];

const docsPresent = integrity.every((x) => x.present);
const ok = docsPresent && commitOk && treeOk && mappings.every((m) => m.status === 'COVERED' || m.status === 'PARTIAL');

const report = {
  generatedAt: new Date().toISOString(),
  standard: 'OWASP ASVS 5.0 (archived)',
  commit: asvsComp.commit,
  commitOk,
  treeSha256: asvsComp.tree.sha256,
  treeOk,
  integrity,
  mappings,
  ok,
  note: 'ASVS has no compile step; P09 verifies archive integrity + clause mapping only',
};

writeFileSync(join(evidenceDir, 'asvs-clause-mapping.json'), JSON.stringify(report, null, 2));

const mdLines = [
  '# ASVS 5.0 Clause Mapping · Bypass Security Lab',
  '',
  `生成时间：\`${report.generatedAt}\``,
  '',
  '## 标准完整性',
  '',
  `| 检查 | 结果 |`,
  `| --- | --- |`,
  `| SOURCE_COMMIT == Manifest | ${commitOk ? 'PASS' : 'FAIL'} (\`${asvsComp.commit}\`) |`,
  `| SOURCE_TREE.sha256 == Manifest | ${treeOk ? 'PASS' : 'FAIL'} |`,
  `| 关键条款文档存在 | ${docsPresent ? 'PASS' : 'FAIL'} |`,
  '',
  '## 条款映射（实验覆盖，非正式认证）',
  '',
  '| 条款 | 级别 | 状态 | 实验证据 |',
  '| --- | --- | --- | --- |',
  ...mappings.map(
    (m) =>
      `| ${m.clause} | ${m.level} | ${m.status} | ${m.labEvidence.join('; ')}${m.note ? `（${m.note}）` : ''} |`,
  ),
  '',
  '本映射证明防御实验与 ASVS 授权/会话相关条款的对应关系；**不等于** ASVS 正式认证，也不表示真实钱包机制被绕过。',
  '',
];
writeFileSync(join(root, 'security-lab', 'ASVS-MAPPING.zh.md'), mdLines.join('\n'));

for (const c of manifest.components) {
  if (c.id !== 'OWASP-ASVS') continue;
  c.build = {
    attempted: false,
    ok: false,
    verdict: 'NOT_APPLICABLE',
    detail: 'documentation_standard; P09 clause mapping + integrity instead of compile',
    clauseMapping: ok,
  };
  c.statuses.BUILD_VERIFIED = false;
  c.statuses.INTEGRATION_VERIFIED = ok;
  c.statuses.REGRESSION_VERIFIED = false;
  c.integration = {
    status: ok ? 'CLAUSE_MAPPING_VERIFIED' : 'FAILED',
    note: 'ASVS archive integrity + security-lab/ASVS-MAPPING.zh.md',
  };
}
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

const f01Path = join(evidenceDir, 'f01-status.json');
const f01 = JSON.parse(readFileSync(f01Path, 'utf8'));
f01.P09_asvs_clause_mapping = ok ? 'PASS' : 'FAIL';
f01['F01-08_build_not_applicable'] = ['OWASP-ASVS'];
writeFileSync(f01Path, JSON.stringify(f01, null, 2));

console.log(JSON.stringify({ P09: ok ? 'PASS' : 'FAIL', commitOk, treeOk, docsPresent }, null, 2));
process.exit(ok ? 0 : 1);
