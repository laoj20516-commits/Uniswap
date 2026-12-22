# ERC-2612 Sponsored Executor（项目控制的 4337 Executor）

状态：**架构约定 FROZEN；激活 canary + 真实 Web 授权路径已在 Sepolia 跑通（§7.1b／§7.1c）；受限划转、停止划转、Postgres 预算结算仍待分别验收 → 生产统一路径保持 VALIDATION PENDING。**

本文描述在保留 **用户 EOA 为代币 owner** 的前提下，用 **项目控制的 EntryPoint v0.7 Executor** 代为调用 `BoundedSpender.activateErc2612Permit` 的路径。它**不**替代 Level 2 `ACCOUNT_BATCH`（执行账户为资产 owner），也**不**在完成前宣称与现有两条路径已统一。

已有路径对照：

| 路径 | 资产 owner | 用户签什么 | 谁付激活 gas | 谁调 `activate*` |
| --- | --- | --- | --- | --- |
| `ERC2612`（现网） | 用户 EOA | 代币 `Permit` | **relayer EOA** | relayer（`onlyOperator`） |
| `ACCOUNT_BATCH`（Level 2） | 执行账户 | `ControlledUserOperation` | paymaster | 执行账户 batch |
| **本路径（目标）** | **用户 EOA** | **仅代币 `Permit`** | **paymaster** | **项目 Executor**（`onlyOperator`） |

## 1. 三者关系（资产 owner / Executor / Executor controller）

```text
┌─────────────────────┐     签 1× 代币 Permit      ┌──────────────────────┐
│ MetaMask EOA        │ ─────────────────────────► │ BoundedSpender       │
│ = 资产 owner        │   owner / spender / value  │ spender = 本合约     │
│   · 持有 USDC 等    │                            │ onlyOperator 才能    │
│   · 授权主体        │ ◄── allowance / 激活状态 ──│ activateErc2612Permit│
│   · 停止划转对象    │                            └──────────▲───────────┘
└─────────────────────┘                                       │
                                                              │ msg.sender
┌─────────────────────┐     UserOp.sender                     │
│ Project Executor    │ ──────────────────────────────────────┘
│ Controlled4337Account│
│ = UserOp.sender     │     EntryPoint v0.7
│   · 无用户资产      │ ◄── Project Paymaster 付 gas
│   · 必须是 operator │
└──────────▲──────────┘
           │ controller 签 ControlledUserOperation(userOpHash)
┌──────────┴──────────┐
│ Executor controller │  项目密钥，仅服务器
│ = 服务器私钥地址    │  用户从不签 UserOp
└─────────────────────┘
```

| 角色 | 是谁 | 做什么 | 不做什么 |
| --- | --- | --- | --- |
| **资产 owner** | 用户 MetaMask EOA | 签代币 `Permit`；持有被划转代币；设置页停止划转 | 不签 UserOp；不付激活 gas |
| **Executor** | 项目 `Controlled4337Account`（`factory.getAddress(executorController, 0)`） | UserOp.`sender`；调用 `activateErc2612Permit` | 不持有用户代币；不用 `emergencyExit` 撤销用户授权 |
| **Executor controller** | 项目热钱包地址（私钥只在 SyncNode `.env`） | 对最终 `userOpHash` 做 EIP-712 `ControlledUserOperation` | 不暴露给前端；不替代 paymaster verifyingSigner（可同钥，推荐分钥） |

Level 2 对比：Level 2 里 **用户 EOA = controller**，**executionAccount = 资产 owner**。本路径里 **用户 EOA = 资产 owner**，**项目地址 = Executor controller**，**Executor = 仅执行壳**。

## 2. 必须补齐的条件（已确认）

1. **Executor 必须是 BoundedSpender 的 operator。**  
   `activateErc2612Permit` 带 `onlyOperator`。仅持有有效 Permit 不够；管理员须 `setOperator(executor, true)`。

2. **UserOperation 由项目签，不再请用户签。**  
   Executor 使用 `Controlled4337Account`，**controller = 项目密钥**（服务器）。用户不再对 `userOpHash` 签名。

