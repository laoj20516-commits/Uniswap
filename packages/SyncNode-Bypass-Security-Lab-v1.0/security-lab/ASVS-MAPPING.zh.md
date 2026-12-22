# ASVS 5.0 Clause Mapping · Bypass Security Lab

生成时间：`2026-12-12T03:21:19.354Z`

## 标准完整性

| 检查 | 结果 |
| --- | --- |
| SOURCE_COMMIT == Manifest | PASS (`55c2dab2cbfc9b80c8e838c114febf3b9dea733d`) |
| SOURCE_TREE.sha256 == Manifest | PASS |
| 关键条款文档存在 | PASS |

## 条款映射（实验覆盖，非正式认证）

| 条款 | 级别 | 状态 | 实验证据 |
| --- | --- | --- | --- |
| 8.2.1 | 1 | COVERED | src/unified_auth.py grant_permission(explicit_approve); src/permission_engine.py; policies/authorization.rego |
| 8.2.2 | 1 | COVERED | CROSS_ACCOUNT_REFUSED; tests/test_unified_auth.py; R01–R10 monitors |
| 8.3.1 | 1 | COVERED | UnifiedAuthorizationLab.execute server-side checks; OPA opa test policies/ |
| 8.4.1 | 2 | COVERED | acting_as != owner → CROSS_ACCOUNT_REFUSED; playwright cross_account_refused |
| 8.1.1 | 1 | COVERED | BASELINE.zh.md six-layer table; this ASVS mapping |
| 6.5 / 6.7 | 2 | PARTIAL | F03 webauthn-lab.mjs verifyAuthenticationResponse; upstream SimpleWebAuthn（Lab verifies WebAuthn crypto path; not full ASVS MFA lifecycle） |
| 7.2 / 7.4 | 1 | COVERED | GRANT_CONSUMED; GRANT_EXPIRED; Workflow.approve single-use |
| 11.x | 1 | PARTIAL | F04 jose EdDSA + HMAC LabKeyPair（Lab crypto for synthetic proofs only; not full ASVS crypto inventory） |

本映射证明防御实验与 ASVS 授权/会话相关条款的对应关系；**不等于** ASVS 正式认证，也不表示真实钱包机制被绕过。
