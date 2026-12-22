# P5 — Device Trust Regression Analysis（DT01–DT12）

范围：只读分析。**未修改任何业务代码、测试预期或安全门禁。** 诊断打点仅存在于隔离沙箱副本（`%TEMP%\p5\sandbox`），不在仓库内。
基线限制：`server/`、`test-v25/`、lab 包均为 untracked，无 Git 历史；对比基线 = R5.59.1 审查包（12-14）`automation/r535/evidence/r559-device-trust/R559.1-SOURCE-REVIEW-PACK-unpacked/`。

## DT01–DT02 失败清单与原始日志

原始日志：`full-run-1.log`（整套 255 项，245 通过 / 10 失败；加入 4 个网络测试后为 249/259 的同一 10 项）。

| # | 测试 | 期望 | 实际 | 根因族 |
| --- | --- | --- | --- | --- |
| 1 | device-binding-http: holder approval appends account B | 200 | 409 DEVICE_TRUST_INCONSISTENT | A |
| 2 | device-binding-http: G5 preflight rejects unpaired ids… | DEVICE_ALREADY_BOUND | DEVICE_TRUST_INCONSISTENT | A |
| 3 | device-binding-restart S05 | 200 | 409 DEVICE_TRUST_INCONSISTENT | A |
| 4 | key-import-http | 200 | 409 | B |
| 5 | password-unlock R5.35 | 200 | 409 | B |
| 6 | r52-http | 200 | 409 | B |
| 7 | v3-keystore-landing | 200 | 409 | B |
| 8 | password-unlock R5.36 (WINDOWS_INIT_ONLY) | WINDOWS_INIT_ONLY | DEVICE_TRUST_INCONSISTENT | C |
| 9 | r558-p02（depositReady） | true | false | C |
| 10 | explicit-migration-browser | `#status` 含「已验证当前 Owner」 | 空 | D |

十项在隔离沙箱中均可确定性复现（非偶发、非负载）。

## DT03 `device-binding-routes.mjs` 变更

相对 12-14 基线仅 +2 行（`diff-routes.patch`），与失败无因果；今天对 validator 的修改（`diff-validator.patch`）也无因果：沙箱中用 **12-14 基线 validator** 重跑，失败集合相同（`sandbox-baseline-validator.log` vs `sandbox-live-validator.log`）。
**「今天改动导致回归」的假设被证据否定。**

## DT04 时间线

- 12-13 14:41 `deposit-client.js` 新增 `import './relay-clock.js'`；`/workflow/shared/:name` 白名单未同步（族 D 的起点）。
- 12-14 R5.59.1 服务端强制（A04 fail-closed、K03/K04）落地；旧夹具与路由调用未随之更新（族 A/B/C 的起点，基线代码相同）。
- 12-16 今日改动（validator、routes +2 行、动态网络）均不改变失败集合。

## DT05–DT08 证据（沙箱打点，`sandbox-diag.log`、`s05-diag.log`）

**族 A（3 项）— 路由层 K03 误判。** `/api/device-binding/options`（及 preflight）调用 `evaluateServerDeviceTrust` 时**未传** `hasHolderApprovalEvidence`；而 `device-trust-snapshot.mjs` 传 `boundDeviceCountValid > 0`。结果：只要该 Owner 已有任意已绑定设备，再对**合法已配对设备**发起绑定/预检即被判 K03 `PUBKEY_WITHOUT_HOLDER_APPROVAL` + T05 → 409。诊断：`pairedDeviceCount=1/2, boundDeviceCount=1, candidatePaired=true, validBound>0`。

- 仍返回 409，拒绝机制未被削弱，仅是**合法流程被误拒 + 错误码优先级变化**（`DEVICE_ALREADY_BOUND` 被 `DEVICE_TRUST_INCONSISTENT` 抢先）。
- 结论：这**不是**「新安全检查正确发现测试数据不一致」——设备确为 paired + bound + 有持有人批准；是路由与 snapshot 对同一证据口径不一致。

**族 B（4 项）— 夹具缺 Relay 凭证。** 这四个测试向 `createV25App` 传 `deviceOwners` 却没传 `deviceRegistry`；A04 门禁对其分类 `ORPHAN_BOUND`（`registryListed=0, hasPublicKey=false, pairedOnRelay=false, boundToThisOwner=true`），按设计 fail-closed 拒绝。

- 门禁行为正确；夹具早于 R5.59.1。生产 `v25-main.mjs` 在有 `v24StateFile` 时总是同时传 `deviceRegistry` 与 `deviceGate`（第 65–67、170 行），所以**此族仅是测试数据问题，但 `deviceRegistry` 缺失时 fail-closed 是正确的，不应放宽**。

