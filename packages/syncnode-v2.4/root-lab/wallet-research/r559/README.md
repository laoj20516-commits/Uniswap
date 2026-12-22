# SyncNode R5.59 — 源码集成起点（非生产完成版）

Node.js 22+：`npm install`、`npm test`、`npm start`；访问 `http://127.0.0.1:8786/api/status`。`npm run nile:read` 从 TRON Nile 读取账户权限，需要网络。

当前仅包含：授权计划规范化/哈希、TRON ContractType=31 权限位图、交易策略基础校验、Nile 只读账户权限查询、本地只读状态 API、单元测试。**不会读取、接收或存储私钥；不会签名或广播。**

实际 R5.58 源码未提供，因此不能声称已经合并 V2.4 Relay、iOS WebAuthn、DeviceApproval、V3 Keystore、Owner KeyVault、Independent Signer、真实交易执行器。真实生产集成必须在原仓库做差异审计并补齐端到端验收。

详见 `docs/IMPLEMENTATION.zh.md`。
