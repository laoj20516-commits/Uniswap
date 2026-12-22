# SyncNode R5.48 + V2.5 — Web Crypto Integration

**版本名：** SyncNode-R5.48-V2.5-WebCrypto-Integrated-v1.0  
**状态：** 增量源码与 GWC 回归已落地；`PRODUCTION_E2E_SUCCESS` **仍为 false**。  
**原则：** 保留现有 PWA / HTTPS Relay / Windows V2.5 / DeviceApproval / 账户隔离；不重做整栈；不替代 Owner 钱包授权；不接收真实钱包私钥。

## 架构

```text
iPhone Safari / PWA
  ├── Wallet Connection / WebAuthn (既有)
  └── web/pwa/web-crypto/*  (W01–W08 薄封装 → window.crypto.subtle)
        │
HTTPS Relay (signed envelope ±60s + nonce)
        │
Windows V2.5 Server
  └── server/web-crypto/*  (Node verify / isolation / audit / GWC11 guard)
```

## W01–W10 映射（现有路径）

| 编号 | 模块 | 实际路径 |
| --- | --- | --- |
| W01 | Crypto Runtime | `web/pwa/web-crypto/runtime.js` |
| W02 | Secure Random | `web/pwa/web-crypto/secure-random.js` |
| W03 | Device Identity (lab) | `web/pwa/web-crypto/lab-device-identity.js`（生产绑定仍用 `device-p256.js`） |
| W04 | Signature | `lab-signature.js` + `server/web-crypto/crypto-validator.mjs` |
| W05 | ECDH | `lab-key-agreement.js`（生产存入仍用 `deposit-client.js`） |
| W06 | HKDF-SHA256 | `lab-key-derivation.js` |
| W07 | AES-256-GCM lab | `lab-encryption.js` + `independent-lab-keyvault.mjs` |
| W08 | SHA-256 | `integrity.js` + `audit-integrity.mjs` |
| W09 | WebAuthn | `webauthn.js` + `web-crypto/webauthn-probe.js` |
| W10 | Regression | `test-v25/webcrypto-gwc-acceptance.test.mjs` |

## GWC01–GWC12

运行：`npm run webcrypto:gwc`（包目录 `packages/syncnode-v2.4`）。

| 门禁 | 预期 |
| --- | --- |
| GWC01–GWC07, GWC12 | PASS（真实算法） |
| GWC08–GWC11 | REJECT |

详见 `R548-WEBCRYPTO-GWC01-GWC12.zh.md`、`R548-WEBCRYPTO-SECURITY-BOUNDARY.zh.md`。

## 明确不宣称

- 不解除现场 DeviceApproval / TZGYY V3 Deposit 阻断。
- 不获取真实钱包私钥；不替代 Owner Authorization。
- `PRODUCTION_E2E_SUCCESS` / 生产 E2E 仍 false。

## 与多层安全机制验证平台（SMV Lab v3.0）的关系

本 Web Crypto 增量是 **L03 / U06 研究输入**，不是 SMV Lab 本体。  
独立平台基线：`packages/syncnode-security-mechanism-lab-v3/`（设计 FROZEN，MS01 未开始）。
