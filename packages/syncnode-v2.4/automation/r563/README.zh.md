# R5.63 — Production Integration Edition

挂在现有 V2.5 `/api/r563/*`，**不**另开 `:8765` 平行服务。

R5.62 ZIP 原文落在 [`../r562-readiness/`](../r562-readiness/)（仅模拟控制台）。本仓已有的 Approval Robot 仍在 [`../r562/`](../r562/)。

```powershell
cd packages\syncnode-v2.4
npm run r562:readiness:test
npm run r563:test
```

- `POST /api/r563/managed/preview`：自转闭环 **dry-run**（不广播）。
- `POST /api/r563/managed/run`：真链 approve → transferFrom → 回执。须 `V25_ALLOW_BROADCAST=true` 且 `approveBroadcast=I_CONFIRM_NILE_APPROVE_TRANSFERFROM`，并核对 owner/spender/recipient/amount。证据写入 `%USERPROFILE%\SyncNodeEvidence\R563`（`R563_EVIDENCE` 可覆盖）。
- **txID ≠ 成功。** `PRODUCTION_E2E_SUCCESS` 仅在两笔 SUCCESS 回执 **且** 证据落盘后为 true。
- CLI：`npm run r563:managed-live` 默认不广播（无注入适配器则 `CHAIN_UNAVAILABLE`）。
