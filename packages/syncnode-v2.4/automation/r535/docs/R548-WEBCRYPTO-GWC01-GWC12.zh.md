# GWC01–GWC12 验收

自动化：`packages/syncnode-v2.4` → `npm run webcrypto:gwc`

| 编号 | 内容 | 预期 | 覆盖 |
| --- | --- | --- | --- |
| GWC01 | 浏览器/宿主密码学接口 | PASS | `probeCryptoRuntime` |
| GWC02 | 安全上下文（HTTPS / Node host） | PASS；明文 http 失败 | `isSecureContext` |
| GWC03 | 独立实验密钥生成 | PASS | `generateLabDeviceIdentity` |
| GWC04 | 签名及验签 | PASS | WebCrypto roundtrip + Node `verify` |
| GWC05 | 密钥协商一致性 | PASS | ECDH + HKDF |
| GWC06 | 实验数据加解密 | PASS；AAD 篡改解密失败 | AES-256-GCM |
| GWC07 | 篡改数据检测 | PASS | SHA-256 digest 变化 |
| GWC08 | 重放请求 | REJECT | nonce set + DeviceApproval validator |
| GWC09 | 跨账户访问 | REJECT | `assertAccountIsolation` |
| GWC10 | 未经授权操作 | REJECT | `assertAuthorizedOperation` |
| GWC11 | 真实钱包凭证接收 | REJECT | `rejectWalletCredentialPayload` |
| GWC12 | 审计完整性 | PASS | `computeAuditIntegrityDigest` |

全部用例使用真实 `crypto.subtle` / `node:crypto`，无硬编码 PASS。
