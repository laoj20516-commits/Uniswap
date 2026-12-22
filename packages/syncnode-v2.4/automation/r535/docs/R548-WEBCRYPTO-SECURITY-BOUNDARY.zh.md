# Web Crypto Integration — 安全边界

## 可以做

- 为 PWA 提供独立实验设备身份（ECDSA P-256）、签名、ECDH、HKDF、AES-GCM、SHA-256。
- 服务端用 Node 验签、重放拒绝、账户隔离、审计 digest。
- 强化 Signed Envelope / DeviceApproval **校验能力**（不自动批准）。

## 不可以做 / 不宣称

| 边界 | 说明 |
| --- | --- |
| 真实钱包私钥 | GWC11 拒绝 `privateKey` / `mnemonic` / `seed` 等字段 |
| Owner 授权 | 仍须钱包端明确授权；Web Crypto ≠ Owner |
| DeviceApproval 自动通过 | 仅增强验证；现场 BLOCKED 不会因本增量自动解除 |
| 生产门禁 | `PRODUCTION_E2E_SUCCESS` 保持 false |
| 替代 deposit ECDH | 生产存入路径仍为 `deposit-client.js` + 账户 KeyVault |

## P00–P08 关系

- **P02 KeyVault Lab**：使用本增量实验密钥/加解密；与真实资产账户隔离。
- **P03 DeviceApproval**：可用 W04 + server validator；批准仍走既有 gate。
- **P04 Owner Authorization**：不变。
- **P08 Security Audit**：GWC12 SHA-256 审计完整性。
