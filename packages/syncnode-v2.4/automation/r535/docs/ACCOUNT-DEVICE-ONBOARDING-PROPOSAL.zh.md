# 新账户显式接入方案（设备追加绑定 + 账户独立 KeyVault）

**状态：G1 已实现（未真机验收）；G2 未实现；G3/G4/G5 UI 真机渲染通过；G5 安全验收自动化切片已过、`G5_SECURITY_VERIFIED=false`（15:39 清单仍占位 → r556 受阻后自动加载 inventory）；暂停 G6/G7。** 持有人确认：只要设备持有人批准，不要求钱包 A 二次同意。不改变 R5.35 授权模式（Password Unlock + DeviceApproval + Timed Unlock Session），只补齐"钱包 A 以外的账户"如何合规地获得这三项能力。详见 `G5-SECURITY-ACCEPTANCE.zh.md`。

G1 实现：`POST /api/device-binding/options`（body 仅 `deviceId`）→ 配对设备批准 → `POST /api/device-binding/:id/commit`（body 仅 `deviceRequestId`）。网关 `verifyBinding()`；`server/device-binding-routes.mjs`；审计 `<dataDir>/device-owner-binding.jsonl`。

S03 解绑（2026-12-10，单测/HTTP 集成测试通过，未部署、未真机）：`POST /api/device-binding/unbind/options`（body 仅 `deviceId`，返回解绑对象与影响说明）→ `POST /api/device-binding/unbind/:id/commit`（body 必须回传 `deviceId`、`ownerAddress`、`confirm:true`）。只需该 Owner 的会话，且登录不超过 5 分钟；**不需要设备参与**，设备丢失/被盗时持有人仍能撤销。只移除本会话 Owner；设备只绑别人时与"未知设备"返回同样的 404，不暴露其他 Owner。解绑后写入 `v24DeviceUnbound`，autobind 不再自动绑回；重新绑定仍走 G1（需设备持有人批准）。配置写入失败时内存与文件一起回滚。绑定/解绑的所有拒绝都写审计 `device_binding_rejected`。解绑**不撤销**链上 Active #3 权限和已在运行的授权。

## 1. 背景

2026-12-10 真机录屏：手机 TronLink 连接 `TURkt…`（非钱包 A），R5.48 流程停在 `OWNER_SESSION_VERIFIED_AWAIT_DEVICE_APPROVAL`，`boundDeviceCount=0`。

- R5.48 `autoBindOwner:true` 让"本次 Owner"随手机连接账户变化（`CONNECTED_PHONE_ACCOUNT`）。
- 设备归属 `v24DeviceOwners` 不随之变化：12 台设备全部只绑钱包 A。
- 结论：Owner 可以随手机切换，但设备批准能力不得自动跟随，否则 DeviceApproval 退化为 Owner 登录签名的重复。

## 2. 现状核实（源码）

| 能力 | 现状 | 位置 |
| --- | --- | --- |
| 账户独立 KeyVault | **已有**：按会话 Owner 选择，`/api/account-vault/*`（status / handoff / migration / unlock / lock / revoke） | `server/account-key-vault-routes.mjs`，`v25-main.mjs` `createAccountKeyVaults` |
| 账户 KeyVault 初始化 | 已有，但前置要求"设备已绑定该 Owner" | `account-key-vault-routes.mjs` `migration/options` |
| 设备 → Owner 绑定 | **只有**手工编辑 `v25.local.json` 或自动绑定（仅无主设备，2026-12-10 已修） | `server/v24-device-owner-autobind.mjs` |
| DeviceApproval 网关 | 校验 `binding.allows(deviceId, owner)`，未绑定直接 `DEVICE_OWNER_NOT_BOUND` | `sync-node-tron/.../device-approval.mjs` |
| 特殊用途批准先例 | `DEVICE_APPROVAL_ACCEPTANCE`：relay 固定计划，网关禁止其授权生产计划 | `device-approval-routes.mjs` L32、`device-approval.mjs` L86 |
| 统一授权（Active #3） | **R557-08：按 plan 选账户 KeyVault**（实验已接线；真机 E2E 仍 BLOCKED） | `v25-main.mjs` `resolveVault` → `resolveAccountVaultForPlan` |
| R5.48 手机执行器 | R5.2 开启时 Owner 会话后**一律暂停**，与设备是否绑定无关 | `web/pwa/r548-task-runner.js` L517 |

