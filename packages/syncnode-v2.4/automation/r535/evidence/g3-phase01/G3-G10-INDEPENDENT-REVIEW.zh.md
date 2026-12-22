# G3-G10 独立安全复核报告（Phase 01 设备绑定审批生命周期）

- 复核方式：独立 security-review 子代理，只读审查源码、测试与本目录证据，未修改被复核文件。
- 复核对象（冻结版本，见 `SHA256SUMS.txt`）：`server/device-binding-routes.mjs`、`web/pwa/device-binding-ui.js`、`test-v25/device-binding-http.test.mjs`、`automation/r548/tests/device-binding-ui.test.mjs`。
- **总体结论：ACCEPT_WITH_CONDITIONS**（未发现可利用漏洞；无 Critical / High / Medium）。

## 逐项结论

| 编号 | 结论 | 要点 |
| --- | --- | --- |
| IR01 源码完整性 | PASS（复核后补验） | 复核会话无 shell；由作者在复核前立即核对 4 个文件均 MATCH `SHA256SUMS.txt` |
| IR02 差异真实性 | PASS_WITH_NOTES | `device-binding-routes.pre-change.mjs` 为**反向重建，非历史原件**；但与独立历史快照 R559.1 包逐行一致（至第 164 行），仅差一处无关的后续 P01 R03 修复。客户端无基线 diff，但 SW06-REBUILD-STAGING 历史副本印证了旧的 waitMs 截止线与合并分类 |
| IR03 审批有效期 | PASS | 服务端先按服务端时钟检查 `expiresAt`（410）；`verifyBinding` 另行拒绝过期批准；客户端只决定何时停止轮询，无法延长服务端窗口 |
| IR04 设备撤销 | PASS | `Device unpaired` → 403 REVOKED 并删除 pending；503 分支仅保留 pending，成功仍须 approved + planHash + `verifyBinding` |
| IR05 重放防御 | PASS | 最后一个 await 后同步消费 pending，并发提交得 404；no-op 分支不写状态，审计比原先更准确 |
| IR06 跨账户隔离 | PASS | 提交要求 `plan.walletAddress===session.owner`；planHash 覆盖 Owner |
| IR07 `hasHolderApprovalEvidence` | PASS_WITH_NOTES | 见下 |
| IR08 G3/G4/G5 一致性 | PASS_WITH_NOTES | 无虚假就绪（Deposit 仍经 `assertValidBoundDevice`）；新增一处低危差异，见下 |
| IR09 审计完整性 | PASS | 生命周期可追踪；审计与响应中的 `extra` 仅 `bindingId`/`approvalStatus`/`deliveryStatus`；无 token、nonce、签名、公钥、批准原文 |
| IR10 测试断言修改 | PASS（更严格） | 新断言要求恰好一条 requested 事件 + 同一有序拒绝码列表 |
| IR11 原有失败归因 | PASS | P02 第 258 行失败由 K04 `DEPOSIT_READY_WITHOUT_INTEGRITY` 引起（已存入但账户金库未配置 → INCONSISTENT → depositReady=false），路径不经过本次改动；作者已复跑确认仍在 258 行失败，且还原改动后同样失败 |
| IR12 实验环境隔离 | PASS | 仅夹具密钥 A/B/KEY_A/KEY_B 与临时目录设备密钥；本地自签证书中继；无广播路径；批准仅来自设备签名 |

复跑结果（复核后由作者执行）：`device-binding-http` 18/18，`device-binding-ui` 61/61，`r558-p02-account-deposit-acceptance` 仍在第 258 行失败。

## IR07 重点结论

“已绑定且已配对”是状态，不是密码学批准证据。写入 `deviceOwners` 的路径共四条：

1. 经批准的 `DEVICE_OWNER_BINDING` 提交 —— 真实持有人批准；
2. **autobind**（`v24-device-owner-autobind.mjs`）—— 新配对设备自动绑定到 Owner，**无绑定批准**；
3. 静态配置 `v24DeviceOwners`（`v25.local.json`）；
4. lab host 自动批准（`maybeApproveLabHostBinding`）—— 服务端用已登记的 Windows 密钥自签。

因此 `device-binding-routes.mjs` 与 `device-trust-snapshot.mjs` 中“bound+paired 只能来自已批准绑定”的注释**事实不成立**。本次改动只是让 options/preflight 与既有快照规则一致，移除了 K03 误拦截；开始绑定不授予任何权限，提交仍须 `verifyBinding`，**未新增授权路径**。撤销、过期、孤儿、跨账户记录均不会被计为证据。

安全替代方案：为绑定记录来源（`approval` / `autobind` / `config`，附 `approvalId`、`planHash`），仅将 `source==='approval'`（最好再验签）计为证据；在此之前改名（如 `hasValidBoundDevice`）并更正两处注释。

## 发现（按严重度）

1. **Low（本次引入）**：账户在设备 X 有孤儿绑定、在 Y 有有效绑定时，对第三台设备 Z 的 preflight/options 现返回可开始绑定，而 diagnostics/handoff 报 `INCONSISTENT`（`ORPHAN_BINDING_PRESENT`）。Z 仍须持有人批准，属信任状态不一致，非授权绕过。
2. **Informational（本次引入）**：IR07 注释与标志名误导。
3. **Low（本次引入）**：503 轮询每次写一条审计，单次绑定约 200 行。
4. **原有问题，需单独跟进**：autobind 让任何凭有效配对码登记的设备获得 DeviceApproval 能力而无绑定批准；lab host 自动批准允许任意已认证账户绑定 lab host 设备而无人工批准。

## 接受条件

1. ✅ 有 shell 者复核 IR01 哈希与三条测试命令，确认第 258 行失败 —— 已由作者完成。
2. ⏳ 立即更正 IR07 注释；跟踪基于来源的 `hasHolderApprovalEvidence`（或改名）。
3. ⏳ 让 options/preflight 遵循快照的账户级 `ORPHAN_BINDING_PRESENT`，或书面记录该差异。

## G3-G09 证据缺口处置建议

**可接受，但须注明。** 反向重建基线不能单独作为证据；但独立历史快照（服务端 R559.1 包、客户端 SW06-REBUILD-STAGING 副本）印证 diff 只含所述改动。建议把两份历史快照作为参考基线加入本目录，并在 `SHA256SUMS`/README 中把 `device-binding-routes.pre-change.mjs` 标注为“反向重建，非权威”。
