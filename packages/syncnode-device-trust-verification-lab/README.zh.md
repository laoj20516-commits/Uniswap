# SyncNode Device Trust Verification Lab v1.0

独立底层安全验证工程。**不替换** SyncNode R5.59.1 业务模块。

- 基线：[BASELINE.zh.md](./BASELINE.zh.md)（`DESIGN_BASELINE_FROZEN`）
- 第一批：P01 XState-shaped + Zod-shaped 契约（见 `src/p01/`）
- 业务 FIELD / 67/67 回归仍在 `packages/syncnode-v2.4`

```bash
npm test
npm run review:pack   # Review-Candidate ZIP（非 FINAL；不晋升 UPSTREAM_VERIFIED）
npm run review:ir     # IR01—IR16 矩阵
npm run console:serve # Vue3 实验控制台（正式 VUE3_INTEGRATED=false）
npm run docs
```

阶段：14/14 实施完成 → IR Lab 记录 16/16 → **Independent Sign-Off**。  
交接：`review/INDEPENDENT-SIGN-OFF-HANDOFF.zh.md` · 模板：`npm run review:signoff-stub`  
`IR_INDEPENDENT_VERIFIED=0/16` · `UPSTREAM_VERIFIED=0/14` · `FINAL_RELEASE=BLOCKED`。