3. **禁止先单独调用 `token.permit()`。**  
   激活函数在内部执行 `permit` 并消耗 nonce；提前提交会导致后续激活失败。

4. **显式配置启用；失败不回退。**  
   未配置本路径时，继续走现有 relayer `ERC2612`。一旦启用开关打开：缺 Executor / controller 密钥 / Level 2 赞助底座 / 链上非 operator → **明确报错**，**不**静默改走 relayer。

5. **关闭开关只影响新计划。**  
   已挂上 Executor 赞助条款／已绑定 `userOpHash` 的计划，必须继续走 Executor 恢复／重发；**禁止**改走 relayer 再执行同一 Permit。

## 3. 正确接入流程

```text
用户阅读并同意授权说明
→ MetaMask 签一次代币 Permit
   owner   = 用户 EOA
   spender = BoundedSpender
→ 后端核对 Permit、nonce、额度及截止时间
→ 写入计划赞助条款：calls = 精确 activateErc2612Permit(...)
→ 项目 Executor 构造 UserOperation（execute → BoundedSpender）
→ Stub → eth_estimateUserOperationGas → Final paymasterData
→ 服务器签 ControlledUserOperation
→ 持久化完整签名 UserOperation（sponsor_signed_user_op）
→ eth_sendUserOperation
→ 后端核验 UserOperationEvent（按 userOpHash）与用户 EOA 授权状态
```

## 4. 计划与职责字段

| 字段 | 含义 |
| --- | --- |
| `owner` / 资产 owner | 用户 EOA（`permit` 的 owner、allowance 主体） |
| `sponsored.executionAccount` / executor | UserOp.`sender`，项目 Controlled4337Account |
| `sponsored.controller` / executorController | 签 `ControlledUserOperation` 的项目地址 |
| `method` | 仍为 `ERC2612`（用户签 Permit）；赞助条款挂在 `sponsored` |
| `planToken` | 启用本路径时签发并服务器侧保存；paymaster 请求必须携带 |
| `signedUserOp` | Final+签名后、send 前持久化；恢复时只能重发这一份 |

Paymaster **仅**赞助该计划对应的单笔 `activateErc2612Permit`（精确 calldata：owner/token/value/deadline/v/r/s）。

回读检查 **用户 EOA**：ERC-20 allowance → BoundedSpender、激活来源 `Erc20Allowance`、lifetime / remaining、expiry；**不**检查 Executor 的代币余额作为授权成功条件。

撤销用户授权：针对 **用户 EOA** 的 `setTokenDisabled` / 设置页停止划转；**不**使用 Executor 的 `emergencyExit`。

## 5. 配置（显式启用）

全部仅服务器。开关打开后下列项齐备才受理**新**赞助激活；否则拒绝并说明原因。

| 变量 | 说明 |
| --- | --- |
| `SPONSOR_ERC2612_EXECUTOR_ENABLED` | `true` 才对**新计划**启用本路径（默认 `false` → 新计划仍用 relayer） |
| `SPONSOR_ERC2612_EXECUTOR` | 项目 Executor 地址（须等于 `factory.getAddress(controller, 0)`） |
| `SPONSOR_ERC2612_EXECUTOR_CONTROLLER_KEY` | Executor controller 私钥（签 UserOp；不入日志） |
| Level 2 底座 | 与 `ACCOUNT_BATCH` 相同：`CONTROLLED_ACCOUNT_FACTORY`、`SPONSOR_PAYMASTER_*`、`BUNDLER_URL`、日预算、`SPONSOR_MIN_PAYMASTER_STAKE_WEI` |

开关关闭后，只要 Executor 密钥与 Level 2 底座仍在，`recovery` 运行时仍可用于已绑定计划；缺密钥则明确报错，不回退 relayer。

## 6. 运维与恢复

