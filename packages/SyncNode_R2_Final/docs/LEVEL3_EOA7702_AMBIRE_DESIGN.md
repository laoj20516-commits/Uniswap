# Level 3 原地址 EIP-7702（Ambire）适配路径 — 设计与文件清单（修订 2）

**状态：** 设计修订稿。允许编写**不涉及上链**的实现与测试；§12 的上链操作与真实代付在 §14 的待决项关闭前**不进行**。主网 **`NOT APPROVED`**。
**测试账户：** `0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640`（Ambire 新建，0 ETH）。目标账户 `0xcC92…3964` 暂不导入。
**证据基础：** [`LEVEL3_PHASE0_WALLET_EVIDENCE.md`](LEVEL3_PHASE0_WALLET_EVIDENCE.md) H 节——仅证明钱包把请求送到项目端点、接受 stub、界面显示项目代付；**最终代付、签名、上链、三调用执行均未验证**。

## 修订记录

| 日期 | 内容 |
| --- | --- |
| 2026-10-19 | 初稿 |
| 2026-10-19 | 修订 2：按评审修正 ① `approve` 返回 `false` 的兜底范围（§5.3、T3 两种初始授权）；② 删除“委托目标不在任何签名里”与“换实现必然验签失败”的错误表述（§2、§10）；③ 核对 Ambire 首次升级的调用顺序（§4.1），缺授权时记为“当前适配方案不兼容”；④ 预约与对账沿用 Direct4337 的保守恢复与完整确认条件（§6.3、§8）。D1–D5 按评审结论登记（§13） |

---

## 1. 目标链路

```text
dapp 发 wallet_sendCalls（atomicRequired, paymasterService.url = 项目端点, context = {planId, planToken, planHash}）
  → Ambire 构造 UserOp（sender = 测试 EOA，EntryPoint v0.7，callData = executeBySender(calls)）
  → 项目 ERC-7677 网关 stub（isFinal:false，无效签名）
  → 用户“Hold to sign” → [首次] Ambire 签 7702 授权 → 带授权重估 → 网关 final（核验、预约、签名）
  → Ambire 签 UserOp → Ambire 的 Bundler → EntryPoint
  → 测试 EOA 在自身地址上下文执行：
       [已有非零授权时：token.approve(Permit2, 0)]
       ① token.approve(Permit2, approvedAmount)
       ② Permit2.approve(token, PolicySpender, amount, expiration)
       ③ PolicySpender.activateByOwner(policyHash)
  → 项目对账，分别回读“委托状态”和“业务授权状态”
```

外层交易发送者是 Bundler；三／四调用的 `msg.sender` 与 `Policy.owner` 都必须是测试 EOA。

## 2. 已核实的事实（只读）