**族 C（2 项）— K04 与账户级 Deposit→InitializeOnly 流程的契约冲突。** 诊断：`classification validBound=1, orphan=0, DEVICE_TRUST_STATUS=INCONSISTENT, contradictions=[DEPOSIT_READY_WITHOUT_INTEGRITY]`，`depositReadyClaim=true` 但 `vaultIntegrityVerified=false`（金库尚未初始化）。

- `handoff-status` 把「已存入备份」作为 depositReadyClaim 传入；validator K04 要求声称就绪必须金库完整性已通过。但账户级流程中「存入 → InitializeOnly」之间金库本来就未初始化 → 该合法中间态必被判 INCONSISTENT，`depositReady` 恒 false，流程停在 `DEVICE_TRUST_INCONSISTENT`。
- K04 本身有 validator 单测（S05 的 `DEPOSIT_READY_WITHOUT_INTEGRITY`），12-14 已存在。**这是语义设计冲突，需要 Owner 决策**（K04 是否应只约束「声称金库已就绪」，而非「备份已存入」），不是单点代码笔误。

**族 D（1 项）— 与设备信任无关的生产缺陷。** `explicit-migration-browser` 的设备信任/授权流程已全部通过（到达 `READY_FOR_BROADCAST`），失败发生在最后访问 `/workflow/account-vault.html`：浏览器日志 `404 /workflow/shared/relay-clock.js`。`account-vault.mjs → shared/deposit-client.js → ./relay-clock.js`，而 `v25-workflow.mjs` 的 `/workflow/shared/:name` 白名单（`deposit-client.js, v3-file.js, keystore-v3.js, canonical.js, device-p256.js, password-deposit.js`）不含 `relay-clock.js`（`password-deposit.js` 同样 import 它）→ 模块图加载失败，按钮无处理器。这是真实产品缺陷，会使账户 KeyVault 页面在生产同样失效。基线白名单同样缺失。

## DT09 独立复现

沙箱（无 git 仓库内路径、独立 TEMP）已复现全部 10 项；`INSIDE_GIT_REPO` 密钥目录门禁未改动。

## DT10 因果结论

10 项 = 4 个独立根因，**无一由今日 validator / routes 改动引起**，且无一表明安全拒绝被削弱：
A 路由证据口径不一致（1 行级缺陷）；B 旧夹具（测试数据）；C K04 语义与账户流程冲突（需决策）；D 静态白名单遗漏（1 行级缺陷，非信任问题）。

## DT11 修复候选（本轮均未应用）

| 候选 | 范围 | 影响/风险 |
| --- | --- | --- |
| A-1 路由调用 `evaluateServerDeviceTrust` 时传 `hasHolderApprovalEvidence = 该 Owner 的 VALID_BOUND 数 > 0`（复用 snapshot 的 `boundDeviceCountValid`），与 snapshot 同口径 | `device-binding-routes.mjs` 2 处调用 | 仅当 Owner 已有有效绑定设备时才视为有持有人证据；仅孤儿绑定者仍 INCONSISTENT。需新增回归测试：孤儿/撤销/未配对仍 409 |
| B-1 旧夹具补 `deviceRegistry` + 已配对设备（不改预期，不降门禁） | 4 个测试文件夹具 | 无生产影响 |
| C-1（待 Owner 决策）K04 仅在声称「金库已就绪/可签名」时触发；「备份已存入、金库未初始化」作为独立合法状态 | validator + snapshot 传参 + R5.59 测试 | 触及安全语义，须独立评审与新增反例测试 |
| D-1 白名单加入 `relay-clock.js` | `v25-workflow.mjs` 1 行 | 低风险；可加静态模块图 404 检测测试 |

## DT12 独立安全评审（只读结论）

- 已证实仍然拒绝：孤儿绑定（B 族，409）、未配对设备、缺持有人批准的绑定（G5 其余用例全部通过）、跨账户绑定（S06 等通过）。
- A-1 若实施必须保证：valid=0（仅 ORPHAN_BOUND/撤销）时 K03 仍触发；不得以 `candidatePaired` 单独放行。
- 没有证据显示拒绝机制在本轮回归；但 **A、C 会让合法流程被拒（可用性缺陷）**，不是安全缺陷。
- 未验证项：真机/Relay 真实凭证、浏览器真机流程；`DEVICE_TRUST_VERIFIED` 仍 false。

## 门禁状态（未变）

DEVICE_TRUST_VERIFIED=false · PRODUCTION_E2E_SUCCESS=false · DEVICE_APPROVAL_ISSUED=false · BROADCAST_ENABLED=false · REAL_WALLET_V3_IMPORT_ALLOWED=false · RELEASE_STATUS=PENDING_VALIDATION。