- **提交管线（签名后冻结）：** Stub → `eth_estimateUserOperationGas` → Final（预算校验）→ 服务器签 → **持久化完整签名 UserOp** → `eth_sendUserOperation`。Final 之后不得再改 gas／paymaster 字段。
- **共享 Executor 并发：** 每个 `planId` 使用独立 EntryPoint v0.7 二维 nonce key；进程内 `withExecutorLock` 串行化 stub→send。
- **崩溃窗口：** Final 已签发但尚未 send 就重启时：若已持久化签名 UserOp → 先 peek 回执，无则**仅重发同一 UserOp**（同 nonce／同 hash）；若仅有 `userOpHash` 而无签名体 → 继续轮询，**不得**换 nonce 新建，**不得**仅凭超时认定旧操作不会执行。
- **关闭开关：** 只挡新计划；旧计划按上条恢复。
- **回读：** 只检查**用户 EOA** 的 ERC-20 allowance、`pullSource=ERC20_ALLOWANCE`、remainingLifetime、erc2612Expiry。

## 7. Canary 操作清单（**广播前单独确认**；VALIDATION PENDING）

### 7.1 费用

**以当次 Stub→estimate→Final 的 gas×fee 与预算上限为准**，不把文档中的 ETH 区间当作预算承诺。预检只读：paymaster deposit、stake、日预算剩余、当次 `eth_estimateUserOperationGas` 结果。

**`SPONSOR_MAX_OP_COST_WEI`（默认 / canary 批准的 0.01 ETH）是单次 UserOperation 费用上限，不是实际花费。** 实际花费以链上 `actualGasCost`／paymaster deposit 扣减为准；未回写时不得把上限写成“花了 0.01 ETH”。

### 7.1b Sepolia 激活 canary 记录

| 项 | 记录 |
| --- | --- |
| 结论 | 用户 EOA 留币、签代币 Permit；项目 Executor 经 ERC-4337 + Paymaster 完成 `activateErc2612Permit` → EOA ACTIVE |
| 激活 tx | `0x21473614d37ab9ea5ea88e7a4b088bb4b5c5eae94a63684af2884511ff2828d3`（block `11927168`） |
| userOpHash | `0xdf4d59f1a129528e2b535a69fb8a6148e4c2a8ba640f79814fd213b29c11b397` |
| paymaster | `0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC` |
| Executor | `0xB7478B8a1CeD0fA55B67280Ff512069B2a451e7F`（激活时未部署，UserOp 带 factory；事件 `success=true`） |
| owner / token / amount | `0x01b2Ac0a…` / `0x801a52e0…` / raw `1000000`（1 测试币） |
| Permit nonce | 签名时 `token.nonces(owner)=2`（激活成功则该 nonce 已消费；后续计划须重读） |
| EOA 回读 | `allowance=1000000`，`remainingLifetime=1000000`，`erc2612AuthorizationExpiry=1794743556`，`tokenDisabled=false` |
| 费用上限 | 批准 / 配置 `0.01 ETH`（**上限，非实际花费**） |
| actualGasCost | EntryPoint `UserOperationEvent`：**`1821097518210975` wei ≈ `0.001821097518210975` ETH**（`actualGasUsed=1214065`）；**低于** 0.01 ETH 上限 |
| 预算结算 | 链上：`actualGasCost` 已由 paymaster 支付且 `success=true`。Canary 使用**进程内** `MemorySponsorLedger`，**未**走生产 Postgres 日预算 settle；常驻 SyncNode 的预算记账仍待在真实 API 路径验收 |
| 只读补录脚本 | `npx tsx scripts/readCanaryUserOpActualGas.ts` |
| 仍待（须**单独批准**） | 见 **§7.4**：受限划转、停止划转、常驻 API + Postgres 预算结算。MemorySponsorLedger canary **不**证明生产预算持久化 |

### 7.1c Sepolia Web 授权路径（apps/web → backend → SyncNode）

