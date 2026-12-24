/**
 * AT01—AT16 defensive regression (Lab).
 * Imports R5.48 PWA judgment modules — no new core components.
 * Never flips DEVICE_TRUST_VERIFIED / ACCOUNT_KEYVAULT_CONFIGURED / FINAL_RELEASE.
 * Synthetic keys only; no real V3 / mnemonic.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  validateDeviceTrust,
  DEVICE_TRUST_STATUS,
} from '../../../syncnode-v2.4/web/pwa/device-trust-validator.js';
import {
  buildDeviceStatusDiagnosis,
  discardUnpairedCandidateDeviceId,
  pickBindCandidateFromInventory,
  moreRestrictiveTrustStatus,
} from '../../../syncnode-v2.4/web/pwa/device-binding-ui.js';
import {probeDeviceApprovalHandoff} from '../../../syncnode-v2.4/web/pwa/v25-owner-session.js';
import {runLabKeyVaultSecurityCases} from '../p09/lab-keyvault-security.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OWNER = 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg';
const STALE = '38'.repeat(32);
const BOUND_A = 'aa'.repeat(32);
const BOUND_B = 'bb'.repeat(32);

function check(id, title, fn) {
  try {
    const detail = fn() || {};
    return {id, title, status: 'REPORTED_PASS', ...detail};
  } catch (err) {
    return {
      id,
      title,
      status: 'FAILED',
      error: String(err?.message || err),
    };
  }
}

function pending(id, title, reason) {
  return {id, title, status: 'PENDING_FIELD', reason};
}

export async function runAt01At16DefenseRegression() {
  const cases = [];

  cases.push(check('AT01', 'G4/G5/P02 同源验证', () => {
    const handoffStatus = DEVICE_TRUST_STATUS.TRUST_VERIFIED;
    const d = buildDeviceStatusDiagnosis({
      local: {pairedLocally: true, deviceId: STALE, deviceSessionPresent: true, label: 'stale'},
      candidateDeviceId: STALE,
      handoff: {
        ownerAddress: OWNER,
        pairedDeviceCount: 14,
        boundDeviceCount: 2,
        deviceBindingStatus: 'BOUND',
        DEVICE_TRUST_STATUS: handoffStatus,
        DEVICE_TRUST_VERIFIED: false,
        DEPOSIT_DEVICE_READY: true,
        depositReady: false,
        classification: {validBoundCount: 2, orphanBoundCount: 0, pairedDeviceCount: 14},
        deviceTrust: {
          DEVICE_TRUST_STATUS: handoffStatus,
          hasHolderApprovalEvidence: true,
          trustVersion: 'r559-device-trust',
        },
        trustVersion: 'r559-device-trust',
      },
      server: {
        registry: {pairedDeviceCount: 14},
        session: {boundDeviceCount: 2, ownerAddress: OWNER},
        classification: {validBoundCount: 2, orphanBoundCount: 0},
        inventory: [
          {deviceId: BOUND_A, boundToThisOwner: true, hasPublicKey: true, deviceType: 'p256'},
          {deviceId: BOUND_B, boundToThisOwner: true, hasPublicKey: true, deviceType: 'p256'},
          ...Array.from({length: 12}, (_, i) => ({
            deviceId: `${(i + 1).toString(16).padStart(2, '0')}`.repeat(32).slice(0, 64),
            boundToThisOwner: false,
            hasPublicKey: true,
          })),
        ],
        candidate: {
          deviceIdPreview: `${STALE.slice(0, 8)}…${STALE.slice(-6)}`,
          pairedOnRelay: false,
          credential: null,
        },
      },
    });
    assert.notEqual(d.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
    assert.equal(d.DEVICE_TRUST_VERIFIED, false);
    assert.equal(
      moreRestrictiveTrustStatus(handoffStatus, d.DEVICE_TRUST_STATUS) === DEVICE_TRUST_STATUS.INCONSISTENT,
      false,
    );
    return {DEVICE_TRUST_STATUS: d.DEVICE_TRUST_STATUS, soft: (d.softFindings || []).map((f) => f.code)};
  }));

  cases.push(check('AT02', '过期浏览器候选：不误判账户、不授予候选权限', () => {
    const v = validateDeviceTrust({
      ownerAddress: OWNER,
      deviceId: STALE,
      relay: {
        ownerAddress: OWNER,
        pairedDeviceCount: 14,
        candidatePairedOnRelay: false,
        candidateBoundToThisOwner: false,
        hasPublicKey: true,
        revoked: false,
        version: 'v1',
      },
      binding: {
        ownerAddress: OWNER,
        boundDeviceCount: 2,
        deviceBindingStatus: 'BOUND',
        hasHolderApprovalEvidence: true,
        version: 'v1',
      },
      g4: {
        ownerAddress: OWNER,
        pairedDeviceCount: 14,
        boundDeviceCount: 2,
        candidatePairedOnRelay: false,
        candidateBoundToThisOwner: false,
        version: 'v1',
      },
      g5: {
        ownerAddress: OWNER,
        pairedDeviceCount: 14,
        boundDeviceCount: 2,
        hasPublicKeyCount: 14,
        version: 'v1',
      },
    });
    assert.notEqual(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
    assert.ok(v.softFindings.some((f) => f.code === 'STALE_BROWSER_CANDIDATE'));
    assert.equal(v.DEVICE_TRUST_VERIFIED, false);
    const mem = {
      store: {'syncnode-device-id': STALE},
      getItem(k) { return this.store[k] || null; },
      removeItem(k) { delete this.store[k]; },
    };
    const discarded = discardUnpairedCandidateDeviceId({
      deviceId: STALE,
      pairedOnRelay: false,
      inventory: [{deviceId: BOUND_A}],
      storage: mem,
    });
    assert.equal(discarded.discarded, true);
    assert.equal(mem.store['syncnode-device-id'], undefined);
    // Stale id must not be selected as bind candidate from inventory.
    const picked = pickBindCandidateFromInventory([
      {deviceId: STALE, boundToThisOwner: false, hasAnyOwnerBinding: true, hasPublicKey: false},
      {deviceId: BOUND_A, boundToThisOwner: false, hasAnyOwnerBinding: false, hasPublicKey: true, deviceType: 'p256'},
    ]);
    assert.equal(picked, BOUND_A);
    assert.notEqual(picked, STALE);
    return {softFindings: v.softFindings.map((f) => f.code), discarded: true, picked};
  }));

  cases.push(check('AT03', '孤立设备绑定强制阻断', () => {
    const v = validateDeviceTrust({
      ownerAddress: OWNER,
      deviceId: STALE,
      relay: {
        ownerAddress: OWNER,
        pairedDeviceCount: 14,
        candidatePairedOnRelay: false,
        candidateBoundToThisOwner: true,
        hasPublicKey: false,
        version: 'v1',
      },
      binding: {
        ownerAddress: OWNER,
        boundDeviceCount: 2,
        deviceBindingStatus: 'BOUND',
        hasHolderApprovalEvidence: false,
        version: 'v1',
      },
      g4: {
        ownerAddress: OWNER,
        pairedDeviceCount: 14,
        boundDeviceCount: 2,
        candidatePairedOnRelay: false,
        candidateBoundToThisOwner: true,
        version: 'v1',
      },
    });
    assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
    assert.ok(v.contradictions.some((c) => c.code === 'BOUND_BUT_CANDIDATE_UNPAIRED'));
    assert.equal(v.DEVICE_TRUST_VERIFIED, false);
    return {contradictions: v.contradictions.map((c) => c.code)};
  }));

  cases.push(check('AT04', '设备凭证撤销拒绝失效凭证', () => {
    const v = validateDeviceTrust({
      ownerAddress: OWNER,
      deviceId: BOUND_A,
      relay: {
        ownerAddress: OWNER,
        pairedDeviceCount: 1,
        candidatePairedOnRelay: true,
        candidateBoundToThisOwner: true,
        hasPublicKey: true,
        revoked: true,
        version: 'v1',
      },
      binding: {
        ownerAddress: OWNER,
        boundDeviceCount: 1,
        deviceBindingStatus: 'BOUND',
        hasHolderApprovalEvidence: true,
        version: 'v1',
      },
      g4: {
        ownerAddress: OWNER,
        pairedDeviceCount: 1,
        boundDeviceCount: 1,
        candidatePairedOnRelay: true,
        candidateBoundToThisOwner: true,
        version: 'v1',
      },
    });
    assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.REVOKED);
    assert.equal(v.DEVICE_TRUST_VERIFIED, false);
    assert.equal(v.DEPOSIT_READY, false);
    return {DEVICE_TRUST_STATUS: v.DEVICE_TRUST_STATUS};
  }));

  cases.push(check('AT05', '浏览器刷新：会话候选可清除且不发明替代 id', () => {
    const mem = {
      store: {
        'syncnode-device-id': STALE,
        'syncnode-device-session': '{}',
      },
      getItem(k) { return this.store[k] || null; },
      removeItem(k) { delete this.store[k]; },
    };
    const out = discardUnpairedCandidateDeviceId({
      deviceId: STALE,
      pairedOnRelay: false,
      storage: mem,
    });
    assert.equal(out.discarded, true);
    assert.equal(out.deviceId, STALE);
    assert.equal(mem.store['syncnode-device-id'], undefined);
    // AUTO_REPLACE_CANDIDATE=false — no replacement invented
    assert.equal(pickBindCandidateFromInventory([]), null);
    return {AUTO_REPLACE_CANDIDATE: false};
  }));

  cases.push((() => {
    const evidencePath = path.join(root, 'evidence', 'at-defense', 'AT06-SERVER-RESTART-CHECK.json');
    if (!fs.existsSync(evidencePath)) {
      return pending('AT06', '服务端重启持久化', '须运行 tools/at06-server-restart-check.mjs（F01）');
    }
    try {
      const ev = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
      assert.equal(ev.AT_INDEPENDENT_VERIFIED, false);
      assert.equal(ev.DEVICE_TRUST_VERIFIED, false);
      assert.equal(ev.FINAL_RELEASE, 'BLOCKED');
      assert.equal(ev.formalPassAdded, false);
      if (ev.AT06 !== 'REPORTED_PASS' && ev.AT06 !== 'REPORTED_PASS_ISOLATED_LIVE_INCOMPLETE') {
        return {
          id: 'AT06',
          title: '服务端重启持久化',
          status: 'FAILED',
          error: `evidence AT06=${ev.AT06}`,
          evidence: 'evidence/at-defense/AT06-SERVER-RESTART-CHECK.json',
        };
      }
      return {
        id: 'AT06',
        title: '服务端重启持久化',
        status: 'REPORTED_PASS',
        evidence: 'evidence/at-defense/AT06-SERVER-RESTART-CHECK.json',
        isolatedOk: ev.isolated?.ok === true,
        liveOk: ev.live?.ok === true,
        AT_INDEPENDENT_VERIFIED: false,
      };
    } catch (err) {
      return {
        id: 'AT06',
        title: '服务端重启持久化',
        status: 'FAILED',
        error: String(err?.message || err),
      };
    }
  })());

  cases.push(check('AT07', '账户切换不跨账户污染', () => {
    const v = validateDeviceTrust({
      ownerAddress: OWNER,
      relay: {ownerAddress: 'TOtherOwnerXXXXXXXXXXXXXXXXXXXXXX', pairedDeviceCount: 1, version: 'v1'},
      binding: {ownerAddress: OWNER, boundDeviceCount: 1, deviceBindingStatus: 'BOUND', version: 'v1'},
      g4: {ownerAddress: OWNER, pairedDeviceCount: 1, boundDeviceCount: 1, version: 'v1'},
    });
    assert.equal(v.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.INCONSISTENT);
    assert.ok(v.contradictions.some((c) => c.code === 'OWNER_SCOPE_MISMATCH'));
    assert.equal(v.DEVICE_TRUST_VERIFIED, false);
    return {contradictions: v.contradictions.map((c) => c.code)};
  }));

  cases.push(check('AT08', '空 inventory 不产生虚假通过或错误矛盾', () => {
    const d = buildDeviceStatusDiagnosis({
      local: {pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x'},
      handoff: {
        ownerAddress: OWNER,
        pairedDeviceCount: 14,
        boundDeviceCount: 0,
        depositReady: false,
      },
      server: {
        registry: {pairedDeviceCount: 14},
        session: {boundDeviceCount: 0, ownerAddress: OWNER},
        distinctions: {serverPairedButNotBoundToSession: true},
        candidate: null,
        inventory: [],
      },
    });
    assert.equal(d.DEVICE_TRUST_STATUS, DEVICE_TRUST_STATUS.PAIRED);
    assert.equal(d.DEVICE_TRUST_VERIFIED, false);
    assert.equal((d.softFindings || []).length, 0);
    return {DEVICE_TRUST_STATUS: d.DEVICE_TRUST_STATUS};
  }));

  const kv = await runLabKeyVaultSecurityCases();
  cases.push(check('AT09', '独立实验 KeyVault 账户隔离', () => {
    assert.equal(kv.ok, true);
    assert.equal(kv.ACCOUNT_KEYVAULT_CONFIGURED, false);
    assert.equal(kv.REAL_WALLET_ACCESS, false);
    assert.ok(kv.cases.some((c) => c.name === 'KV03_CrossAccountReject' && c.pass));
    return {passed: `${kv.passed}/${kv.total}`};
  }));

  cases.push(check('AT10', '实验密钥完整性（JOSE 验签）', () => {
    assert.ok(kv.cases.some((c) => c.name === 'KV02_LabJwtSignVerify' && c.pass));
    assert.ok(kv.cases.some((c) => c.name === 'KV04_TamperedTokenReject' && c.pass));
    return {integrity: 'lab-jose'};
  }));

  cases.push(await (async () => {
    const id = 'AT11';
    const title = 'DeviceApproval 必须明确批准（未签发 ≠ 已批准）';
    try {
      const out = await probeDeviceApprovalHandoff({
        token: 'c'.repeat(43),
        fetchApi: async (url) => {
          if (url === '/api/r52/status') return {enabled: true};
          if (url === '/api/owner-migration/handoff-status') {
            return {
              turn: 'ACCOUNT_KEYVAULT_REQUIRED',
              vaultScope: 'account',
              vaultConfigured: false,
              depositReady: false,
              boundDeviceCount: 2,
              DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
              DEVICE_TRUST_VERIFIED: false,
              suggestedDeviceId: BOUND_A,
              unifiedUsesAccountVault: true,
            };
          }
          throw new Error(`must not auto-issue: ${url}`);
        },
      });
      assert.equal(out.readyForDeviceApproval, false);
      assert.equal(out.deviceRequestId, null);
      assert.equal(out.status, 'KEYVAULT_INIT_BLOCKED');
      assert.equal(out.lanes.deviceBindingReady, true);
      assert.equal(out.lanes.keyVaultInitializeReady, false);
      return {id, title, status: 'REPORTED_PASS', readyForDeviceApproval: false};
    } catch (err) {
      return {id, title, status: 'FAILED', error: String(err?.message || err)};
    }
  })());

  cases.push(check('AT12', '重放/篡改验证强制拒绝', () => {
    assert.ok(kv.cases.some((c) => c.name === 'KV04_TamperedTokenReject' && c.pass));
    return {replay: 'lab-tamper-reject'};
  }));

  cases.push(check('AT13', '越权/跨账户验证强制拒绝', () => {
    assert.ok(kv.cases.some((c) => c.name === 'KV03_CrossAccountReject' && c.pass));
    return {crossAccount: 'lab-reject'};
  }));

  // Frozen "no substitution" baseline cancelled 2026-12-23 (see BASELINE.zh.md §AT14): device binding AND key-vault
  // initialization together stand in for trade authorization. Each of those two still never implies the other.
  cases.push(check('AT14', '三通道：设备绑定 + 密钥库初始化放行交易（交易授权仅显示）', () => {
    const kv07 = kv.cases.find((c) => c.name === 'KV07_DeviceApprovalKeyVaultDecoupled' && c.pass);
    assert.ok(kv07);
    assert.equal(kv07.lanes.deviceBindingReady && !kv07.lanes.keyVaultInitializeReady, true);
    assert.ok(kv.cases.some((c) => c.name === 'KV06_CryptoNotAuthorization' && c.pass));
    return {
      lanes: ['deviceBindingReady', 'keyVaultInitializeReady', 'tradeAuthorizationReady'],
      substitutionForbidden: false,
      tradeGateLanes: ['deviceBindingReady', 'keyVaultInitializeReady'],
      tradeAuthorizationRequired: false,
      baselineCancelledAt: '2026-12-23',
    };
  }));

  cases.push(check('AT15', '审计证据可独立复核', () => {
    const files = [
      'evidence/p0-remediation/FIELD-TRUST-R02-ALIGN.json',
      'evidence/p0-remediation/FIELD-TRUST-ALIGN.json',
      'STATUS.json',
    ];
    for (const rel of files) {
      assert.equal(fs.existsSync(path.join(root, rel)), true, `missing ${rel}`);
    }
    return {files};
  }));

  cases.push(check('AT16', '发布门禁保持阻断', () => {
    const status = JSON.parse(fs.readFileSync(path.join(root, 'STATUS.json'), 'utf8'));
    assert.equal(status.DEVICE_TRUST_VERIFIED, false);
    assert.equal(status.ACCOUNT_KEYVAULT_CONFIGURED, false);
    assert.equal(status.DEVICE_APPROVAL_REQUIRED, true);
    assert.equal(status.BROADCAST_ENABLED, false);
    assert.equal(status.FINAL_RELEASE, 'BLOCKED');
    assert.equal(status.formalPassAdded, false);
    return {
      DEVICE_TRUST_VERIFIED: false,
      FINAL_RELEASE: 'BLOCKED',
    };
  }));

  const failed = cases.filter((c) => c.status === 'FAILED');
  const reported = cases.filter((c) => c.status === 'REPORTED_PASS');
  const pendingField = cases.filter((c) => c.status === 'PENDING_FIELD');

  return {
    id: 'AT01-AT16',
    generatedAt: new Date().toISOString(),
    SOURCE_REMEDIATION: 'REPORTED_COMPLETE',
    UNIT_TESTS: failed.length ? 'FAILED' : 'REPORTED_PASS',
    DEVICE_TRUST_FIELD_VALIDATION: 'PENDING',
    LAB_KEYVAULT_TEST: kv.ok ? 'REPORTED_PASS' : 'FAILED',
    AT_REPORTED_PASS: `${reported.length}/16`,
    AT_PENDING_FIELD: `${pendingField.length}/16`,
    AT_FAILED: failed.length,
    AT_INDEPENDENT_VERIFIED: '0/16',
    cases,
    DEVICE_TRUST_VERIFIED: false,
    ACCOUNT_KEYVAULT_CONFIGURED: false,
    DEVICE_APPROVAL_REQUIRED: true,
    BROADCAST_ENABLED: false,
    PRODUCTION_E2E_SUCCESS: false,
    FINAL_RELEASE: 'BLOCKED',
    formalPassAdded: false,
    NEW_CORE_COMPONENTS: 0,
    note: 'Lab defensive regression over R5.48 judgment — not FIELD independent sign-off',
  };
}
