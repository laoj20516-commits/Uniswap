# R5.48 — Nile 链上授权（Active #3）

Windows V2.5 生产环境路径：计划 `AccountPermissionUpdate` → TronLink 所有者签名 → Nile（已启用） → 签名者 S。

文档：[R5.48-STATUS-BASELINE.zh.md](../r535/docs/R5.48-STATUS-BASELINE.zh.md)

```powershell

npm run r548:test

npm run r548:demo

```

切勿在没有 Nile 回执 + Active #3 读取结果 + 签名者 S 证据的情况下设置 `PRODUCTION_E2E_SUCCESS`。