| 项 | 记录 |
| --- | --- |
| 结论 | **PASS（激活）**：EOA 留币 → 用户签 USDC `Permit` → 项目 Executor／Paymaster 代付激活 → Web 显示成功。截图证明签名请求与成功态；完整签名次数／费用来源仍须对照运行日志与链上 `UserOperationEvent` |
| 代表 owner | Account 6 `0x043f2F2dC8aF1a2C8d988989059eDAe8a20FA60a`（Circle Sepolia USDC `0x1c7D…`；钱包仍 0 ETH／20 USDC） |
| 先前缺陷（已修） | (1) `rowToPlan` 丢弃 ERC2612 `permit_expiration` → Stub 抛 `not a sponsored plan V2`；(2) `verifyErc2612Activation` 要求 `tx.to === spender`，误拒 EntryPoint bundle →「activation was not sent to the spender」；(3) backend activate 超时 20s → **120s** |
| 回归锁定 | `permitPlan.test.ts` → `sponsored Executor readActivationStatus`：EntryPoint 回执确认；错误 paymaster／call／owner 事件失败；旧误判 FAILED **仅在完整证据通过后**自愈；UNKNOWN 不重复广播 |
| 仍待 | **§7.4 A／B／C**；生产 **VALIDATION PENDING**。本节**不**授权新的 Sepolia／主网广播 |

### 7.2 部署／授权动作