## 3. 缺口

- **G1 无显式绑定入口**：新账户唯一合规前置（设备绑定）没有经过人确认的接口；网关又要求先绑定才能批准，形成先有鸡还是先有蛋。
- **G2 统一授权只认钱包 A**：即使 G1 解决、账户 KeyVault 初始化完成，Active #3 统一授权仍会被 `Unified vault plan mismatch` 拒绝。
- **G3 手机侧无指引**：设备数为 0 时页面停在"等待"，不说明需要接入。

## 4. 目标流程

```text
手机 TronLink 连接账户 X
  → V2.5 Owner 登录挑战（证明控制 X）
  → handoff-status：X 名下设备数 = 0 → 进入「新账户接入」
  → 用户在页面选择一台已配对设备 D（列表只显示 deviceId 前缀 / 类型）
  → POST /api/device-binding/options（会话 Owner = X，deviceId = D）
      relay 创建 purpose=DEVICE_OWNER_BINDING 的批准请求
  → 设备 D 持有人在配对手机上核对完整地址 X 并批准（WebAuthn / P-256 签名）
  → POST /api/device-binding/commit
      校验通过 → v24DeviceOwners[D] 追加 X（不删除钱包 A），持久化，写审计
  → 账户 X：/api/account-vault 存入 V3 备份 + InitializeOnly（复用现有接口）
  → 账户 X：统一授权 / Active #3（需 G2 改造）
```

## 5. 设计要点

### 5.1 绑定批准（G1）

- 计划固定结构，由服务端生成，不接受调用方字段：
  `{id:'device-owner-binding:<uuid>', purpose:'DEVICE_OWNER_BINDING', walletAddress:<X hex41>, deviceId:D, existingOwners:[…], expiresAt:≤5 分钟}`。
- `walletAddress` 只取自已验证的 Owner 会话，不取请求体。
- 新增独立校验函数 `verifyBindingApproval(plan, approval)`：
  - 要求 `plan.purpose === 'DEVICE_OWNER_BINDING'`；
  - **跳过** `binding.allows`（这正是要建立的绑定），但仍校验设备已配对、签名、planHash、nonce、有效期、`approval.deviceId === plan.deviceId`。
- 普通网关 `verify()` / `verifyBoundApproval()` 两条路径都**拒绝** `DEVICE_OWNER_BINDING` 用途（对齐 `DEVICE_APPROVAL_ACCEPTANCE` 先例；当前 P-256 路径没有用途检查，需补）。
- commit 只做追加：`[...existing, X]` 去重；不修改、不删除其他 Owner。
- 一次批准只绑一台设备、一个账户；批准请求一次性消费。
- 审计：`device-owner-binding.jsonl` 记录 deviceId、Owner、批准 id、时间、操作者会话 id；不记录令牌。
- 解绑：已实现为 `/api/device-binding/unbind/*`（见文首），只需该 Owner 的近期会话，不需要设备批准（否则失控设备会成为撤销自身的唯一批准方）；不允许一个 Owner 解绑另一个 Owner。

### 5.2 统一授权按账户选 KeyVault（G2）

- `createUnifiedAuthorization` 改为按 `plan.walletAddress` 从 `accountVaults.get(owner)` 取 vault；钱包 A 走 `legacy`，行为不变。
- `owner-vault-service.mjs` 的 `ownerHex41` 一致性校验保留，每个 vault 只认自己的 Owner。
- `handoff-status` 的 `turn` 和 `vaultConfigured` 改为读取会话 Owner 的账户 vault，而不是全局 `ownerVault`；同时把 `DONE` 改名为 `KEYVAULT_READY`，避免误读为 DeviceApproval 完成。

### 5.3 手机侧（G3）