| 事实 | 来源 |
| --- | --- |
| `AmbireAccount7702` 写死 EntryPoint v0.7；实现 `0x5A7FC11397E9a8AD41BF10bf13F22B0a63f96f6d`，Sepolia runtime codehash `0x386e55cb86f9a31fdb7926ceab54847aa4542b7a0517216144a956982a21ade3` | 源码 + 链上 |
| 代付时 Ambire 走 Bundler；未升级 EOA 走 Bundler 时由钱包自签 7702 授权（`shouldSignAuthorization`） | `ambire-common` `v2` `src/libs/account/EOA7702.ts` |
| 估算阶段对未升级 EOA 使用状态覆盖（运行时代码 = AmbireAccount7702），故 stub 请求不带 `eip7702Auth` | 同上 `getBundlerStateOverride` |
| `getAtomicStatus()` 恒为 `supported`（“to make dapps recognize it correctly”）——该声明本身不能作证据 | 同上 |
| Ambire 在有未确认 UserOp 时使用随机 192 位 nonce key（`uniqueNonce`），否则用 `erc4337Nonce` | `src/libs/userOperation/userOperation.ts` `getUserOperation` |
| `executeBySender` 仅在被调用方 **revert** 时整批回滚，**不检查返回值**；`to == address(0)` 的调用被**静默跳过** | `AmbireAccount.sol` |
| `activateByOwner` 只核验 `allowance(owner, Permit2) ≥ lifetimeBudget`（**不是等于**）、Permit2 额度 `== lifetimeBudget`、到期合法 | `Level3PolicySpender.sol` |
| 项目 Paymaster `0x1207…68dC`：已质押；`STUB_SIGNATURE` → 不 revert、`sigFailed` | `level3StubSignatureCheck.ts` |
| 已部署 AmbireAccount7702 校验 UserOp 签名的是钱包的 EIP-712 `Ambire4337AccountOp` 摘要（域 `Ambire`/`1`/`chainId`/`verifyingContract = sender`/`salt = 0`，消息含 gas 字段、`paymasterAndData`、`callData`、`calls[]` 与 `hash = userOpHash`），Unprotected 模式（末尾 `0x00`）；**不是**直接对 `userOpHash` 签名 | `ambire-common` `get7702UserOpTypedData`；T0 实测（直接签 `userOpHash` 得 `AA24`） |
| **7702 授权元组本身由 EOA 签名，覆盖目标实现地址、`chainId`、`nonce`**；但它与本次 UserOperation、项目 Paymaster 签名**没有形成绑定**——v0.7 的 `userOpHash` 与 `SponsoredPlanPaymaster.getHash` 均不覆盖它 | [EIP-7702](https://eips.ethereum.org/EIPS/eip-7702)、EntryPoint v0.7、`SponsoredPlanPaymaster.sol` |

## 3. 账户绑定

- 计划的 `controller`、`executionAccount`、`Policy.owner` 三者**相等**，均为测试 EOA；`userOp.sender` 必须等于它。
- 新 PolicySpender 经已部署的 `Level3PolicyFactory 0x3206…87F4` 按 `Policy(owner = 测试 EOA, …)` 部署；以 `predictAddress(policy)` + `POLICY_HASH` 回读核验。为 `0xFB65…eB69` 部署的 Spender **不复用**。
- 注册表新增账户类别 `EOA7702_AMBIRE`（`execution_account == controller`），与 `DIRECT4337` 记录互不覆盖。
- 委托实现以**完整地址 + runtime codehash** 核验；写入部署代际配置，启动时与链上比对，不一致则开关保持关闭。

## 4. 委托状态与首次升级

### 4.1 Ambire 首次升级的调用顺序（源码核对，`v2` 分支；已安装 v6.22.6 须在 T1 实测确认）

`signAccountOp.ts` `sign()`（用户按下“Hold to sign”后）：

1. 若 `shouldSignAuthorization(byBundler)`（未升级 EOA）：**先**签 7702 授权 `{chainId: 当前网络, contract: getContractImplementation(…), nonce: accountState.nonce}`，并置 `shouldReestimate = true`；
2. `#getInitialUserOp(shouldReestimate, eip7702Auth)`：带授权重估，`getUserOperation` 把 `eip7702Auth` 写入 UserOp；
3. `#getPaymasterUserOp` → ERC-7677 `pm_getPaymasterData`：请求体为 `getCleanUserOp(userOp)`，只剔除 `activatorCall`、`bundler`，**保留 `eip7702Auth`**；
4. 之后才签 UserOp（Ambire 7702 typed data，`wrapUnprotected`）。

结论：按源码，final 请求**应当**携带已签好的授权，设计不会被调用顺序阻断。若 T1 实测 final **不带**授权：网关照常拒绝，结果记为“**当前适配方案与该钱包版本不兼容**”，**不**归因为“钱包无法零 ETH 升级”。

### 4.2 网关的三类委托状态

每次请求读 `eth_getCode(sender)`：

| 状态 | 判定 | stub | final |
| --- | --- | --- | --- |
| `AMBIRE_DELEGATED` | code == `0xef0100 ‖ 0x5A7F…6f6d` 且实现 codehash == 固定值 | 可 | 可；若带 `eip7702Auth`，必须同样指向该实现 |
| `UNDELEGATED` | code 为空 | 可（仅估算） | **仅当**带 `eip7702Auth` 且通过 §4.3；不带则拒绝（“没有代码”不能单独放行） |
| `FOREIGN` | 其他任何代码（含 MetaMask DeleGator） | 拒绝 | 拒绝 |

### 4.3 `eip7702Auth` 核验（`UNDELEGATED` 的 final 必需）

1. `address` == `0x5A7F…6f6d`（完整地址），实现当前 codehash == 固定值；
2. `chainId` == `11155111`（**拒绝 `0`**）；
3. `nonce` == `eth_getTransactionCount(sender, "pending")`；
4. 按 EIP-7702 摘要 `keccak256(0x05 ‖ rlp([chainId, address, nonce]))` 恢复签名者，必须 == `sender`；
5. 授权元组随预约记录持久化，对账时与上链交易的 `authorizationList` 逐字段比对（§8）。

**这些检查只能证明“检查当时”的情况**：网关签名后，最终执行时账户是否仍委托到同一实现，链下无法保证（§10）。

## 5. 计划与调用

### 5.1 计划

- 复用 Direct4337 的计划生成：Policy 模板、`currentErc20Allowance` 决定三／四调用、`approvedAmount == lifetimeBudget`、`permit2Expiration` 上下界、`minActiveWindow`、token runtime codehash 白名单。
- `planHash` 覆盖：账户类别、委托实现地址与 codehash、Paymaster、EntryPoint、调用序列、Policy、到期。

### 5.2 调用与 nonce

- 外层编码 `callData = executeBySender([(to, 0, data)…])`（`0xabc5345e`），服务端编码后与请求 `callData` **逐字节相等**；另行解码逐条核对目标、顺序、参数、`value == 0`、无 `to == 0`。
- `initCode` 为空、无 factory。
- `nonce`：取其 192 位 key，要求 `nonce == EntryPoint.getNonce(sender, key)`（兼容 Ambire 的随机 key）；`(chain, sender, nonce)` 唯一预约防重放。

### 5.3 `approve` 返回 `false` 的兜底范围（修正）

Ambire `executeBySender` 不检查返回值，第 ③ 步只核验 `allowance ≥ lifetimeBudget`：

| 初始 ERC-20 授权 | `approve` 返回 `false` 且不改额度 | 结果 |
| --- | --- | --- |
| 0（三调用） | ① 无效果 | ③ `AllowanceInsufficient` → 整批回滚 |
| 已有且 `≥ lifetimeBudget`（四调用） | 清零与重授权均无效果，额度保持原值 | ② 仍成功，③ **可能通过** → 激活，ERC-20 授权停留在原值（可能大于 `lifetimeBudget`） |

因此**不能**表述为“所有 `false` 返回值都会回滚”。这与 Controlled4337 路径（基线 §7.5 账户内按 SafeERC20 规则检查返回值）不等价。在 §14 D6 决定前，**支持范围收窄为**：token 白名单只收“失败时必 revert、成功时返回 `true` 或无返回值”的代币（审查结论写入代际配置）；返回 `false` 的代币不入白名单。T3 两种初始授权都要实测并如实记录。

## 6. ERC-7677 网关

### 6.1 入口

钱包扩展直接请求（已观察到 `Origin: chrome-extension://…`），端点不能要求内部密钥或 CSRF；以 `context.planId` + `context.planToken`（仅发给创建计划的会话）+ `planHash` 定位与授权，按 sender 限速、按计划限 stub 次数。

### 6.2 stub

只做 §3–§5 只读核验与预算预检；返回 `isFinal:false`、`paymasterPostOpGasLimit`、`STUB_SIGNATURE`。不预约、不签名。

### 6.3 final（沿用 Direct4337 保守机制）

1. 全部核验 + gas／费用上限（priority fee、baseFee 倍数、PVG、总 gas、单笔成本）；
2. 若计划已有预约：相同操作且已有签名 → **原样返回已持久化的 paymasterData**（不签新窗口）；相同操作但无签名 → `RESERVATION_PENDING_RECOVERY`；不同操作 → `RESERVATION_CONFLICT`；
3. 首次：**同一数据库事务**内预约 Level 3 预算 + 共享 GLOBAL 预算 + `(chain, sender, nonce)` 唯一，`validUntil` 按计划确定性计算；
4. 只有 CAS 胜出者签名；签名后核对恢复出的签名者 == 代际配置的 Paymaster 签名者，再以 CAS `RESERVED → SPONSORED` 持久化 `paymasterData`、`userOpHash`、授权元组；
5. **签名失败或持久化失败都不释放预约**：记录保持 `RESERVED`，由 `recoverReserved` 以相同字节、相同 `validUntil` 重签；释放只能经 `finalized` 证明的过期（§8）。

代价：Ambire 若在重估后以不同 gas 再次请求 final，会得到 `RESERVATION_CONFLICT`，该计划只能等过期后重新发放。这是有意的保守取舍。

### 6.4 禁止自动降级

dapp 请求 `paymasterService.optional: false`；但第 2 步已观察到 Ambire 在 stub 被拒时仍回退显示自付，服务端无法阻止。对策：前端在网关拒绝或返回非项目 Paymaster 时停止流程并提示“请在钱包中拒绝”；对账只承认 `UserOperationEvent.paymaster == 0x1207…68dC`；测试期间所有非代付确认一律取消。

## 7. 开关、白名单、预算

| 配置（SyncNode） | 默认 | 规则 |
| --- | --- | --- |
| `LEVEL3_EOA7702_ENABLED` | `false` | 独立于 `LEVEL3_DIRECT4337_ENABLED` |
| `LEVEL3_EOA7702_CONFIG` | — | 代际 JSON：委托实现地址 + codehash、Paymaster 与签名者、EntryPoint、token 白名单（含审查结论）、Policy 模板 |
| `LEVEL3_EOA7702_ALLOWED_SENDERS` | 空 | **必须非空**；本阶段只有 `0xFe06…a640`（及 T2／T3 的一次性 EOA） |
| `LEVEL3_EOA7702_DAILY_BUDGET_WEI` | — | 必填；≤ 共享 GLOBAL；独立预算范围 `LEVEL3_EOA7702` |
| `LEVEL3_EOA7702_MAX_FEE_WEI` | — | 必填；单笔上限 |
| 链 | — | 只允许 `11155111`；其他链拒绝启动 |

任一项缺失或核验失败：开关保持关闭并记录原因代码。

## 8. 对账与确认（沿用 Direct4337 完整条件）

`UserOperationEvent.success = true` **不足以**进入 `CONFIRMED`。必须全部满足：

1. 收据 `status = success`、确认数 ≥ 配置值；回读所在区块哈希 == 收据区块哈希；
2. 解码交易：`handleOps` 的目标 EntryPoint、UserOp（sender、nonce、`callData` 逐字节、paymasterAndData）与持久化记录一致，`userOpHash` 重算一致；
3. 首次升级：交易类型为 4，`authorizationList` 含且仅含与持久化元组一致的授权；
4. `UserOperationEvent` 恰好一条，sender、paymaster、nonce 一致；
5. Spender `Activated` 事件恰好一条，`policyHash`、`owner`（= 测试 EOA）、`permit2Expiration` 一致；
6. 同一区块回读：账户代码 == `0xef0100 ‖ 实现`；`token.allowance(EOA, Permit2) == approvedAmount`；`Permit2.allowance(EOA, token, Spender)` 的 amount、expiration、nonce 一致；`activated` 且未 `paused`／`revoked`；`policy().owner` == EOA；`spentLifetime == 0`。

`success = false` → `REVERTED`（仍校验 1–4）；`finalized` 区块时间 > `validUntil` 且 EntryPoint nonce 未变 → `EXPIRED`；预算不退款。

**委托状态与业务状态分开记录**（每次测试前后）：

| 维度 | 回读项 |
| --- | --- |
| 委托 | `eth_getCode(sender)`、实现 codehash、EOA 交易 nonce、EntryPoint nonce |
| 业务授权 | ERC-20 授权、Permit2 授权（amount／expiration／nonce）、Spender `activated/paused/revoked`、`policy().owner` |
| 代付 | 事件 `paymaster`、`actualGasCost`、预算计数器 |

**三／四调用整体回滚，不代表首次 7702 委托也撤销**：授权元组在执行前处理，即使 UserOp 执行 revert，委托仍保留。失败用例须分别断言“委托状态”和“业务授权未变化”。

## 9. 验收测试矩阵

| # | 场景 | 方式 | 期望 | 必须记录 |
| --- | --- | --- | --- | --- |
| T0 | 合约行为预验证 | **本地 Sepolia 分叉 + 真实 EntryPoint v0.7 与 AmbireAccount7702 字节码**（Foundry `vm.signAndAttachDelegation` / Anvil 分叉 + `handleOps`） | 覆盖 T2、T3 全部分支 | 委托与业务状态分列 |
| T1 | 首次零 ETH 升级 + 激活成功 | `0xFe06…a640`，Ambire 真实钱包 | 同一代付 UserOp 内完成委托与三调用 | 实际钱包确认次数（逐个截图）；final 是否带 `eip7702Auth`；§8 全部条件；0 ETH 前后不变 |
| T2 | 末步失败回滚（与首次升级同批） | 本地一次性 EOA 自签授权与 UserOp | `success = false`；委托**已设置**；业务授权**未变化** | 同上分列；`actualGasCost` |
| T3a | `approve → false`，初始授权 0 | 同 T2，测试代币 `FalseApproveToken` | ③ `AllowanceInsufficient`，整批回滚 | 同上 |
| T3b | `approve → false`，已有足额授权 | 同 T2，先设足额授权 | **如实记录**：③ 可能通过、ERC-20 授权停留原值 | 同上；对照 §5.3 |
| T4 | 网关拒绝路径 | Ambire 与单元测试：非白名单、过期、`callData` 被改、`FOREIGN`、授权指向他处／`chainId = 0`／nonce 错、不同 gas 重请求 | final 拒绝或 `RESERVATION_CONFLICT`，不签名、不释放 | 拒绝码；钱包是否回退自付（只记录，不签） |
| T5 | 已委托后的第二次激活 | `0xFe06…a640`，新 Policy 版本 | 无需授权；必要时四调用 | 日常操作确认次数（与 T1 分开） |

T2／T3 在 Sepolia 上的提交**不作承诺**：正常 Bundler 可能拒收确定会失败的操作（估算或模拟阶段）。T0 在本地分叉经真实 EntryPoint 先证明回滚语义；Sepolia 提交只作补充，被拒收如实记录。T2／T3 验证合约与对账，不验证钱包确认次数。

## 10. 残余风险与限制

1. **委托绑定缺口：** 授权元组与本次 UserOp、Paymaster 签名未绑定。网关签名后，Bundler 可替换为该 EOA 签过的其他授权，或账户在执行前被改委托；**其他实现可能接受相同签名，甚至不检查账户签名**，因此不能保证“换实现后验签必然失败、不会扣代付”。链下核验只能证明检查当时的情况。本阶段以账户白名单 + 预算上限 + 对账识别控制**损失上限**，这**不能替代**链上绑定。
2. 钱包回退自付无法由服务端阻止（§6.4）。
3. 依赖 Ambire 的 Bundler 支持 v0.7 `eip7702Auth`；T1 前不作保证。
4. `approve → false` 兜底范围见 §5.3。
5. 本地工具连接 Sepolia 时，部署与 T1–T5 **都会产生真实测试网交易**（部署者付 gas、Paymaster 存款被扣）。

## 11. 文件清单

**SyncNode（新增）**

| 文件 | 作用 |
| --- | --- |
| `src/level3/eoa7702/ambireAccount7702.ts` | 实现常量、`executeBySender` 编解码、委托状态分类 |
| `src/level3/eoa7702/authorization.ts` | `eip7702Auth` 解析与 §4.3 核验 |
| `src/level3/eoa7702/eoa7702Plan.ts` | `EOA7702_AMBIRE` 计划与 `planHash` |
| `src/level3/eoa7702/eoa7702Gate.ts` | ERC-7677 stub／final（§6） |
| `src/level3/eoa7702/eoa7702Reconcile.ts` | §8 确认条件、过期证明、双维度回读 |
| `src/level3/eoa7702/eoa7702Config.ts` | §7 配置解析，失败即关闭 |
| `test/mocks/FalseApproveToken.sol` | T3 测试代币（仅测试配置） |

**SyncNode（修改）**

| 文件 | 改动 |
| --- | --- |
| `src/level3/direct4337Plan.ts` | 抽出与外层编码无关的调用序列生成（Direct4337 行为不变，现有测试保护） |
| `src/db/schema.sql`、`src/db/migrate.ts` | **实现时改为分表**：`level3_eoa7702_plans`（含 `owner`、计划令牌哈希）、`level3_eoa7702_budget`；nonce 预约**共用** `level3_direct_nonces`（两条路径间也防重放）；共享 GLOBAL 计数不变。`direct4337Store.ts` 未改 |
| `src/level3/direct4337Registry.ts`、`direct4337Provision.ts` | 账户类别 `EOA7702_AMBIRE`；只部署 Spender |
| `src/level3/index.ts`、`src/config.ts`、`.env.example` | 导出；§7 配置，默认关闭 |

**测试（新增）**

- vitest：`authorization.test.ts`、`ambireAccount7702.test.ts`、`eoa7702Plan.test.ts`、`eoa7702Gate.test.ts`（每个拒绝码、预约冲突与恢复、不释放）、`eoa7702Reconcile.test.ts`（§8 每一条不满足时不进入 `CONFIRMED`）。
- Foundry（T0）：`test/Level3Eoa7702Activation.t.sol`；补 `SponsoredPlanPaymaster` 对 `STUB_SIGNATURE` 返回 `sigFailed` 的测试。

**脚本（新增）**：`level3Eoa7702Provision.ts`、`level3Eoa7702Harness.ts`（本地运行；连接 Sepolia 时产生真实测试网交易）、`level3-eoa7702-e2e.html`、`level3Eoa7702SelfSigned.ts`、`level3Eoa7702Readback.ts`。

**本阶段不改：** backend 代理、`apps/web`。

## 12. 链上操作清单（§14 关闭后，每项执行前单独确认）

1. 部署 PolicySpender（owner = `0xFe06…a640`，snUSD）。
2. 部署 `FalseApproveToken` 及 T2／T3 一次性 EOA 的 PolicySpender。
3. T1、T5：用户在 Ambire 中确认；T2、T3：脚本提交（可能被 Bundler 拒收）。均由共享 Paymaster 代付。

## 13. 评审结论登记

| # | 结论 |
| --- | --- |
| D1 | 有条件同意：共享 `SponsoredPlanPaymaster` **只用于受控 Sepolia 实验**；白名单与预算只限制损失，不替代链上绑定委托实现（§10.1 保留） |
| D2 | 同意：先用 snUSD；USDC 下一阶段 |
| D3 | 有条件同意：一次性 EOA 自签失败用例；先在本地分叉经真实 EntryPoint 验证回滚（T0），不承诺能送进 Bundler |
| D4 | 同意：只接受 `chainId = 11155111`，拒绝 `0` |
| D5 | 同意：只做本地测试工具；连接 Sepolia 时仍产生真实测试网交易 |

## 15. 实现进度（不涉及上链，2026-10-20）

| 模块 | 文件 | 测试 |
| --- | --- | --- |
| 账户编解码与委托分类 | `src/level3/eoa7702/ambireAccount7702.ts` | `tests/eoa7702AmbireAccount7702.test.ts` 12 项；`executeBySender` 编码与 Ambire 在 Sepolia 实际发来的 `callData` **逐字节一致** |
| `eip7702Auth` 解析与 §4.3 核验 | `src/level3/eoa7702/authorization.ts` | `tests/eoa7702Authorization.test.ts` 18 项 |
| 计划 | `src/level3/eoa7702/eoa7702Plan.ts`；`direct4337Plan.ts` 抽出 `level3ActivationSequence`（Direct4337 行为不变） | `tests/eoa7702Plan.test.ts` 24 项 |
| 存储（预约、nonce、双预算、不可变字段、finalized 过期） | `src/level3/eoa7702/eoa7702Store.ts`、`schema.sql`、`migrate.ts` | `tests/eoa7702Store.test.ts` 22 项 |
| ERC-7677 网关（§6，含 `planToken`、不释放、相同请求恢复） | `src/level3/eoa7702/eoa7702Gate.ts` | `tests/eoa7702Gate.test.ts` 27 项 |
| 确认条件（§8） | `src/level3/eoa7702/eoa7702Reconcile.ts` | `tests/eoa7702Reconcile.test.ts` 16 项（事件成功但回读不符不进入 `CONFIRMED`；revert 仍要求委托已设置） |
| T0 | `test/level3/Level3Eoa7702Activation.t.sol`、`test/mocks/FalseApproveToken.sol`、fixtures（`scripts/level3DumpRuntimeFixtures.ts` 导出，AmbireAccount7702 codehash 与固定值一致） | 6 项全部通过，见下 |

全量回归：SyncNode vitest 60 文件 767 项通过；Foundry 16 套件 226 项通过；`tsc --noEmit` 通过。

**T0 结果（本地；真实 Sepolia 运行时字节码 etch 到真实地址：EntryPoint v0.7、AmbireAccount7702、Permit2；不是钱包或 Bundler 证据）：**

| 用例 | 结果 |
| --- | --- |
| T1 首次升级 + 激活（同一代付 UserOp） | 委托 = `0xef0100 ‖ 0x5A7F…6f6d`；`Policy.owner` = EOA；两层授权在 EOA 名下；EOA 0 ETH；Paymaster 存款减少 |
| T5 已委托后再次激活（四调用） | 通过，无需授权 |
| T2 末步失败 | 两层授权回滚、未激活、EntryPoint nonce 仍消耗；**委托保留** |
| T3a `approve → false`，初始授权 0 | 第 ③ 步拒绝，整批回滚；委托保留 |
| T3b `approve → false`，已有 2× 授权 | **未回滚**：激活成功，ERC-20 授权停留 2×，仅 Permit2 层为预算——§5.3 缺口实测成立 |
| `STUB_SIGNATURE` | `validatePaymasterUserOp` 返回 `SIG_VALIDATION_FAILED`，不 revert |

**第二批（2026-10-20，D6 = A 之后）：**

| 模块 | 文件 | 测试 |
| --- | --- | --- |
| 代币准入（chainId + 地址 + runtime codehash；代理须固定实现与 codehash 并附升级风险审查） | `src/level3/eoa7702/tokenAdmission.ts` | `tests/eoa7702Config.test.ts`（准入部分）；网关、注册表、开户各自的“未准入／代码变化”用例 |
| 配置与开关（§7；`approveSemantics` 必须为 `REVERTS_ON_FAILURE` 并附 Foundry 证据路径） | `src/level3/eoa7702/eoa7702Config.ts`、`config/level3.eoa7702.sepolia.json`（离线解析通过）、`src/config.ts`、`.env.example`（默认关闭） | `tests/eoa7702Config.test.ts` 29 项（含 T3b 类代币在配置阶段被拒） |
| 网关接入准入 | `eoa7702Gate.ts`：每次请求核对准入、计划固定的 codehash 与链上代码 | `tests/eoa7702Gate.test.ts` 29 项 |
| 注册表（`level3_eoa7702_registry`；owner 必须为 EOA；CREATE2 盐独立域） | `src/level3/eoa7702/eoa7702Registry.ts` | `tests/eoa7702Registry.test.ts` 17 项 |
| 开户（所有拒绝都在部署前） | `src/level3/eoa7702/eoa7702Provision.ts`、`scripts/level3Eoa7702Provision.ts`（**未运行**；运行即产生 Sepolia 交易）、`scripts/level3DirectProvisionLocalDb.ts --kind eoa7702` | `tests/eoa7702Provision.test.ts` 11 项 |
| 双维度快照与回读 | `src/level3/eoa7702/eoa7702Snapshot.ts`、`scripts/level3Eoa7702Readback.ts`（只读） | — |
| snUSD 准入证据 | `test/level3/Eoa7702TokenAdmission.t.sol` | 6 项（含 `FalseApproveToken` 准入失败反例） |

全量回归（本地）：SyncNode vitest 63 文件 826 项；Foundry 17 套件 232 项；`tsc --noEmit` 通过。

**第三批（2026-10-20，不上链三项）：**

| 模块 | 文件 | 测试／结果 |
| --- | --- | --- |
| 计划发放 | `src/level3/eoa7702/eoa7702Issuance.ts`；存储新增不可变 `sessionBinding` | `tests/eoa7702Issuance.test.ts` 12 项 |
| 对账 | `src/level3/eoa7702/eoa7702Reconciler.ts`（按 `userOpHash` 查 `UserOperationEvent` → 同块双维度快照 → §8 → CAS） | `tests/eoa7702Reconciler.test.ts` 5 项 |
| 本地 HTTP／钱包测试环境 | `scripts/level3Eoa7702Harness.ts`、`scripts/level3-eoa7702-e2e.html` | 冒烟（本地、临时 PGlite）：见下 |
| T2／T3 自签 | `scripts/level3Eoa7702SelfSigned.ts` | 本地分叉 3/3 通过，见下 |
| 部署参数只读预览 | `scripts/level3Eoa7702DeployPreview.ts` | Sepolia 只读，不签名不发送 |

**计划发放的边界：**

- `planToken = HMAC(secret, "SyncNode.Level3.Eoa7702.planToken", sessionId, planId)`，base64url；只返回给创建它的会话，**不入库、不进日志**（库里只有 `keccak256(planToken)` 与会话绑定 `HMAC(secret, "…session", sessionId)`）。不知道服务端密钥就无法预测；换会话得到的令牌不同。
- 同一会话重复申请：计划未过期即**复用同一计划**（`reused: true`），不新建、不预约。预算只在网关最终阶段对该计划预约一次，同一 `planId` 的重复最终请求返回已持久化结果或 `RESERVATION_CONFLICT`。
- 另一会话申请同一 owner **尚未过期**的未完结计划：`PLAN_OPEN_IN_ANOTHER_SESSION`。会话绑定只保护仍可使用的计划；计划过期后不论哪个会话申请，都只有在 finalized 证明后才置为 `EXPIRED` 并签发新计划，否则 `PLAN_RECOVERY_PENDING`（避免会话 cookie 丢失后 owner 被永久锁住，同时不放宽过期判定）。
- 发放前核对：白名单、注册表条目、generation 未退役、注册表链上复核（含代币准入 codehash）、Spender 未激活、Policy 剩余有效期 ≥ `minActiveWindowSeconds`。

**测试环境（harness）的边界：**

- 默认 **dry-run**：`pm_getPaymasterData` 在进入网关前即拒绝（`HARNESS_DRY_RUN`）；网关的签名函数在 dry-run 下也直接拒绝（第二道防线）；不预约、不签名、不上链。`--sponsor` 必须显式给出，启动日志带警告。
- 会话 Cookie `HttpOnly; SameSite=Strict`；日志不含 planToken、会话、密钥、RPC 地址。
- 测试页通过 EIP-6963 选钱包；展示当前 EOA、计划 owner、`Policy.owner`（三者不一致即标红并禁用发送）、代币、终身／单笔／每日额度（按代币精度）、treasury／operator／guardian、Spender、Permit2 到期、计划过期、三／四调用、运行模式与代付方、计划状态、委托与业务两栏快照。只有在 Sepolia 且三者一致、计划为 `ISSUED` 时才调用 `wallet_sendCalls`（`atomicRequired: true`、`paymasterService.optional: false`）。

冒烟结果（dry-run，本地临时 PGlite，进程内临时变量，未写 `.env`）：`/api/info` 正常（snUSD 精度 6）；白名单内但未开户的 `0xFe06…a640` → `OWNER_NOT_REGISTERED`；白名单外的 `0xcC92…3964` → `SENDER_NOT_ALLOWED`；`pm_getPaymasterData` → `HARNESS_DRY_RUN`；畸形 stub 请求 → 网关拒绝。

**T2／T3 自签（本地 anvil 分叉 Sepolia；分叉上真实合约；仅在分叉上改写 Paymaster `verifyingSigner` 槽，不使用真实代付密钥；不是钱包或 Bundler 证据）：** 每个场景使用全新 0 ETH EOA，经真实 PolicyFactory 部署 owner = EOA 的 Spender，自签 7702 授权与 `Ambire4337AccountOp`，type-4 交易调用真实 EntryPoint `handleOps`。`--broadcast` 本阶段直接拒绝（退出码 2）。`FalseApproveToken` 只部署在分叉上；正式准入检查与网关**没有**任何绕过开关。证据：`work/level3-eoa7702-selfsigned/2026-10-20T11-13-29-775Z.json`。

| 场景 | 构造 | UserOp | 回滚原因 | 委托 | 业务 | 实际 gas |
| --- | --- | --- | --- | --- | --- | --- |
| T2 末步失败 | 提交前由 guardian 暂停 Spender | 失败 | `PolicyPaused` | `UNDELEGATED → AMBIRE_DELEGATED`，EOA nonce 0→1，EntryPoint nonce 0→1 | 不变（两层授权 0，未激活） | 315,710 |
| T3a `approve → false`，初始 0 | 分叉上的 `FalseApproveToken` | 失败 | `AllowanceInsufficient` | 同上，保留 | 不变 | 296,983 |
| T3b `approve → false`，已有 2× | 同上，预置 2× 授权 | **成功** | — | 同上 | 激活；ERC-20 授权停在 2×，Permit2 = 预算（不支持代币反例） | 319,430 |

全量回归（本地）：SyncNode vitest 65 文件 843 项；Foundry 17 套件 232 项；`tsc --noEmit` 通过；新增文件无 `as unknown`。

**部署约束（2026-10-20 核对后补齐）：**

- 费用硬上限（`src/level3/eoa7702/eoa7702DeployPlan.ts`）：`gasLimit ≤ 16,777,216`、`maxFeePerGas ≤ 2 gwei`、`maxPriorityFeePerGas ≤ maxFeePerGas`，最大费用 `gasLimit × maxFeePerGas ≤ 0.033554432 ETH`。发送时显式带上这三项（EIP-1559），不再使用会截断的 `withGasMargin`。
- gas 不截断：固定的 gasLimit 须比估算高至少 20%（预览时取估算 × 130%，若超过上限则只有在上限仍留 ≥ 20% 余量时才取上限，否则拒绝）；发送前重新估算，同样不满足即 `DEPLOY_GAS_ESTIMATE_OVER_LIMIT` 停止。基础费 + 优先费 > maxFee、成本超上限、部署者余额不足同样停止。
- 固定参数：`scripts/level3Eoa7702DeployPreview.ts` 读取最新区块时间，**只算一次** expiration，写出固定参数文件（Policy、policyHash、盐、预测 Spender、费用、预览区块、`deployBy = 预览区块 + 1 天`、配置文件哈希）。`scripts/level3Eoa7702Provision.ts` 必须给 `--fixed`，逐项重算比对，任何不同、超过 `deployBy`、配置文件被改都拒绝；默认只检查，`--broadcast` 才发送与登记。
- `--sponsor` 必须有稳定的 `LEVEL3_EOA7702_PLAN_TOKEN_SECRET`（已在本机生成写入 `.env`，未输出）。
- 测试：`tests/eoa7702DeployPlan.test.ts`（到期取整、余量、费用、文件往返）与 `tests/eoa7702Provision.test.ts`（固定参数与费用拒绝、只检查不发送、广播按固定费用发送）。

**第一笔 Spender 部署的固定参数：** `config/level3.eoa7702.sepolia.spender-fe0694cc-v1.json`（预览区块 11954996，`2026-10-20T11:28:24Z`；expiration `2026-11-20T00:00:00Z`；`deployBy` `2026-10-21T11:28:24Z`）。只检查模式已对其完整通过（未发送、未登记）。

**第一笔 Spender 部署（2026-10-20，经确认执行）：**

- 交易 `0x2286755e1ce19627edbe9dbc87cdd6da2343b0c45ca344a2e0990e068dbd56f3`，区块 11955046，nonce 176，`status = success`。
- gas 用量 13,247,152（上限 16,777,216 的 79.0%；估算 13,459,760），有效 gas 价 1.000000015 gwei，**实际费用 0.01324715219870728 ETH**（上限 0.033554432 ETH）。
- 回读（区块 11955050）：Spender `0x8a73F9097727B3501DBA26D632CaF178c5dAB662` 的 `policy()` 13 个字段与固定参数文件逐项一致，`POLICY_HASH = 0x1e92…60db`，未激活、未暂停、未撤销，runtime codehash `0x3b8158aa…b37a`；owner 仍未委托、nonce 0；两层授权为 0。
- 注册表 `level3_eoa7702_registry`：`(11155111, 0xFe06…a640, v1)` → 同一 Spender、盐与 policyHash，`ACTIVE`。登记前 `.pglite-dev` 已备份到 `D:\SyncNode_backups\pglite-dev_pre_eoa7702_spender_v1_20261020`。
- 部署前加了两道保护：部署者存在待确认交易即拒绝（防重复广播）、发送后先记录交易哈希再等回执。日志：`work/level3-eoa7702-deploy/spender-fe0694cc-v1-broadcast.log`。

**T1 第 1 次尝试（2026-10-20 11:45–11:59Z，`--sponsor`，已停止）：**

- 执行前读数：EOA 未委托，EOA nonce 与 pending nonce 都为 0，EntryPoint nonce 0，两层授权 0，Policy 未激活，`Policy.owner` = EOA，Paymaster 押金 0.0302 ETH（`work/level3-eoa7702-t1/pre-readback.json`）。数据库备份：`D:\SyncNode_backups\pglite-dev_pre_eoa7702_t1_20261020`。
- 计划 `bcf8aded-d80f-4ec1-8945-6033c1b8d2d1` 签发（3 笔调用）。Ambire 显示 Batch(3) 并标注“is sponsoring this transaction”（stub 通过网关逐字节比对；显示的赞助方名称来自 Ambire 缓存的 `127.0.0.1` 应用名，网关未返回 `sponsor.name`）。
- 最终请求被网关拒绝：`PRE_VERIFICATION_GAS_TOO_HIGH`（上限默认 200,000）。拒绝发生在预约之前：计划仍为 `ISSUED`，无预约、无代付签名、无 userOpHash。Ambire 随即退回自付（约 0.0007 ETH），按约定点 Reject。链上无变化（代码 `0x`、pending nonce 0）。赞助测试服务已关闭。
- 未知项：Ambire 实际的 `preVerificationGas` 数值；最终请求是否携带 `eip7702Auth`（授权检查排在 gas 上限之后）。harness 已增加只记数值字段的请求日志（不含 context／planToken、不含签名），dry-run 下也会记录。

**T1 dry-run 诊断（2026-10-21 12:48–13:00Z，无 `--sponsor`，gas 上限未改）：**

- 改动：网关新增纯函数 `eoa7702GasLimitRefusals`（`checkLimits` 复用，行为不变）与可选 `sponsorName`（ERC-7677 `sponsor.name`，按模式区分“真实赞助（会上链）”／“DRY-RUN（最终代付会被拒绝）”，页面标题同步）；harness 对 `pm_getPaymasterData` 在 dry-run 拒绝与网关之前写出 `work/level3-eoa7702-t1/final-request-*.json`（十六进制与十进制、授权目标／chainId／nonce 与校验结果、不含签名；不预约、不调用签名者）。签发修正：会话绑定只保护**未过期**计划，过期计划不论哪个会话申请都须 finalized 证明（新增回归测试）。
- 计划 `ab0e8f7a-ac04-4756-a02c-5a027ac03e23`（旧计划 `bcf8aded…` 经 finalized 证明置为 `EXPIRED`）。Ambire 显示的赞助方名称为 DRY-RUN 名称。按住签名后最终请求被 dry-run 拒绝，Ambire 退回自付，按约定 Reject。回读（区块 11962569）：代码 `0x`、nonce 0、两层授权 0、未激活（`work/level3-eoa7702-t1/post-dryrun-readback.json`）。
- **首次升级授权：满足现有检查。** 最终请求携带 `eip7702Auth`：目标 `0x5A7F…6f6d`（= 固定实现）、chainId 11155111、nonce 0（= pending nonce 0），签名恢复出的地址 = EOA，`check: OK`。
- **最终请求数值**（`final-request-2026-10-21T12-55-28-436Z.json`）：PVG 455,076（`0x06f1a4`）、VGL 229,676、CGL 444,956、pmVGL 60,000、pmPostOp 0；maxFee 0.5775 gwei、priority 0.5775 gwei、baseFee 36 wei。总 gas 1,189,708，最大赞助成本 0.000687 ETH（上限 0.002）。唯一拒绝码 `PRE_VERIFICATION_GAS_TOO_HIGH`。
- **PVG 分析：** 单位无误（gas 单位，十六进制与十进制一致）。同一会话内未带授权的报价为 PVG 169,994／VGL 209,902，带授权后为 455,076／229,676：PVG 增加 285,082，而 EIP-7702 每个授权的固有成本为 25,000（即便 PVG 与 VGL 各计一次也只 ~50,000），不是重复计入能解释的。fork 实测（同一组合约、同样 3 笔调用 + 7702 授权）整笔 `handleOps` 交易 gasUsed 仅 209,646–233,191（已含 21,000 固有、calldata、授权成本），以 PVG 80,000 提交时打包方仍有盈余。结论：fork 总 gas 与钱包 PVG 的差异证明该报价明显偏高，但不足以精确断言差额的构成（例如全部是打包方利润）；按 fork 消耗推算 PVG ≈ 80,000–100,000 即足够，现行 200,000 已有约 2 倍余量。
- 若接受该估算：PVG 在 EntryPoint 中按申报值全额计费，按本次费率预计实际扣费约 (455,076 + ~235,000) × 0.5775 gwei ≈ 0.0004 ETH，其中约 0.0002 ETH 超出 fork 实测消耗。第二个 dry-run 样本可选：重复得到同一数值也不能证明定价合理，不作为推进前提。

**PVG 测试例外（2026-10-21 评审结论 A：仅 Sepolia T1，接受尚未完全解释的估算溢价；不代表认定该估算合理，不是生产默认值）：**

- 范围：只在 harness 显式给出 `--first-upgrade-pvg-exception <固定参数文件>` 时启用；网关构造时要求 Sepolia、owner 在白名单内、例外上限 > 常规上限且 ≤ `EOA7702_FIRST_UPGRADE_PVG_CEILING`（500,000）。harness 启动时要求注册表当前 `ACTIVE` 条目与固定参数文件的 Spender、policyHash、版本一致。本次为 `0xFe06…a640`、版本 1 Policy（`0x1e92…60db`）、Spender `0x8a73…B662`。
- 适用条件（全部满足才放宽到 500,000，否则仍按 200,000）：计划 owner／Spender／policyHash 与例外一致；尚无预约；EOA 当前未委托；最终请求带 `eip7702Auth` 且签名恢复地址、目标实现、chainId、nonce 全部核验通过，实现 codehash 与固定值一致（`DELEGATE_CODE_MISMATCH` 检查）。其他 gas／费率检查、单笔 0.002 ETH、每日 0.006 ETH 与共享全局预算不变。
- 一次性：数据库表 `level3_eoa7702_pvg_exceptions`，主键 `(chain_id, owner)`、`plan_id` 唯一，记录操作指纹与 PVG；在预约事务内插入，失败则整个预约回滚（不扣预算、不占 nonce）。永不释放：计划过期、回滚、重新发计划都不会获得新额度（`PVG_EXCEPTION_ALREADY_USED`）。
- 幂等：同一计划同一指纹的重试返回已持久化结果；并发的相同请求只产生一次占用、一次预约，并返回同一签名（预约冲突或持久化竞争时重读记录）；变更后的请求被拒（PVG 仍超常规上限时为 `PRE_VERIFICATION_GAS_TOO_HIGH`，否则 `RESERVATION_CONFLICT`）。
- 测试：`tests/eoa7702Gate.test.ts`（未配置仍拒绝、放行并占用、常规值不占用、> 500,000／无授权／已委托／其他 Spender／其他 Policy／他人签名／实现 codehash 变化／nonce 落后均拒绝、其他费用与成本上限不变、相同重试、变更请求、并发相同、并发不同、过期后重新发计划不获新额度、构造参数校验）与 `tests/eoa7702Store.test.ts`（只限首次升级、第二次占用整体回滚）。临时变异（去掉占用冲突、放宽“未委托”条件）均使对应测试失败后已恢复。全量回归 66 个文件／902 项通过，`tsc` 通过。
- 未包含：重新启动 `--sponsor`。恢复真实赞助须另行确认。

**T1 真实赞助重试（2026-10-21 13:36–14:07Z，经确认执行；`--sponsor` + PVG 例外，单笔 0.002／每日 0.006 ETH 与共享全局预算未改）：**

- 执行前（区块 11962750，`retry-pre-readback.json`／`retry-pre-db.json`）：EOA 代码 `0x`、EOA nonce 0、EntryPoint nonce 0，实现 codehash 与固定值一致；两层授权 0；Policy 未激活、未暂停、未撤销，`Policy.owner` = EOA；例外表为空。数据库备份 `D:\SyncNode_backups\pglite-dev_pre_eoa7702_t1_retry_20261021T133700Z`。旧计划 `ab0e8f7a…` 已过期，按现有规则经 finalized 证明置为 `EXPIRED` 后签发新计划 `278c72e0-fa3b-449a-b373-2d09c619e5bb`。
- 最终请求（`final-request-2026-10-21T13-41-58-309Z.json`）：带 `eip7702Auth`（目标 `0x5A7F…6f6d`、chainId 11155111、nonce 0 = pending，`check: OK`）；PVG **342,739**（dry-run 时为 455,076，同一钱包两次报价不同）、VGL 200,013、CGL 444,956、pmVGL 60,000、pmPostOp 0；maxFee 1.100000003 gwei、priority 1.099999981 gwei。预约的最大成本 0.001152478803143124 ETH。例外在预约事务内占用（`level3-eoa7702-pvg-exception-claimed`），随后代付签名。
- 钱包：Ambire 显示 Batch(3) 与“真实赞助（会上链）”赞助方名称，未出现自付；按住签名一次后显示 Confirmed。
- 链上：交易 `0xbe7e1ac17c04a7266fcf38bb07df1291143175ae70a2e68aaed3156d5d2b4de1`，区块 11962781（`0xba68…276d`），type 4，`status = success`，打包方 `0x4337…9e5d`，整笔 gasUsed 830,744、有效 gas 价 1.442897562 gwei（打包方付出 0.001198678492246128 ETH）。`UserOperationEvent`：userOpHash `0x79c8aca6628e4e873a8a7827066e839d1b0207bde0f54908137d072c606d37f4`，success，**actualGasCost 0.000994775098191318 ETH**（= Paymaster 押金差额 0.026013339802835243 → 0.025018564704643925），actualGasUsed 904,341。`Activated(owner = EOA, policyHash 0x1e92…60db, permit2Expiration 1795132800)`。
- 同块回读（区块 11962781，`retry-post-readback-block-11962781.json`）：代码 `0xef0100 ‖ 0x5A7F…6f6d`，实现 codehash 一致；EOA nonce 1、EntryPoint nonce 1；ERC-20 授权 5,000,000、Permit2 额度 5,000,000、到期 1795132800（`2026-11-20T00:00Z`）、Permit2 nonce 0；Policy 已激活、未暂停、未撤销，owner = EOA，`spentLifetime` 0。
- 对账：服务端 §8 校验后计划为 `CONFIRMED`（`reconcile-status.json`）。确认与最终性分开记录：首次对账时已 ≥ 2 个确认；14:07Z 时 latest 11962904（124 个确认），finalized 11962836 ≥ 11962781，交易区块哈希仍在规范链上（`finality-check-1.json`）。
- 数据库（`retry-post-db.json`）：例外表一行 `(11155111, 0xfe06…a640)` → 计划 `278c72e0…`、指纹 `0x85f5…9300`、PVG 342739；`level3_eoa7702_budget` 2026-10-21 预约 1152478803143124 wei；共享 GLOBAL 当日 `reserved_wei` 1152478803143124；nonce 预约 `(11155111, EOA, 0)` → 本计划。预算按设计不释放，也不按实际扣费回填：预约的最大成本与实际 actualGasCost 之差（0.000157703704951806 ETH）仍计为已占用。
- 观察：执行前 Paymaster 押金比上一轮读数少约 0.00423 ETH，来自共用该 Paymaster 的其他路径，与本路径无关。

**T1 对账中发现并修复的两处缺陷（不涉及上链）：**

- `eth_getLogs` 范围：对账一次查询 20,000 个区块，超过 Infura 的 10,000 上限，`/api/status` 返回 `REQUEST_FAILED`。新增 `eoa7702LogSearchRanges`（按 ≤ 10,000 分段、自新到旧、无缝衔接），`findUserOperationEvent` 汇总各段后仍要求恰好一条事件。
- 授权元组比较：RPC 以最小数量格式返回 `r`／`s`（本次 `r` 有前导零，63 位十六进制），数据库保存 32 字节补零形式；按字符串比较时持久化元组未被识别，签名者又是 EOA，误判为 `FOREIGN_OWNER_AUTHORIZATION`，计划停在 `PENDING_VERIFICATION`（未出现错误终态，未重发任何操作）。改为按数值比较 `r`／`s`。
- 待核验码残留：`cas` 合并旧记录时保留了上一轮的 `verificationErrorCode`。改为离开 `PENDING_VERIFICATION` 时丢弃该码。本计划已是终态，其记录仍保留 `FOREIGN_OWNER_AUTHORIZATION` 字样（历史残留，未手工改库）。
- 测试：`tests/eoa7702Reconciler.test.ts`（分段 3 项、确认后清除待核验码 1 项）、`tests/eoa7702Reconcile.test.ts`（`r`／`s` 无前导零仍匹配 1 项）。临时变异（恢复字符串比较、恢复原合并）分别复现 `FOREIGN_OWNER_AUTHORIZATION` 与残留码后已恢复。全量回归 66 个文件／907 项通过，`tsc` 通过。
- 新增只读脚本 `scripts/level3Eoa7702StateRead.ts --owner <地址>`：输出该 owner 的计划（不含 planToken／会话）、例外记录、本路径预算、共享 GLOBAL 计数与 nonce 预约。须在 harness 停止后运行（PGlite 单进程）。

**T1 结论（2026-10-21）：通过。** 测试 EOA 原地址完成首次升级与三调用激活，项目代付，仅一次钱包确认；服务端对账 `CONFIRMED`，交易已 finalized。计划记录上残留的 `verificationErrorCode = FOREIGN_OWNER_AUTHORIZATION` 视为历史诊断（对账修复前写入），不以当前失败展示；测试页在非 `PENDING_VERIFICATION` 状态下会标注“历史诊断，当前状态以计划状态为准”。

**T5 准备（2026-10-21，只读预览；不含部署、不含撤销 v1、不含 `--sponsor`）：**

1. **版本 2 固定部署预览**（`config/level3.eoa7702.sepolia.spender-fe0694cc-v2.json`，预览日志 `work/level3-eoa7702-t5/deploy-preview-v2.json`）：
   - 配置：`policyTemplate.version` 已从 1 调至 2（代币仍为已准入 snUSD `0x801a…9016`；代际与绑定未改）。configHash `0x6d31ff50…1abd`。
   - 预览区块 11962962（`2026-10-21T14:18:48Z`）；Policy 到期 **2026-11-21T00:00:00Z**（`1795219200`）；`deployBy` **2026-10-22T14:18:48Z**。
   - policyHash `0x43fa8e07…0b73`；盐 `0x4b4a3dde…1a34`；预测 Spender **`0xD2FB33fEFF42f2802D9f9841F30199a9443Ade29`**（链上尚未部署）。
   - 费用硬上限：gasLimit 16,777,216（估算 13,459,736，余量 24.64%）、maxFee 2 gwei、priority 1 gwei、**maxCost 0.033554432 ETH**（= 批准天花板）；当前 baseFee 极低，部署者余额约 0.111 ETH，`refusalsNow: []`。owner 已为 `AMBIRE_DELEGATED`，EOA／EntryPoint nonce 均为 1。

2. **四调用计划核对**（当前 ERC-20→Permit2 授权 = 5,000,000 = 终身额度，`work/level3-eoa7702-t5/four-call-plan-check.json`）：按现有 `level3ActivationSequence`，非零授权 → **四调用**，顺序为：
   1. `snUSD.approve(Permit2, 0)`（清零）
   2. `snUSD.approve(Permit2, 5000000)`（重新授权 Permit2）
   3. `Permit2.approve(snUSD, v2 Spender, 5000000, 1795219200)`（授权**新** Spender）
   4. `v2 Spender.activateByOwner(0x43fa…0b73)`  
   v1 的 Permit2 额度（5,000,000 → `0x8a73…B662`）不会被本批清掉；预测的 v2 Spender 当前 Permit2 额度为 0。T5 实际签发时以当时链上 ERC-20 授权为准，若被改回 0 则变为三调用。

3. **旧 Policy（v1）处理方案：**
   - **事实：** v1 Spender `0x8a73…B662` 已激活、未暂停、未撤销；部署或激活 v2 **不会**自动撤销 v1。
   - **额度语义：** v1、v2 各有独立的 5 snUSD 终身上限，没有跨版本共享计数器。当前 ERC-20→Permit2 的 5 snUSD 授权构成共同限制，但以后重新授权不会重置两份 Policy 的累计花费，也不能保证跨版本总支出始终不超过 5。
   - **T5 执行期：保留 v1。** 不在部署／激活 v2 时撤销或暂停 v1，以便测“已委托后的第二次激活”；测试记录须分列两个 Spender 的激活与额度，避免把 v1 余额算进 v2。
   - **T5 finalized 之后的清理（须单独确认，不在本次准备内）：** 三项分别执行、分别记录，不视为同一种效果：
     - **暂停**（链上 `paused`，guardian 可恢复）：拉取被拒，但 Policy 仍激活、两层授权仍在；
     - **永久撤销**（链上 `revoked`，不可恢复）：该 Spender 永久不可用；
     - **注册表 `RETIRED`**（仅数据库）：服务端不再签发该版本计划，**无任何链上效果**。  
     清理费用与交易另行审批。

4. **T5 赞助约束：** 常规 PVG 上限 **200,000**；该 owner 的首次升级例外已占用，**不得**再传 `--first-upgrade-pvg-exception`。报价超限则记录拒绝码并停止，不自动放宽。单笔 0.002／每日 0.006 ETH 与共享全局预算规则不变。

5. **记录要求（与 T1 分开）：** T5 须单独记录钱包确认次数、实际赞助费／部署费、四调用结果、同块回读与 finalized；不得用 T1 数据替代。

**v2 Spender 部署与登记（2026-10-21，经确认执行；未启动 T5 赞助，未暂停／撤销 v1）：**

- 登记前核验（新增，`src/level3/eoa7702/eoa7702Provision.ts`）：部署后、登记前回读完整 `policy()`（13 字段逐项与固定 Policy 比对）、`POLICY_HASH`、链上 `DOMAIN_SEPARATOR()`（须等于按 Spender 地址计算的 EIP-712 域）、未激活／未撤销；代码以“模板哈希”比对——Spender 的 runtime 内嵌逐部署不同的 immutable（`POLICY_HASH`、域分隔符），把两者置零后的哈希须等于同一 owner 已登记 v1 Spender 的模板哈希（v1 参照条目在部署前先复核来源与链上状态，失败即不部署：`REFERENCE_ENTRY_UNVERIFIED`）。任何一项不一致：已部署也不登记（`PROVISION_UNVERIFIED:…`）。测试 7 项（含 v2 对 v1 参照、模板不同、参照失效、policy／域／immutable 缺失）；变异（关闭模板比对、关闭 policy 比对）均被测试捕获后已恢复。全量回归 66 个文件／913 项、`tsc` 通过。
- v1 参照（只读，`work/level3-eoa7702-t5/v1-template-reference.json`）：v1 代码 7,643 字节、codehash `0x3b8158aa…b37a`（与部署时记录一致），`POLICY_HASH` 在代码中出现 4 次、域分隔符 1 次且等于计算值；模板哈希 `0x7d7ce81f…6dfd`。
- 数据库备份 `D:\SyncNode_backups\pglite-dev_pre_eoa7702_spender_v2_20261021T223346`。
- 只检查模式（`provision-v2-check.log`）：固定参数一致、未过 `deployBy`、重新估算 13,459,736（上限 16,777,216，余量 24.6%）、费用与余额通过、v1 参照复核通过。
- 广播（`provision-v2-broadcast.log`）：交易 **`0xdc7aa586d3ec35907b4016f480e74081c7c2dedc99696dbb6dac78594c5a943d`**，区块 11963049，部署者 nonce 177，`status = success`；gasUsed 13,247,128、有效 gas 价 1.000000017 gwei，**实际费用 0.013247128225201176 ETH**（硬上限 0.033554432）。
- 首次登记失败：回执成功后同一进程的回读抛出非错误码异常，被记为 `PROVISION_FAILED`（**原因未确定**：原始异常未被记录；RPC 同步延迟只是未证实的推测，不作为结论）。**未登记、未重发。** 处理：先查链——Spender 已部署，逐项只读复现回读全部一致（`post-deploy-diagnosis.json`）；脚本补记脱敏的异常类别与摘要；只检查模式确认 `wouldDeploy: false` 后重跑登记（Spender 已存在，不发送交易），回读通过后写入注册表（`provision-v2-register.log`）。部署者 nonce 此后 latest = pending = 178，确认只发出一笔交易。
- 登记前回读（全部一致）：Spender `0xD2FB33fEFF42f2802D9f9841F30199a9443Ade29`，codehash `0x451b598d…99b6`（7,643 字节），模板哈希 `0x7d7ce81f…6dfd` = v1；`policy()` 与固定文件一致（owner = EOA、snUSD、Permit2、treasury／operator／guardian、1／2／5 snUSD、到期 1795219200、STANDING、version 2）；`POLICY_HASH = 0x43fa…0b73`；域分隔符 `0xd4f5…2012` = 计算值；未激活、未暂停、未撤销、`spentLifetime` 0。
- 注册表（`post-register-db.json`）：`(11155111, 0xFe06…a640)` v1 → `0x8a73…B662` `ACTIVE`；v2 → `0xD2FB…de29`、盐 `0x4b4a…1a34`、policyHash `0x43fa…0b73`，`ACTIVE`。签发按最高 `ACTIVE` 版本取条目，此后新计划指向 v2。
- 链上现状（`post-register-chain.json`）：v1 已激活、未暂停、未撤销、`spentLifetime` 0；v2 未激活。
- 最终性（`deploy-v2-finality.json`）：14:51Z 时 finalized 11963058 ≥ 部署区块 11963049，区块哈希 `0xb0b7…d6de` 仍在规范链上。

**模板核验更正与完整 codehash 固定（2026-10-21，T5 启动前）：**

- 上文“模板哈希 `0x7d7c…6dfd`”是按数值在代码中搜索并全局替换得到的，**作废**。改为 `src/level3/eoa7702/policySpenderLayout.ts`：按编译产物 `deployedBytecode.immutableReferences` 固定的字节位置——`POLICY_HASH` 662／1526／2813／3491、`_CACHED_CHAIN_ID` 976、`_CACHED_DOMAIN_SEPARATOR` 1188（各 32 字节），runtime 长度 7,643——先逐位置核对原值（policyHash、chainId 11155111、按 Spender 地址计算的域分隔符），再只把这些位置置零，结果须等于固定模板 **`0x23b2d6c8…2b2055a1f`**（编译产物、v1、v2 三者一致）。不再引用 v1 作参照。`tests/policySpenderLayout.test.ts` 以 v2 链上 runtime 为夹具，并在 `out/` 存在时与 forge 产物比对位置、长度与模板。
- 模板通过后仍固定 **完整 runtime codehash**：注册表新增 `spender_code_hash`（新登记必填，已有值不覆盖）；签发拒绝未固定的条目（`SPENDER_CODE_HASH_UNPINNED`）、链上 codehash 与固定值不同则拒绝（`SPENDER_CODE_HASH_MISMATCH`），计划使用固定值；网关在 stub 与 final 的预约前都比对 Spender 链上 codehash 与计划值（`SPENDER_CODE_MISMATCH`）。
- v2 固定：数据库备份 `D:\SyncNode_backups\pglite-dev_pre_eoa7702_v2_codehash_pin_20261021T151834Z`；只检查（`pin-v2-check.log`）回读无错误、模板 `0x23b2…5a1f`；写入（`pin-v2-write.log`）`PINNED`，v2 = `0x451b598d…6799b6`。v1 登记早于固定、保持未固定，因此不能再为 v1 签发计划。
- 验证：全量 67 个文件／943 项、`tsc` 通过；变异（去掉网关比对、去掉未固定拒绝、去掉注册表比对、去掉逐位置原值核对）均被测试捕获后恢复。改回“搜索替换”仅被链 ID 用例捕获；本 runtime 在 immutable 之外不存在 32 字节全零段，故“植入副本”用例无法区分两种方法。

**T5 第 1 次尝试（2026-10-21 15:23–15:32Z，`--sponsor`，无 PVG 例外）：停止，未上链。**

- 启动前（区块 11963275，`pre-sponsor-readback-v1.json`／`-v2.json`、`pre-sponsor-db.json`）：EOA 已委托 Ambire、实现 codehash 一致，EOA nonce 1、EntryPoint nonce 1；ERC-20→Permit2 5,000,000；Permit2→v2 0、v2 未激活；v1 已激活、未暂停／撤销、`spentLifetime` 0、Permit2→v1 5,000,000（到期 1795132800）。限额：PVG 200,000、单笔 0.002、每日 0.006（当日已占 0.00115）、共享 GLOBAL 0.02 ETH。
- 过程（`harness-t5.log`）：签发计划 `5668b12c-538a-4473-980e-3f17d4da9fa2`（4 调用，Spender `0xD2FB…de29`，页面与钱包所示一致）。Ambire 一度显示由本 harness 赞助；5 次 `pm_getPaymasterStubData` 均正常应答，报价 PVG **171,917**（未超 200,000）、VGL 200,013、CGL 340,220、maxFee 1.155000003 gwei、priority 1.154999981 gwei，无 `eip7702Auth`。15:29:07 一次 `/paymaster` 请求在记录请求方法之前失败，harness 只记为通用 `REQUEST_FAILED`（**原因未确定**：读取／解析请求体阶段失败，原始异常未被记录；未进入网关，未预约、未签名）。随后钱包转为自付并提示余额不足（约 0.00055 ETH）；测试停止，未重试、未改参数。钱包是否点过 Reject、实际确认次数：**用户确认已点 Reject，签名确认 0 次**（2026-10-21 15:55Z 用户提供）。
- 停止后（区块 11963321，`stop-readback-*.json`、`stop-db.json`）：链上与启动前一致（EOA nonce latest = pending = 1、余额 0；EntryPoint nonce 1；Permit2→v2 0、v2 未激活；v1 不变）。计划仍为 `ISSUED`，无 userOpHash；预算、共享 GLOBAL、nonce 预约、例外表均无变化。赞助服务已关闭。“未上链”的依据是停机后的链上与数据库回读（上述各项），不是 EOA 余额为 0。

**`/paymaster` 诊断补强（2026-10-21，T5 重试前；不改 PVG、费用与预算上限）：**

- `src/level3/eoa7702/paymasterEndpoint.ts`（harness 改用）：每个请求进入即生成 `requestId`；失败按阶段记录 `READ_BODY`（读取请求体）／`PARSE_JSON`／`VALIDATE_PARAMS`（含请求摘要、dry-run 拒绝与只读最终诊断）／`GATE`（网关内部异常），对应错误码 `REQUEST_BODY_UNREADABLE`／`REQUEST_JSON_INVALID`／`REQUEST_INVALID`／`GATE_INTERNAL_ERROR`，响应带 `requestId`。方法名只在 JSON 解析成功后记录，解析失败记为 `unknown`。日志只含异常类别、Node 错误码与一行脱敏摘要（首个引号起整体删除——JSON.parse 会回显输入；URL、20 字节以上十六进制、长 base64／base64url、长数字均替换），不输出原始请求体、签名、planToken、RPC URL 或密钥。网关应答另记 `level3-eoa7702-paymaster-response`（requestId、方法、状态、结果或拒绝码）。请求体按字节读取后统一 UTF-8 解码（原实现逐块 `String(chunk)` 在多字节字符跨块时会解码出错；与本次故障无已知关联）。
- 测试：`tests/paymasterEndpoint.test.ts` 21 项（读取失败、无效 JSON、参数无效、预处理异常、网关异常、各类脱敏、超长请求体、流错误）；`tests/eoa7702Gate.test.ts` 新增 3 项用真实网关与数据库：读取失败与截断 JSON 后计划仍为 `ISSUED`、预算／共享 GLOBAL／nonce 预约均为空、签名者未被调用；完整请求则恰好预约并签名一次。变异（解析失败后仍进入网关、去掉引号截断、去掉 URL 替换）均被捕获后恢复。全量 68 个文件／967 项、`tsc` 通过。

**T5 重试前置条件：** Infura 密钥轮换——审阅方的建议是先轮换再重试。实际执行时沿用了当前密钥，依据是本操作会话中的一次选择题回答（2026-10-21 约 15:55Z，原文“我明确接受风险：本次先用当前 key 重启 T5，轮换稍后做”）；`.env` 最后修改于 2026-10-20，仍为泄露前配置。T5 第 1 次尝试“已点 Reject，未做任何签名确认（确认 0 次）”同样来自本会话的选择题回答（约 15:55Z）。审阅方现有记录不足以独立核验这两次回答；保留原文与时间，不据此推断存在其他操作者。确认旧钱包请求已 Reject／关闭；重读链上与数据库状态与停机时一致；计划 `5668b12c…` 已于 15:42:12Z 过期，重试时按正常规则（finalized 证明后置为 `EXPIRED`）重新签发。范围不变：该测试 EOA、v2 Spender、四调用、PVG ≤ 200,000，其他预算不变。T5 通过且 finalized 后再审批 v1 清理（暂停／永久撤销／注册表 `RETIRED` 分别记录）。主网继续 **NOT APPROVED**。

**T5 重试（2026-10-21 15:58–16:07Z，`--sponsor`，无 PVG 例外）：成功，已 finalized。**

- 启动前（区块 11963445，`retry-pre-readback-v1.json`／`-v2.json`、`retry-pre-db.json`）：与第 1 次停机时一致；数据库备份 `D:\SyncNode_backups\pglite-dev_pre_eoa7702_t5_retry_20261021T155758Z`。日志 `harness-t5-retry.log`（脱敏）。
- 15:59:56 申请计划被拒 `PLAN_RECOVERY_PENDING`：旧计划 `5668b12c…` 的 `expiresAt` 15:42:12Z，当时 finalized 时间戳恰为 15:42:12（规则要求严格大于）。未改规则；16:01Z 回读 finalized 11963404（15:48:36Z）后重新申请。
- 16:03:10 签发计划 **`295c6962-6372-4367-be95-080b5ea128ab`**（4 调用，Spender `0xD2FB…de29`，policyHash `0x43fa…0b73`）；旧计划按 finalized 证明置为 `EXPIRED`。
- `/paymaster`：stub 1 次（requestId `00c0af8d…`，应答 result）。final 2 次，参数相同——PVG **156,668**（≤ 200,000）、VGL 71,473、CGL 340,220、PM VGL 60,000、PM postOp 0、maxFee 1.100000003 gwei、priority 1.099999983 gwei、无 `eip7702Auth`；最大费用 0.000691197101885083 ETH（单笔上限 0.002），`wouldRefuse` 为空。第 1 个 final（`1d242665…`）约 8.1 秒后应答，期间 Ambire 显示 “Paymaster is not responding. Retrying…” 并重发（`98226f0d…`）；网关按相同操作指纹返回已存的赞助结果，**未再次预约**。全程只有 1 次 `level3-eoa7702-sponsored`，无任何 `request-failed` 阶段事件。网关应答耗时的原因未分析。
- 钱包确认次数：**无法确定**。助手无法操作浏览器钱包；审阅方表示未点击钱包；现有证据只有截图（显示 Signed、Confirmed）与链上单笔交易。这一项不影响链上执行证据。
- 上链（`retry-chain-event.json`）：UserOp **`0xe39e6511785bf1dcfa3e1009aa28c620eefb2e7f82ae17ced2df99b30af62439`**，交易 **`0xda65927c3033ba3722af52459d0d6bc46a7aa04d71bdfea8f5235ea6ed7ce9ae`**，区块 11963481（16:04:00Z），bundler `0x4337007a…44cc`，`status = success`。`UserOperationEvent`：sender = 测试 EOA、paymaster `0x1207…68dC`、nonce 1、`success = true`、actualGasUsed 530,065、**actualGasCost 0.00058307149893987 ETH（由 paymaster 支付）**。Ambire 显示 “No balance changes detected”。
- 四调用结果（同一交易日志）：snUSD `Approval(owner → Permit2, 0)`；snUSD `Approval(owner → Permit2, 5,000,000)`；Permit2 `Approval(owner, snUSD, v2, 5,000,000, 1795219200)`；v2 Spender 发出激活事件；另有 EntryPoint 的 `BeforeExecution` 与 `UserOperationEvent`，以及一条来自 `0xffff…fffe` 的 `Transfer` 日志（非本流程合约，未解析）。
- 回读（区块 11963490／11963492，`post-success-readback-v2.json`／`-v1.json`）：仍委托 Ambire、实现 codehash 一致；EOA nonce 1（未变，无新 authorization）、**EntryPoint nonce 2**。v2：ERC-20→Permit2 5,000,000、Permit2→v2 5,000,000（到期 1795219200）、**已激活**、未暂停／撤销、policyHash `0x43fa…0b73`、`spentLifetime` 0。v1（未变）：已激活、未暂停／撤销、Permit2→v1 5,000,000（到期 1795132800）、`spentLifetime` 0、额度 1／2／5 snUSD 未使用。两个 Spender 当前都已激活且都有 Permit2 授权；v1 清理另行审批。
- 数据库（对账后、服务关闭后，`retry-reconcile-status.json`、`post-success-db.json`）：计划 `295c6962…` **`CONFIRMED`**（userOpHash、txHash 与链上一致，无校验错误码）；`5668b12c…` `EXPIRED`；nonce 预约新增 nonce 1 → `295c6962…`；EOA 路径当日预约 1,152,478,803,143,124 → **1,843,675,905,028,207 wei**（+691,197,101,885,083 = 本次最大费用，仅 1 次；当日上限 6e15）；共享 GLOBAL 当日 reserved 同步增加、spent 未变（按设计不回填实际费用、不释放）；PVG 例外表仍只有 T1 一条；注册表 v2 固定 codehash `0x451b…99b6`、`ACTIVE`。
- 最终性（`post-success-finality.log`）：finalized 11963500（16:07:48Z，哈希 `0x8cc6…3142`）≥ 交易区块 11963481；该区块哈希 `0xa1a9…c047` 仍在规范链上，回执 `success`，finalized 处 EntryPoint nonce 2。
- 赞助服务已于对账后关闭。Infura 密钥轮换仍待完成。主网继续 **NOT APPROVED**。
- **结论范围：** 仅限 **Sepolia、Ambire、测试 EOA `0xFe06…a640`、snUSD** 的 T1／T5 通过；不扩大到 USDC、原目标钱包或生产上线。

**Infura 密钥轮换（待执行，不需重跑 T5）：** `.env` 中有两把 Infura 密钥（指纹为 SHA-256 前 12 位，`infura-key-fingerprints-before-rotation.txt`）：`72436d5d8edd` 用于 `SEPOLIA_RPC_URL`、`GOVERNANCE_RPC_URL`；`a7cf4e1f3cd1` 用于 `SEPOLIA_INFURA_RPC_URL`、`RPC_FALLBACK_URLS`、`RPC_LOGS_URLS`。现有记录无法确定泄露的是哪一把，两把都轮换。顺序：（1）在 Infura 控制台新建密钥；（2）本人直接编辑 `.env`，新密钥不经过聊天；（3）只读核验新连接（链 ID 等），并确认两个旧指纹都已从 `.env` 中消失；（4）之后才在控制台停用／删除两把旧密钥，并单独记录。旧指纹从 `.env` 消失**不等于**控制台已撤销旧密钥。

**v1 清理执行预览（只读，2026-10-21 22:5xZ，区块 11965524，`v1-cleanup-preview-chain.json`；未执行）：**

- 现状：v1 `0x8a73F9097727B3501DBA26D632CaF178c5dAB662` 已激活、未暂停、未撤销，owner = 测试 EOA，guardian `0xD480…dce7`，operator `0x979e…5af6`。Permit2→v1 5,000,000（到期 1795132800，nonce 0）；Permit2→v2 5,000,000（到期 1795219200）；ERC-20 snUSD→Permit2 5,000,000，**v1 与 v2 共用，不得清零**。EOA 余额 0。
- 不先暂停：`revoke()` 不可逆，且不依赖暂停状态。
- 第 1 项，**永久撤销 v1 Policy**：`v1.revoke()`（`0xb6549f75`）。只有 Policy owner（测试 EOA）可调用；以 guardian 或 operator 身份模拟均 revert，以 EOA 身份模拟成功，估算 gas 55,158。预期回读：`revoked = true`；`activated` 仍为 true；之后 `pause`／`unpause` revert；v1 无法再拉取。合约注释写明撤销不清理 ERC-20／Permit2 授权。
- 第 2 项，**清零 Permit2→v1 授权（单独决定、单独记录）**：Permit2 `0x000000000022D473030F116dDEE9F6B43aC78BA3` 的 `lockdown([(snUSD, v1)])`（`0xcc53287f…`），调用者为 EOA；模拟成功，估算 gas 31,474。预期回读：Permit2→v1 的 amount 为 0（expiration 与 nonce 不变）；Permit2→v2 与 ERC-20→Permit2 不变。撤销 Policy **不等于**删除 token 授权；不执行此项时，Permit2→v1 的 5,000,000 授权保留，但 v1 已撤销、无法使用。
- 发送方式：两项都必须由 EOA 本人在 Ambire 中发起。现有赞助网关只为激活计划签名，不覆盖撤销调用；EOA 余额为 0，无法自付。可选做法：（a）向 EOA 转入少量 Sepolia ETH，再由钱包自付（转账本身也须单独审批）；（b）为清理调用新增赞助计划类型（需改代码和准入规则，本次不建议）。
- 费用（此时为预览预算，不是硬上限）：两项合计估算约 86,632 gas，加上钱包批量／7702 执行开销按 250,000 gas 计；以 3 gwei 计算为 0.00075 ETH，预览预算取 0.001 ETH。
- 第 3 项，**注册表 `RETIRED`**（仅数据库，无链上效果）：在撤销交易 finalized、且回读 `revoked = true` 之后，将 `(11155111, 0xFe06…a640, policy_version 1)` 置为 `RETIRED`。
- 记录要求：撤销、Permit2 清零与 `RETIRED` 分别记录交易／区块／回读；暂停不执行，记为“未执行”。

**v1 清理方案确定（2026-10-21，审阅方确认；本轮只做脚本、测试与预览，未转账、未广播、未写库）：**

- 范围：同一批次执行 `v1.revoke()` 与 Permit2 `lockdown([(snUSD, v1)])`；保留 ERC-20 snUSD→Permit2 共用授权与 Permit2→v2 授权。不暂停。
- 付费：向测试 EOA 少量充值，由 EOA 自付清理费用；不为一次清理扩大赞助网关权限。
- **充值 gas 上限不能取 21,000**：测试 EOA 已委托到 Ambire（EIP-7702），向它转 ETH 会执行委托代码。实测（`funding-gas-probe.json`，实际发送者、完整接收地址、`value = 0.001 ETH`、空 calldata、当前委托状态）估算 **24,400** gas；以 gas 21,000 模拟失败。（此前预览中的 21,000 与 0.000063／0.001063 ETH 作废。）
- **固定充值**（`src/level3/eoa7702/eoa7702Cleanup.ts` 中的 `EOA7702_CLEANUP_FUNDING`，不从节点取值）：发送账户 = `DEPLOYER_PRIVATE_KEY` 对应地址 **`0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7`**（部署者，同时是 v1／v2 的 guardian）；接收方 = 测试 EOA；金额 **0.001 ETH**（1,000,000,000,000,000 wei）；calldata `0x`；**gas 上限 40,000**；`maxFeePerGas` 3 gwei；`maxPriorityFeePerGas` 1 gwei；nonce 须在广播时显式给出，且等于发送前 latest 与 pending。估算须 ≤ 32,000（即保留 ≥ 25% 余量），否则停止、不自动加大上限。
  - **充值交易费用硬上限** = 40,000 × 3 gwei = **0.00012 ETH**（由已签名交易的 gas 上限与 maxFee 约束）。
  - **发送账户最大总支出** = 0.001 + 0.00012 = **0.00112 ETH**；发送账户余额须 ≥ 此值。
  - 基础费 + 小费超过 3 gwei 时停止，不自动加价发送；参数任何变化须重新预览。
- **余额限制与交易费用硬上限分开记录**：
  - 充值交易的费用硬上限只有上面一项（0.00012 ETH）。
  - 清理交易由钱包自定付费方式与 gas 参数，项目不能约束其签名费用。**0.001 ETH 是本次充值预算、不追加充值的支出控制**，不是无条件的链上交易费用硬上限：充值前 EOA 余额与 EntryPoint 存款须为 0，钱包发送前余额须**恰好**为 0.001 ETH 且存款仍为 0（`checkEoa7702CleanupPreSend`）。这只限定发送那一刻可用的资金，不约束钱包签出的费用参数，也不覆盖之后的其他入账。
  - 钱包最终选择的付费方式（自付／赞助）和显示费用仍须在确认前核对；钱包转为赞助或费用超出余额时停止，不追加充值、不改参数。剩余 ETH 留在 EOA，可能部分以 EntryPoint 存款形式存在；是否回收另行决定。
- 充值前检查（`checkEoa7702CleanupFunding`）：链 ID；owner 与发送账户一致；EOA 余额 0、EntryPoint 存款 0；EOA 委托到配置的 Ambire 实现；v1 的 Policy owner 为 EOA 且未撤销；v2 已激活、未暂停、未撤销；两项清理调用以 EOA 身份模拟成功；**以固定 gas 40,000 模拟向已委托 EOA 的转账成功**，且估算 ≤ 32,000；发送账户无挂起交易（latest = pending），余额 ≥ 0.00112 ETH；基础费 + 小费 ≤ maxFee。
- **充值脚本**（`scripts/level3Eoa7702CleanupFunding.ts`，流程在 `src/level3/eoa7702/eoa7702CleanupFunding.ts`，读取在 `eoa7702CleanupReads.ts`；替代已删除的 `level3Eoa7702CleanupPreview.ts`）：
  - 默认只检查，不签名、不发送。`--broadcast --nonce <n>` 才发送；广播缺 nonce 或 nonce 不等于 latest／pending 即拒绝。
  - 签名后先计算交易哈希，并以“不可覆盖”方式写入记录文件（默认 `work/level3-eoa7702-t5/cleanup-funding-attempt.json`），**写入成功后才发送**；写入失败即不发送。
  - 只发送一次。发送抛错、节点返回哈希不一致、180 秒内无回执均记为 `UNKNOWN`（附哈希），不重试。
  - 记录文件已存在时，脚本只按记录的哈希查链并返回 `EXISTING_ATTEMPT`，不重新签名或发送；结果不明时先查链。
- **新的固定费用预览**（只检查，2026-10-21T23:31Z，区块 11965695，`v1-cleanup-funding-preview.json`，未生成发送记录）：`ready = true`，无错误项。
  - 交易：`from 0xD480…dce7` → `to 0xFe06…a640`，value 1,000,000,000,000,000 wei，data `0x`，gas 40,000，maxFee 3 gwei，priority 1 gwei，若此刻发送 nonce 为 178。
  - 已委托 EOA 收款模拟（gas 40,000）成功，估算 24,400（上限 32,000）；当前 baseFee 14 wei。
  - 费用硬上限 0.00012 ETH；最大总支出 0.00112 ETH；发送账户余额 0.098228 ETH，nonce latest = pending = 178。
  - EOA 余额 0、EntryPoint 存款 0、委托到配置实现；`revoke()` 模拟成功，估算 55,158 gas；`lockdown` 模拟成功，估算 31,474 gas。
  - 预期回读：v1 `revoked = true`（`activated` 仍为 true）、Permit2→v1 amount 0（到期 1795132800 与 nonce 0 不变）；v2 不变（Permit2→v2 5,000,000，到期 1795219200）；ERC-20→Permit2 仍为 5,000,000。
- **`RETIRED` 脚本**（`scripts/level3Eoa7702Retire.ts`，核验逻辑在 `src/level3/eoa7702/eoa7702Retire.ts`，默认只检查）：
  - 输入精确匹配：链 ID 必须为 Sepolia（与配置及 RPC 一致）、owner、v1 完整地址（校验和）、版本号（字符串与数字等价，`0`／`01`／小数均拒绝）、后继 v2 完整地址。
  - 在**同一个 finalized 区块**上读取：v1 `revoked = true`、`POLICY_HASH` 与注册表一致、Permit2→v1 amount = 0；v2 已激活、未暂停、未撤销、`POLICY_HASH` 一致、链上 codehash 等于注册表固定值，Permit2→v2 amount = `lifetimeBudget − spentLifetime` 且到期等于 Policy 到期，ERC-20→Permit2 ≥ Permit2→v2 amount；注册表 v2 为 `ACTIVE` 且已固定 codehash。
  - `--write`：PGlite 在打开前整目录复制到 `SYNCNODE_BACKUP_DIR`（`src/ops/directoryBackup.ts`）。文件数与总字节数一致只能说明规模，因此逐文件计算 SHA-256：复制前后各对源目录取一次清单，不一致（复制期间有写入）即拒绝；副本清单须与源逐项一致（缺失、多出、内容不同均拒绝）。清单与摘要写入 `<备份目录>.manifest.json`。备份须在数据库无写入时进行：先停止 harness／网关等所有打开该目录的进程。`DATABASE_URL` 须提供 `--backup-ref`。注册表新方法 `retireExact` 在一个事务内锁定 v1 与 v2 两行，再次核对 v1 spender 及 v2 的 `ACTIVE`／spender／codehash，按“链＋owner＋版本＋spender＋`ACTIVE`”只更新 v1 一行（影响行数须为 1），写后回读。已是 `RETIRED` 时不再备份、不写入，返回 `UNCHANGED`。
  - 实测（只检查，`retire-v1-check-before-revoke.log`）：返回 `RETIRE_UNVERIFIED:RETIRE_TARGET_NOT_REVOKED,RETIRE_TARGET_PERMIT2_NOT_ZERO`；v2 与注册表各项均通过，未写库。
- 测试：`tests/eoa7702Retire.test.ts` 37 项（真实 PGlite 注册表；参数解析；只检查不写；6 次链上读取全部在同一 finalized 区块；先备份后只退役 v1、v2 与固定值不变；重复执行幂等且不再备份；17 种拒绝情形均不备份、不写库；`retireExact` 冲突不写）。`tests/eoa7702Cleanup.test.ts` 18 项（调用编码只针对 (snUSD, v1)、不触及 ERC-20 与 v2；充值参数固定；各检查项）。变异：去掉撤销检查、去掉 Permit2 为 0 检查、读取改用另一区块、跳过备份、去掉 v2 余额核对、去掉 v2 固定值比对、去掉余额为 0 检查、lockdown 额外清除其他 spender——均被捕获后恢复。`retireExact` 的 spender 比对与 `UPDATE … AND spender` 是两层防护，单独去掉任一层仍被另一层拦住，两层同时去掉时被测试捕获。按审阅意见修正后：`tests/eoa7702Cleanup.test.ts` 23 项（新增固定 gas／费用上限常量、收款模拟失败、估算超限、发送账户不一致、余额按最大总支出核对）；`tests/eoa7702CleanupFunding.test.ts` 14 项（只检查不签名不发送；签名→写记录→发送的顺序；广播缺 nonce、nonce 与 latest／pending 不一致、挂起交易等拒绝；三种 `UNKNOWN` 各只发送一次；记录已存在只查链；写记录失败不发送）；`tests/directoryBackup.test.ts` 6 项（数量与大小相同但内容不同可识别；缺失／多出；复制期间源被写入；副本被改动；目标已存在）。变异：跳过已有记录检查、去掉 nonce 不一致检查、发送失败后重试、广播不要求 nonce、先发送后写记录、去掉估算余量检查、gas 改回 21,000、备份只比大小、去掉源目录变化检查、跳过副本核对——均被捕获后恢复。全量 72 个文件／1,047 项通过，`tsc` 通过。
- **充值已执行（2026-10-23，用户单独批准；Infura 轮换按用户决定延期，沿用现有密钥）：**
  - 广播前只检查（区块 11977223，`funding-pre-broadcast-check.json`）：`ready = true`，参数与预览一致，nonce latest = pending = 178。
  - 广播（`funding-broadcast.log`，记录 `cleanup-funding-attempt.json` 先于发送写入）：交易 **`0xdf2dea01134ea82bd8cee0d04702513f4fdfcf9a5c4b59e6dc06d353589b3a0c`**，nonce 178，区块 11977229，`status = success`；gasUsed 24,062，有效 gas 价 1.000000018 gwei，**实际费用 0.000024062000433116 ETH**（硬上限 0.00012）；发送账户支出合计 0.001024062000433116 ETH。只发送一次。
  - 回读（`scripts/level3Eoa7702CleanupPreSend.ts`，只读，区块 11977236，`funding-post-readback.json`）：EOA 余额恰为 0.001 ETH、EntryPoint 存款 0、仍委托到配置实现；v1 未撤销、Permit2→v1 5,000,000；v2 有效、Permit2→v2 5,000,000；ERC-20→Permit2 5,000,000；发送账户 nonce 179。`checkEoa7702CleanupPreSend` 无错误。回读时充值区块尚未 finalized（finalized 11977158）。
- **清理已执行（2026-10-23T15:16–15:18Z，测试 EOA 在 Ambire 中自付）：**
  - 发送前检查（区块 11977463，`cleanup-presend-check.json`）：无错误；EOA 余额恰为 0.001 ETH、存款 0；充值交易已 finalized。
  - 页面：`scripts/level3-eoa7702-cleanup.html`，由 `scripts/level3Eoa7702CleanupPage.ts` 在 127.0.0.1:8771 只提供该页（无 paymaster、无 API；8770 未运行）。`wallet_sendCalls`（`atomicRequired: true`、不带 `paymasterService`），调用为 `v1.revoke()`（`0xb6549f75`）与 Permit2 `lockdown([(snUSD, v1)])`，编码与预览逐字一致。页面在发送前写入本地记录，防止重复发送。
  - 钱包：Ambire 显示 Revoke（`0x8a73…B662`）与 Lockdown（Permit2）两项、无代币余额变化、网络费约 0.0001 ETH；唯一提示为“无法估算美元费用”（Sepolia）。截图显示签名一次后 Signed／Confirmed。
  - 交易（`cleanup-tx.json`）：**`0x30232683afd6dd23e1c763ddee8b1370a6411addc68dce2346c95323db40e3a1`**，区块 11977512，`status = success`。类型 EIP-1559，from = to = 测试 EOA（委托代码执行批次），EOA nonce 1，**无 7702 授权列表**，未经 EntryPoint、无 paymaster。gasUsed 82,218，有效 gas 价 1.212749997 gwei，**实际费用 0.000099709879253346 ETH（由 EOA 自付）**。日志两条：v1 事件、Permit2 `Lockdown` 事件。
  - 回读（区块 11977524，`cleanup-post-readback.json`）：v1 **`revoked = true`**（`activated` 仍为 true、未暂停）；Permit2→v1 **amount 0**，到期 1795132800 与 nonce 0 不变；v2 已激活、未暂停／撤销，Permit2→v2 5,000,000（到期 1795219200、nonce 0）；ERC-20 snUSD→Permit2 5,000,000；EOA 余额 0.000900290120746654 ETH（= 0.001 − 实际费用），EntryPoint 存款 0，仍委托到配置实现。回读时清理区块尚未 finalized（finalized 11977440）。
  - 清理页服务已关闭。
- **清理交易 finalized**：2026-10-23T15:36Z，finalized 区块 11977535 ≥ 11977512。
- **`RETIRED` 只检查（未写库，`retire-v1-check-after-revoke.log`）**：在 finalized 区块 11977535（`0xdf747ea8…6015`）上 `status = CHECKED`、`wouldRetire = true`，无错误项。v1：注册表 `ACTIVE`、链上 `revoked = true`、Permit2→v1 amount 0。v2：codehash `0x451b598d…6799b6`（与固定值一致），已激活、未暂停／撤销，`spentLifetime` 0，Permit2→v2 5,000,000（到期 1795219200），ERC-20→Permit2 5,000,000。检查时 8770 未运行。
- **`RETIRED` 写库（2026-10-23T15:42–15:43Z，用户单独确认；`retire-v1-write.log`）：**
  - 写前：`DATABASE_URL` 未设置（走 PGlite `.pglite-dev`）；无 node 进程持有该目录，8770／8771 均未监听。
  - 备份：`D:\SyncNode_backups\pglite-dev_pre_eoa7702_retire_v1_20261023T154241Z`，1,048 个文件、58,007,592 字节，逐文件 SHA-256 清单摘要 `01b7bac1…a520e`（`<备份目录>.manifest.json`）；复制前后源目录一致、副本逐项一致。写后独立重算备份清单，摘要与 manifest 一致。
  - 写入：在 finalized 区块 11977567 上复核通过后，`retireExact` 只将 `(11155111, 0xFe06…a640, 版本 1, 0x8a73…B662)` 由 `ACTIVE` 改为 `RETIRED`，脚本回读 `status = RETIRED`。
  - 复核（`retire-v1-recheck-after-write.log`）：再次只检查返回 `wouldRetire = false`（v1 已为 `RETIRED`，不会重复写入）；注册表两行为：v1 `RETIRED`（未固定 codehash）、v2 `ACTIVE`，固定 codehash `0x451b598d…6799b6` 未变。链上 v2 仍激活、未暂停／撤销，Permit2→v2 5,000,000，ERC-20→Permit2 5,000,000。
- v1 清理三项分别记录：**暂停**——未执行；**永久撤销**——链上交易 `0x30232683…40e3a1`（区块 11977512，已 finalized），同批 Permit2→v1 清零；**注册表 `RETIRED`**——仅数据库，见上。测试 EOA 余留约 0.0009 ETH，是否回收另行决定。主网保持 `NOT APPROVED`。执行顺序：重新只检查预览（参数或 nonce 变化即重新预览）→ 充值（`--broadcast --nonce <n>`，记录哈希、回执与回读）→ 发送前检查 → 钱包发送清理批次（记录确认次数、交易、费用）→ 回读（v1、Permit2→v1、v2、ERC-20）→ finalized → `RETIRED` 只检查 → 写库（备份）→ 回读。

## 14. D6 结论（2026-10-20 关闭）

**选 A：本阶段只支持经过核验、`approve` 失败必然 revert 的代币。** 先用 snUSD；USDC 须单独核验后加入，不能凭名称或支持 permit 放行。

**B 不单独采用：** 把 ERC-20 授权检查改为 `== lifetimeBudget` 能挡住“旧授权为 2×”，但旧授权恰好等于预算时，清零与重设都返回 `false` 仍可通过相等检查，不能修复“任何 `approve(false)` 都必须回滚”。本阶段不为 B 改合约；将来若要支持这类代币，选 C（能检查每次返回值的执行机制）。

**A 的准入条件（代际配置 `tokens[]`，配置解析与计划发放两处强制）：**

1. 按 **chainId + token 地址 + runtime codehash** 登记；
2. 代理代币另须固定实现地址与实现 codehash，并附升级权限与升级风险审查结论；实现或代理代码变化即拒绝；
3. `approveSemantics` 必须为 `REVERTS_ON_FAILURE`，并给出准入证据（Foundry 测试路径）：覆盖零授权、非零授权、清零再授权、失败场景，证明成功时写入请求额度且返回 `true`（或无返回值）、失败时 revert；
4. 无法证明上述性质的代币拒绝进入此路径；
5. T3b 保留为**不支持代币的反例测试**；另有测试证明配置与发放阶段拒绝此类代币。

| 代币 | 状态 |
| --- | --- |
| snUSD `0x801a52e09193e533770075fe4e1F15065EA39016`（Sepolia，非代理） | **已准入（本地证据）**：runtime codehash `0xb5225c7a…cb8e`；可执行代码（去掉 CBOR 元数据）与本仓 `test/mocks/E2EPermitToken.sol`（`MINTER = 0xD480…dce7`）一致，仅元数据哈希不同；在真实 runtime 上零→X、X→更大、→更小、清零、清零→X、`max` 均写入请求额度并返回 `true`；附带 ETH 的调用 revert 且不写入；fuzz 256 次未出现 `false`（`test/level3/Eoa7702TokenAdmission.t.sol`）。源码无任何返回 `false` 的路径 |
| USDC `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`（Sepolia，代理） | **未准入**：须单独核验实现、升级权限与 `approve` 失败语义 |

真实代付与部署：准入检查落实、测试通过后**单独确认**。

---

**以下为关闭前的选项记录：**

| # | 问题 | 选项 |
|---|---|---|
| D6 | `approve → false` 在“已有足额授权”时不回滚（§5.3） | A. 收窄支持范围：白名单只收失败必 revert 的代币（**已选**）；B. 新版 PolicySpender 将 ERC-20 授权检查改为 `== lifetimeBudget`（不单独采用，见上）；C. 调整执行机制（将来支持此类代币时） |