| # | 动作 | 谁 | 备注 |
| --- | --- | --- | --- |
| 1 | 选定 Executor controller 热钱包（仅服务器持钥） | 运维 | 可与 paymaster verifyingSigner 分钥 |
| 2 | `factory.getAddress(controller, 0)` → `SPONSOR_ERC2612_EXECUTOR`；必要时 `createAccount` | 运维 | |
| 3 | BoundedSpender admin：`setOperator(executor, true)` | admin | 缺则 `EXECUTOR_NOT_OPERATOR` |
| 4 | Level 2 底座齐（factory / paymaster / stake / deposit / bundler / 日预算） | SyncNode | 与 ACCOUNT_BATCH 共用 |
| 5 | `.env`：`SPONSOR_ERC2612_EXECUTOR_ENABLED=true` + executor + controller key | SyncNode | 缺项拒绝、不回退 relayer |
| 6 | 本地全量 `vitest` + `tsc` 通过 | 开发 | |
| 7 | **只读预检**（不广播）：`npx tsx scripts/erc2612SponsoredExecutorPreflight.ts` — 真实 canary Permit（签名不广播）→ 实际 activate calldata → planId nonce key → 真实 Stub → `eth_estimateUserOperationGas`；**不**调用 Final／send；**不用**假签名／假 paymasterData／nonceKey=0。若用 state override 须显式标注（当前脚本不使用） | 双方 | |
| 7b | **`setOperator(executor, true)`**（admin 付 gas 广播）— **单独批准**；不在只读步骤内 | admin | 预检 `operator==false` 时保持 FAIL |
| 8 | **单独确认后** canary 广播（Final／send／预算预留） | 双方 | Sepolia canary 已通过：tx [`0x21473614…2828d3`](https://sepolia.etherscan.io/tx/0x21473614d37ab9ea5ea88e7a4b088bb4b5c5eae94a63684af2884511ff2828d3)；owner `0x01b2Ac0a…`／token `0x801a52e0…`／amount `1e6`；Executor `0xB7478B8a…` |

### 7.3 退出／回滚（语义）

1. **`SPONSOR_ERC2612_EXECUTOR_ENABLED=false`：** 仅停止**新计划**走 Executor；已绑定计划继续 Executor 恢复。密钥与 Level 2 底座应保留到在途计划结清。
2. **`setOperator(executor, false)`：** 撤销的是 **Executor 的执行权限**，不是赞助本身。撤销上链生效后，**之后**再执行的激活会回滚，但仍可能消耗 paymaster gas；**此前已成功的用户授权不会被撤回**。停赞助还需管 paymaster deposit／validity；停用户划转用 EOA `setTokenDisabled`。
3. 用户侧：对用户 EOA `setTokenDisabled`／设置页停止划转（不用 Executor `emergencyExit`）。

### 7.4 后续验收安排（**计划 only — 不构成广播授权**）

**当前闸门（已确认）：** 顺序固定为 **A 受限划转 → B 停止划转 → C-local（PGlite）→ C-Postgres（真库）**。生产保持 **VALIDATION PENDING**。**A、B 已通过**。**C-local 与 C-Postgres 都尚无广播授权**（本节文字不构成批准）。Account 6 已 `tokenDisabled`，**不可**再作激活 owner。C 候选 owner 为 Account 7 `0x87F0961C6E4e40948B222d247d7cCB102629A059`。

激活 canary + Web 授权 + `UserOperationEvent.actualGasCost` 只读补录已完成；下列三项须**分别**验收，且每步单独批准后再广播。

| # | 验收 | 做法 | 核对点 | 广播？ |
| --- | --- | --- | --- | --- |
| A | **受限划转** | 从已 ACTIVE 的用户 EOA 拉取**部分额度**（建议 **0.1 测试币** = raw `100000`） | EOA 扣款、Treasury 收款、`remainingLifetime`／allowance 下降与额度一致 | **已通过**（见下） |
| B | **停止划转** | 在**仍有剩余额度**时由用户 EOA 执行 `setTokenDisabled(token, true)`；再**只模拟** pull | 拒绝原因为 **`TokenDisabled`／`TOKEN_DISABLED`**，不是额度耗尽；**预期失败的 pull 不广播** | **已通过**（见下；失败 pull 未广播） |
| C-local | **常驻 API + 持久化 PGlite** | 同一 `LOCAL_PGLITE_DIR`（默认 `.pglite-dev`）上再跑一次赞助激活 | 预留 → `actualGasCost` 结算 → 剩余预留释放；**重启同一 PGlite 目录后不重复扣账** | **已通过**（见下；**未划转**）。PGlite **不能**代替 C-Postgres |
| C-Postgres | **真 Postgres 复验** | `DATABASE_URL` + `npm run dev`，多进程并发与事务竞争 | 与 C-local 相同的预留／结算／释放／重启不重复，并覆盖并发争用 | **待办**；未开始。生产 **VALIDATION PENDING** |

#### §7.4 C 只读准备（2026-10-16，**未批准广播**）

| 前置 | 状态 |
| --- | --- |
| Account 6（`0x043f…FA60a`） | **不可再作激活 owner**：USDC 已 `tokenDisabled=true` |
| C owner | Account 7 `0x87F0961C6E4e40948B222d247d7cCB102629A059`（Web MetaMask，Sepolia） |
| 未停用 | spender `tokenDisabled(owner, USDC)=false` |
| Permit | Circle USDC `0x1c7D…7238`：`name=USDC`、`version=2`、`nonces(owner)=0`（`nonces` 可读，支持 ERC-2612） |
| lifetime budget | 链上 `lifetimeBudget=0`、`spentLifetime=0`。`grantableAmount` 在 budget 为 0 时按请求金额授予（未冻结上限）。余额 **20 USDC**，覆盖既有激活额度 raw `1000000`（1 USDC）。`allowance=0`、`remainingLifetime=0`、`expiry=0`（尚未激活） |
| ETH | owner SepoliaETH **0**；赞助激活由 paymaster 付 gas，owner 无需 ETH |
| 常驻 API | `:4100` `/health` ok；`.env` **无 `DATABASE_URL`** → 当前为 **`dev:local-db`**（持久化 PGlite + `PostgresSponsorLedger`） |
| C-local 批准 | **已批准**（见上表）：1 USDC／0.01 ETH 上限／Final+send／本地结算+重启；**禁止 pull** |
| C-local 预快照 | `GLOBAL` window `1792108800`：`reserved_wei=0`，`spent_wei=2839791028397910`；Account 7 尚无 SETTLED 预订；既有 plan `7b0749f5…` 为 `NOT_STARTED`（amount `1000000`／ERC2612） |
| C-local 步骤 | **已完成**（见 §7.4 C-local 记录） |
| C-Postgres | **待办**；多进程并发与事务竞争不在 C-local 范围内 |
| 广播 | C-local **已批准**（激活 only，不划转）；生产 **VALIDATION PENDING** |

#### §7.4 A 记录（2026-10-16，已批准）

| 项 | 记录 |
| --- | --- |
| owner / token | `0x043f2F2d…FA60a` / Circle USDC `0x1c7D…7238` |
| amount | raw `100000`（0.1 USDC） |
| operationId | `0x1a9bc394dd3439b2e893cb20aa4157a85c6d8a827b829741722e5ac2fcd4c455` |
| tx | [`0x2e0a2457…0eb0be`](https://sepolia.etherscan.io/tx/0x2e0a2457fabd347f6b1e6991b6f2978a98c936d9b232029648195d6b700eb0be)（`CONFIRMED`，strategy `RELAYER`） |
| before → after | owner USDC 20 → **19.9**；treasury 13.8 → **13.9**；allowance／remainingLifetime 1000000 → **900000** |

#### §7.4 B 记录（2026-10-16）

| 项 | 记录 |
| --- | --- |
| 停止交易 | Account 6 自付 gas 调用 spender `setTokenDisabled(USDC, true)`；Web 显示「已停止划转」；钱包约 0.05 → 0.0498 SepoliaETH |
| 停止后链上 | `tokenDisabled=true`；`remainingLifetime` 仍为 **900000**（不是额度耗尽） |
| 模拟 pull | `pull(owner, USDC, 100000)` **仅 `eth_call`**，回滚 **`TokenDisabled(owner, token)`**；**未广播** |

#### §7.4 C-local 记录（2026-10-16，已批准；**未划转**）

| 项 | 记录 |
| --- | --- |
| owner / token / amount | Account 7 `0x87F0961C…9A059` / Circle USDC / raw `1000000`（1 USDC） |
| 路径 | Web → backend `POST /api/syncnode/permit2/activate` 202 → 常驻 `dev:local-db`（`.pglite-dev`） |
| plan | `87d5fc14-36f1-4406-8e5d-d1f4c369799b`；`activation_status=CONFIRMED`；`sponsor_status=CONSUMED` |
| tx | [`0xa16fce91…7df560`](https://sepolia.etherscan.io/tx/0xa16fce912484f241ae5852c0e22c1d01cb6577659e6c57116db59597777df560) |
| 链上 | `allowance=1000000`，`remainingLifetime=1000000`；**未 pull** |
| 费用上限 | 批准 **0.01 ETH**。预留 `cost_wei=1672437037908572`（约 0.00167 ETH，低于上限） |
| 结算 | 预订 `SETTLED`；`actual_wei=sponsor_actual_gas_cost=1419933016092574`（约 0.00142 ETH）。当日 `GLOBAL`／`POLICY sepolia-level2-v2`／`TOKEN`／`OWNER`（controller `0x0eb8…8c00`，**不是**用户 EOA）`spent_wei` 均 **+1419933016092574**（`2839791028397910` → `4259724044490484`）；`reserved_wei` 回到 **0**（未用预留已释放） |
| 重启 | 重启同一 `.pglite-dev` 后再读该 plan 仍为 `CONFIRMED`；上述 `spent_wei`／`actual_wei`／`closed_at` **不变**（不重复扣账） |

说明：

- A／B 证明的是 **用户 EOA 作为资产 owner** 的划转与停止语义；不得用激活成功代替。
- **C-local** 证明持久化 PGlite 上的预留、结算、释放与重启防重复；**不能**代替 **C-Postgres**（真库、多进程并发、事务竞争）。MemorySponsorLedger canary 两者都不能代替。
- 全文状态继续：**VALIDATION PENDING**。本节文字本身**不授权**任何 Sepolia／主网广播。

## 8. 与文档总状态的关系

- [LEVEL2_DIRECT4337.md](LEVEL2_DIRECT4337.md) 的 Level 2 结论不变。
- **激活 canary（§7.1b）+ Web 授权（§7.1c）+ §7.4 A／B／C-local** 已证明激活、受限划转、停止，以及持久化 PGlite 预留／结算／释放／重启不重复扣账；**§7.4 C-Postgres 未做**；**生产统一路径仍保持 VALIDATION PENDING**。
- 不得仅凭激活 canary、Web 成功截图、MemorySponsorLedger 或现有 `ERC2612` relayer／Level 2 结果宣称整条赞助划转 + 生产预算路径已就绪。