- `boundDeviceCount===0` 时显示"此账户尚未接入：需要已配对设备批准绑定"，并提供进入接入流程的按钮；不自动发起任何请求。
- 显示完整地址 X 供核对；切换账户立即停止（现有行为）。
- **已实现（PWA 执行页）**：`tronlink-migration-ready.html` 面板「设备绑定管理」+ `device-binding-ui.js`：区分钱包连接 / 设备绑定 / 交易授权；展示 `handoff-status` 的绑定与 KeyVault 字段；手动「发起绑定 → 配对设备批准 → 提交绑定」；解绑需 `confirm`；不关闭 DeviceApproval、不用自动化跳过批准。P02/P03（KeyVault 归属与完整性）仍为后续项。
- **2026-12-12 真机 UI 打磨（`rev=r553-g3-ui-polish`）**：探测步 ⚠ 与绿色「批准成功」区分；本机配对状态明示；KeyVault 中文说明；诊断 Token 脱敏；未绑定时禁用解绑。`G3_IPHONE_RENDER_PASS` 可通过；`G3_BINDING_E2E_PASS` 仍须设备持有人批准后验收。

### 5.4 设备状态诊断（G4）

区分三层，避免把「浏览器无 deviceId」误读成「服务端无设备」或「账户已绑定」：

1. 当前浏览器会话是否保存 `syncnode-device-id` / 设备注册会话（本机）。
2. V2.4 relay 是否存在已配对设备（`pairedDeviceCount`）。
3. 当前 Owner 会话账户是否已有**经过批准**的设备绑定（`boundDeviceCount`）。

只读 `GET /api/device-binding/diagnostics`（可选 `?deviceId=` 查候选：是否配对、是否绑本账户、是否有任意 Owner、凭证提示）；不返回其他 Owner 地址；`deviceId` 不是批准权证明。PWA 按钮跑 G4-01…08；审计 `device_status_diagnostics`。

### 5.5 设备信任与隔离（G5）

在已确认「服务端有配对设备、本账户 bound=0」后，重点转为管理与隔离，而不是更多文案：

- **G5-01…03**：`diagnostics.inventory` 列出已配对设备（预览、类型、公钥、是否绑本账户、是否已有任意归属）；选择填入 `deviceId` ≠ 批准。
- **G5-04**：持有人批准仍只能走 G1 options→设备批准→commit；面板永不宣称 `DEVICE_BINDING_VERIFIED`。
- **G5-05**：`POST /api/device-binding/preflight` dry-run（`DEVICE_NOT_PAIRED` / `DEVICE_ALREADY_BOUND` 等），不创建 relay 请求；审计 `device_binding_preflight`。
- **G5-06**：以 `boundToThisOwner` / 持久化 `v24DeviceOwners` 为准。
- **G5-07/08**：KeyVault 归属与结构探针；`vaultIntegrityVerified` 保持 false，直至独立完整性核验。
- **G5-09/10**：独立实验账户真机 E2E 与审计完整性；单测 ≠ 真机验收。

## 6. 安全边界

- 绑定批准必须由**设备持有人**在配对手机上确认；Owner 登录签名不能替代。
- 不支持"凭钱包 A 会话把设备授权给 X"之类的跨 Owner 代办。
- 广播仍默认关闭；本方案不改变 `V25_ALLOW_BROADCAST`、`PRODUCTION_E2E_SUCCESS` 判定。
- 待持有人决定：**是否还要钱包 A（现有 Owner）对追加绑定做二次同意**。默认方案只要求设备持有人批准；若 12 台设备持有人与钱包 A 持有人可能不是同一人，应加此要求。

## 7. 改动范围（预估）

| 包 | 文件 | 内容 |
| --- | --- | --- |
| sync-node-tron | `unified-workflow/device-approval.mjs` | `verifyBindingApproval`；两条路径拒绝绑定用途 |
| syncnode-v2.4 | 新增 `server/device-binding-routes.mjs` | options / commit / revoke / 审计 |
| syncnode-v2.4 | `server/v25-main.mjs`、`server/v25-workflow.mjs` | 挂载路由；统一授权按账户选 vault；handoff-status 改读账户 vault 与改名 |
| syncnode-v2.4 | `web/pwa/r548-task-runner.js`、执行页 | 设备数为 0 的接入指引 |

## 8. 验收

- 单测：绑定用途不能用于生产计划；生产批准不能用于绑定；未配对设备、过期、重放、planHash 不符、deviceId 不符均拒绝；commit 只追加、钱包 A 绑定不变；非本人 Owner 不能解绑。
- 每项测试须先在未修复代码上失败。
- 真机：账户 X 完成绑定 → 账户 KeyVault 初始化 → 统一授权到签名回传（不广播）；钱包 A 原流程复测不受影响。单测通过不等于真机验收。
