# Level 3 Phase 0 — 只读缺口清单（2026-10-17）

**闸门不变：** 正式 allowlist 为空；正式入口 `unsupported`；Sepolia／主网 **BLOCKED**；不广播。  
**Phase 0 本轮：** **BLOCKED（MetaMask 扩展签名接口缺口）** — 见 [`LEVEL3_PHASE0_STATUS.md`](LEVEL3_PHASE0_STATUS.md)；验证轮次关闭。

## 1. 已实现

| 项 | 位置 | 说明 |
|---|---|---|
| 正式 allowlist 为空 ⇒ 始终 unsupported | `src/level3/accountAdapter.ts` | `inspectLevel3Account` 在 allowlist size===0 时直接 unsupported |
| 正式 encode／auth 不可用 | 同上 `createLevel3AccountAdapter` | encode／verify 抛错；prepare 返回 `kind: unsupported` |
| Web 不绕过闸门 | `apps/web/.../SyncNodeLevel3/executor.ts` | `support !== supported` 即停；无 L2 fallback |
| 后端不绕过闸门 | `backend/.../syncNodeLevel3.ts` | config／capabilities 硬编码 unsupported；plan → 422 |
| SyncNode 内部 probe | `src/api/app.ts` `/api/level3/*` | 走正式 adapter；allowlist 空则 unsupported |
| L2 paymaster 隔离 | `paymasterGate.ts` | `context.level3===true` → `LEVEL3_USE_DEDICATED_GATE` |
| 形状校验器（非发送） | `validateLevel3Sponsorship` | 与 Stub→Final→send **未接通**；harness delegate 仍被正式校验拒绝 |
| 证据判定 | `verifyLevel3ActivationEvidence` | 含 DELEGATED_NOT_ACTIVE |
| L2／ERC-2612 独立 | permit2 路由／文档 | Level 3 未改其语义 |
| **独立** Phase 0 验证注册表 | `src/level3/phase0/verificationRegistry.ts` | 不写入正式 allowlist |
| **独立** 只读探针 | `src/level3/phase0/probe.ts` + `scripts/phase0WalletProbe.ts` | 记录钱包／委托／接口；不支持方法记失败 |
| 本地 harness 适配器 | `src/level3/phase0/localHarnessAdapter.ts` | inspect 仍标 unsupported；仅测绑定逻辑 |
| 本地赞助负向＋SUCCESS/FAILED/UNKNOWN | `phase0/localSponsorship.ts` + `tests/level3.phase0LocalHarness.test.ts` | 证明本地适配，**不**开放真钱包 |
| Sepolia **方案**清单（不广播） | `docs/LEVEL3_PHASE0_SEPOLIA_PREP.md` | 广播须另批授权 |

## 2. 待实现（需真实钱包／广播授权后）

| 项 | 说明 |
|---|---|
| MetaMask 实际签名方式与批量编码 | 以钱包返回为准；不支持则记失败，不换签名路径冒充 |
| 委托实现升级／管理权限的链上证据结论 | 工具可探测，结论须人工／审计确认 |
| EntryPoint＋Paymaster 真链完成操作 | 需广播授权 |
| 真钱包负向与 UNKNOWN 回读 | 需广播或至少链上观测授权 |
| Phase 0 验证注册表写入已验证适配器 | 第一次放行（仍非正式用户入口） |
| 正式 allowlist 写入 | 仅完整证据评审后 |
| Stub→estimate→Final→send | 第二次放行，Phase 0 之后 |

## 3. 需要真实钱包证明（本轮不做）

与上表「待实现」相同；本地 harness PASS **不能**据此开放真钱包路径。

## 4. 隔离结论（本轮核对）

- 正式路径：**无法**因验证工具／harness 而变成 supported。
- `validateLevel3Sponsorship`：**不是**正式发送入口；对 harness delegate 仍拒绝。
- Level 2／ERC-2612：**未**被 Level 3 配置打开广播。
- Phase 0 registry／probe／harness：**平行**于正式 allowlist。
