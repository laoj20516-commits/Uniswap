# Level 2 — Direct4337 Sponsored Permit2 实现文档

状态：**架构 FROZEN，代码已落地（本地单元 / 集成 / forge 测试通过）；Sepolia 正常授权、划转与紧急退出已验证，其余验收项待完成；生产发布 VALIDATION PENDING。** 下一步优先：独立安全审查与监控／告警，再补目标代币兼容性与生产配置检查（§12、§13）。

本文取代 [SPONSORED_PERMIT2_V2.md](SPONSORED_PERMIT2_V2.md) 中的 EIP-5792 / ERC-7677 钱包驱动路径（`wallet_getCapabilities` → `wallet_sendCalls` + `paymasterService`、EIP-7702 / Coinbase Smart Wallet 账户族、Pimlico verifying paymaster、EntryPoint v0.6）。那份文档里的状态机、预算、重启恢复仍然有效，本文只在有变化的地方说明。

这版已明确解决此前 MetaMask 代付能力缺失的问题：**Direct4337 由项目构造并提交 UserOperation，MetaMask 只负责签名，因此不再依赖钱包暴露 `paymasterService`。**

部署决策（已确认）：

| 决策 | 选择 |
| --- | --- |
| Paymaster | 项目自有 `SponsoredPlanPaymaster`（EntryPoint v0.7 verifying paymaster），签名者是后端 `SPONSOR_PAYMASTER_SIGNER_KEY` |
| 旧账户族（EIP-7702 DeleGator、Coinbase Smart Wallet、v0.6） | 移除，不再签发计划 |
| EOA 路径（`PERMIT2` / `ERC2612`） | 保留且优先；Level 2 只替代 `ACCOUNT_BATCH` |
| 用户签名类型（按路径） | `PERMIT2` → EIP-712 `PermitSingle`；`ERC2612` → 代币 `Permit`；Level 2 → EIP-712 `ControlledUserOperation(bytes32 userOpHash)` |
| 用户账户是否发交易 | 授权成功路径上，用户账户**不**发 `eth_sendTransaction`；链上交易由 bundler（授权）或 relayer（后续 `pull`）提交。Level 2 紧急退出除外：controller 自付 gas 发交易 |
| 退出 | `emergencyExit`（controller 自付 gas，不经过 EntryPoint / Paymaster） |
| 原子预留存储 | Postgres CAS（同一事务，代替规范中的 Redis） |

## 1. 主路径

```text
MetaMask = controller / signer（成功一次尝试内签一次类型化数据；拒签 / 费用过期 / 换计划可能再签）
        ↓
Direct4337Adapter（apps/web，syncNodeDirect4337.ts）构造并提交 UserOperation
        ↓
Controlled4337Account = executionAccount = userOp.sender
        ↓
Pinned EntryPoint v0.7  0x0000000071727De22E5E9d8BAf0edAc6f37da032
        ↓
expectedPaymaster 在 validateUserOp() 中强制
        ↓
Project Paymaster（SponsoredPlanPaymaster，后端签名；付 UserOp gas）
        ↓
Canonical Approval Plan V2（planHash，服务器签发，不可变）
        ↓
Bundler（经 SyncNode 受限代理 /api/bundler）广播授权交易
        ↓
后端独立验证（UserOperationEvent + receipt + 回读）
        ↓
ERC20 / Permit2 / BoundedSpender 回读
        ↓
ACTIVE（对外 CONFIRMED）
        ↓
后续划转：relayer 调 BoundedSpender.pull（relayer 付 gas）
```

不需要 `wallet_getCapabilities`、`wallet_sendCalls`、`paymasterService`，钱包品牌不参与分支。Native5792Adapter 保留为可选路径，**VALIDATION PENDING，当前 Web 中没有实现**。

**用户说明中的两条边界（须保留）：** Level 2 使用的是 **executionAccount 里的资产**，不会自动获得原 MetaMask 地址中资产的权限；**紧急退出仍需要 controller 支付 gas**。

## 2. 组件与文件

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 合约 | `contracts/account/Controlled4337Account.sol` | 执行账户：pinned EntryPoint、`expectedPaymaster`、controller EIP-712 签名、`execute` / `executeBatch`（仅 EntryPoint）、`emergencyExit` |
| 合约 | `contracts/account/Controlled4337AccountFactory.sol` | EIP-1167 clone，CREATE2 salt = `keccak256(abi.encode(controller, salt))`；`createAccount(controller, 0)` 幂等 |
| 合约 | `contracts/paymaster/SponsoredPlanPaymaster.sol` | v0.7 verifying paymaster；`paymasterData = abi.encode(uint48 validUntil, uint48 validAfter) ‖ 65 字节签名`；无 postOp |
| 部署 | `script/DeployLevel2Account.s.sol`（`npm run deploy:level2`） | 部署 paymaster（存入 deposit）、实现、工厂，互相 pin |
| SyncNode | `src/onboarding/permitPlan.ts` | 方法选择、Level 2 计划签发、`readSponsoredStatus` / `verifySponsoredActivation` |
| SyncNode | `src/sponsored/accounts.ts` | 账户族绑定（工厂实现的 immutables、codeHash、controller）、callData 解码 |
| SyncNode | `src/sponsored/plan.ts` / `callsEquality.ts` | Canonical Plan V2、planHash、逐字节 calls 比较 |
| SyncNode | `src/sponsored/userOperation.ts` | v0.7 UserOperation 解析、哈希、成本、paymasterData 编码 |
| SyncNode | `src/sponsored/paymasterGate.ts`（`POST /api/paymaster`） | ERC-7677 stub / final 两阶段，final 先预留再签名 |
| SyncNode | `src/sponsored/bundlerProxy.ts`（`POST /api/bundler`） | 受限 bundler RPC，只放行本项目 EntryPoint / paymaster / 工厂 |
| SyncNode | `src/sponsored/ledger.ts`、`recovery.ts`、`src/db/sponsorLedger.ts` | 预算、预留、结算、重启恢复 |
| 主后端 | `backend/src/routes/syncNodePermit2.ts` | `/api/syncnode/permit2/{plan,paymaster,bundler,…}` 转发，固定 token / amount，限流；`INTERNAL_API_KEY` 只在服务器 |
| Web | `apps/web/src/features/SyncNodePermit2/controlled4337Account.ts` | 账户地址预测、codeHash、factoryData、`executeBatch`、userOpHash、EIP-712 typed data |
| Web | `…/syncNodeDirect4337.ts` | Direct4337Adapter：构建 UserOperation、stub → 估算 → final、提交 |
| Web | `…/syncNodePermit2Executor.ts`、`useSyncNodePermit2Authorization.ts` | 执行流程、进度持久化（`userOpHash`）、刷新后续接 |

## 3. Direct4337 流程

```text
1. Web → 主后端 POST /plan { owner, chainId }            （不再探测钱包能力）
2. SyncNode 方法选择：PERMIT2 → ERC2612 → ACCOUNT_BATCH(Level 2) → 422 NO_SPONSORED_PATH
3. ACCOUNT_BATCH：服务器验证账户代（工厂实现 pin 本 EntryPoint、本 paymaster、Permit2、工厂；
   paymaster 的 verifyingSigner = SPONSOR_PAYMASTER_SIGNER_KEY 的地址），
   预测 executionAccount = factory.getAddress(controller, 0)，读取该账户的 ERC-20 / Permit2 / spender 状态，
   按精确额度策略生成 calls，签发 Plan V2（ISSUED）
4. Web 展示披露（executionAccount、余额、金额、有效期、spender、paymaster 代付），等待同意
5. Web 校验计划：accountFamily = ERC4337、controller = owner、entryPoint = v0.7、
   executionAccount = 本地 CREATE2 预测、factoryData / codeHash 与本地计算一致、calls 与精确额度策略一致
6. 读取 EntryPoint.getNonce(account, 0) 与 getCode（经计划链上的 PublicClient；链不符 → 失败，不发请求）
7. bundler: pimlico_getUserOperationGasPrice（fast）
8. paymaster: pm_getPaymasterStubData [op, EntryPoint, chainId, { planId, policyId, planHash }]
   → 校验 paymaster == expectedPaymaster、isFinal !== true
9. bundler: eth_estimateUserOperationGas（stub paymasterData + 65 字节占位签名）
10. paymaster: pm_getPaymasterData（带全部 gas 字段 + stub 的 paymaster gas）
    → 网关 CAS 预留计划与预算 → 后端签名 → PAYMASTER_DATA_ISSUED
    → Web 校验 final 的 paymaster gas 与 stub 一致
11. 本地计算 v0.7 userOpHash → MetaMask eth_signTypedData_v4（`ControlledUserOperation`；用户账户不发交易）
12. 先持久化 { userOpHash, activationSubmitted: true }，再 bundler: eth_sendUserOperation
    → 返回的 hash 必须等于本地 hash（bundler 广播、paymaster 付 UserOp gas）
13. 轮询 GET /plan/:id 状态；刷新后只查状态，从不重发
```

“一次签名”只保证**单次成功尝试**：用户拒绝签名（第 11 步）、bundler `FEE_TOO_LOW`、或计划重建时，Web 会申请新计划并可能再次请求签名（`batchRejected` / `batchFeeOutdated`）。final 阶段已预留的旧计划在保持期后释放。

## 4. 合约不变量

`Controlled4337Account.validateUserOp`（执行任何东西之前）：

- `msg.sender == entryPoint`（immutable，v0.7），否则 `NotEntryPoint`；
- `userOp.sender == address(this)`；
- `paymasterAndData` 长度 ≥ `PAYMASTER_DATA_OFFSET`，否则 `MissingRequiredPaymaster`（用户自付的 UserOperation 被拒）；
- paymaster == `expectedPaymaster`（immutable），否则 `WrongPaymaster`；
- `missingAccountFunds == 0`（账户从不付 prefund）；
- `ECDSA.tryRecover(controllerDigest(userOpHash), signature) == controller` 且签名 65 字节，否则 `SIG_VALIDATION_FAILED`。

执行：`execute` / `executeBatch` 仅 EntryPoint 可调；plain CALL，任一失败整体 revert；无 delegatecall、无执行模式、禁止调用自身；空批次拒绝。账户没有升级路径：新的 paymaster 或 EntryPoint = 新的账户代。

`emergencyExit(tokens, spenders)`：仅 controller，自付 gas；只做 `Permit2.lockdown`、`token.approve(permit2, 0)`、把余额（含 ETH）转回 controller，不能调用别的东西。

forge 覆盖（`test/Controlled4337Account.t.sol`，对真实 EntryPoint v0.7）：缺失 / 错误 / 截断 / 格式错误的 paymaster、其它签名者、过期 / 无期限赞助、callData 绑定、controller 签名错误 / 格式错误 / final 前签名、非 EntryPoint 调用、prefund、执行权限、批次原子与自调用、工厂确定性与幂等、初始化一次、无 paymaster 的退出、重放、完整 100 USDC 流程。`test/Level2Vectors.t.sol` 与 Web / SyncNode 共用跨语言向量。

## 5. Canonical Approval Plan V2（Level 2 字段）

`accountBatch`（Web 解析见 `parseAccountBatch`）：

```text
version 2, planHash, policyId,
controller (= plan.owner，EOA), executionAccount, accountFamily = "ERC4337",
accountImplementation, accountFactory, accountFactoryData (= createAccount(controller, 0)),
accountCodeHash (= EIP-1167 runtime 的 keccak), entryPoint (= v0.7), expectedPaymaster,
expiration, createdAt, expiresAt, calls[], accountDeployed, accountTokenBalance
```

`plan.allowance` 是 **executionAccount** 对 Permit2 的 ERC-20 额度。

**精确额度策略**（服务器生成，Web 复核，网关逐字节比较）：

| executionAccount 当前 ERC-20 额度 | calls |
| --- | --- |
| == amount | 无 ERC-20 调用 |
| == 0 | `approve(Permit2, amount)` |
| 其它（更小或更大） | `approve(Permit2, 0)`，再 `approve(Permit2, amount)` |

之后固定为 `Permit2.approve(token, BoundedSpender, amount, expiration)` 与 `BoundedSpender.activatePermit2Allowance(token)`。MAX 金额不签发计划。

## 6. Paymaster 网关（`POST /api/paymaster`）

两个方法：`pm_getPaymasterStubData`、`pm_getPaymasterData`，参数 `[userOp, entryPoint, chainIdHex, context{planId, planToken, policyId?, planHash?}]`。拒绝统一为 HTTP 200 的 JSON-RPC 错误 `{ code, message: "REASON: msg", data: { reason } }`。

共同校验（顺序）：链 → EntryPoint == v0.7 → v0.7 字段解析（`initCode` / `paymasterAndData` / `eip7702Auth` / `authorization` 拒绝）→ `context.planId` → 速率 → 账户代绑定可验证 → paymaster 若给出必须是本项目的 → 计划存在且为 V2 `ACCOUNT_BATCH` → `context.planToken` 是签发计划时返回的令牌（`PLAN_TOKEN_MISMATCH`）→ planHash 重算一致（不一致 → `SECURITY_FAILURE`）→ 客户端 planHash / policyId 回显一致 → policy / 链 → 计划的账户代与当前绑定一致 → 状态可赞助 → 未过期（链上时间）→ `sender == executionAccount` → 账户确为本代 clone 且 controller 为计划的（或首个操作用 `createAccount(controller, 0)` 部署）→ calls 逐字节一致。

- **stub**：计数（`SPONSOR_MAX_STUBS_PER_PLAN`）、预算余量检查；返回 `isFinal: false`、长度与 final 相同但签名无效的 paymasterData、`paymasterVerificationGasLimit = SPONSOR_PAYMASTER_VERIFICATION_GAS`、`paymasterPostOpGasLimit = 0`。
- **final**：所有 gas 字段齐全（`GAS_FIELDS_REQUIRED`）、paymaster gas 等于 stub 值（`PAYMASTER_GAS_MISMATCH`）；`preVerificationGas` ≤ `SPONSOR_MAX_PRE_VERIFICATION_GAS`（`PRE_VERIFICATION_GAS_TOO_HIGH`）、全部 gas 上限之和 ≤ `SPONSOR_MAX_OP_GAS`（`OP_GAS_TOO_HIGH`）、`maxPriorityFeePerGas` ≤ `SPONSOR_MAX_PRIORITY_FEE_WEI`（`PRIORITY_FEE_TOO_HIGH`）、`maxFeePerGas` ≤ 最新 base fee × `SPONSOR_BASE_FEE_MULTIPLIER` + 该操作的 priority fee（`MAX_FEE_TOO_HIGH`；base fee 读不到 → `BASE_FEE_UNAVAILABLE`）；最大成本 ≤ `SPONSOR_MAX_OP_COST_WEI`。发送者可以自己当 bundler，高于真实成本的部分都会从 deposit 付给它的 beneficiary，所以这些上限在签名前检查（§13.5）。之后**先**在同一事务预留计划与 GLOBAL / POLICY / OWNER / TOKEN 预算，**再**签名；签名失败或预留被关闭 → 释放并返回 `PAYMASTER_SIGNING_FAILED`。签名有效期 = min(now + `SPONSOR_PAYMASTER_VALIDITY_SECONDS`, 计划过期)。签名后把该操作的 `userOpHash`（含签好的 paymasterAndData）随 `PAYMASTER_DATA_ISSUED` 一起记下，供 §8 认账。同一计划不会签第二次。

## 7. Bundler 代理（`POST /api/bundler`）

只服务：`eth_estimateUserOperationGas`、`eth_sendUserOperation`（EntryPoint 必须 v0.7；paymaster 必须是本项目的 → 否则 `PAYMASTER_REQUIRED`；有部署时工厂必须是本项目的 → 否则 `ACCOUNT_FACTORY_NOT_ALLOWED`；估算要求 sender 有仍可赞助的计划 → 否则 `NO_SPONSORABLE_PLAN`；发送要求 paymasterData 是本后端签的、仍在有效期内 → 否则 `PAYMASTER_SIGNATURE_INVALID`；参数截到 2 个）、`eth_getUserOperationReceipt` / `eth_getUserOperationByHash`（只接受 `[userOpHash]`）、`pimlico_getUserOperationGasPrice`（丢弃客户端参数）、`eth_supportedEntryPoints` / `eth_chainId`（本地回答）。其它方法 `METHOD_NOT_ALLOWED`。`BUNDLER_URL`（含 key）不离开服务器。

bundler 的拒绝原样转发，另有两类会被识别：

- `-32505`（ERC-7769，质押或解质押延迟不足）：记录 `bundler-paymaster-stake-too-low`，内容是 bundler 给出的 `minimumStake` / `minimumUnstakeDelay`。在质押补足之前，所有赞助操作都会这样失败。
- Alto（Pimlico）的“`maxFeePerGas|maxPriorityFeePerGas must be at least N`”：它只接受不低于自己最近几秒报价的费用，而且只有这句文字，没有专门的错误码。代理在 `error.data.reason` 补上 `FEE_TOO_LOW`（`code` / `message` 不变），并记录 `bundler-fee-too-low`。Web 据此作废当前计划，按最新价格申请新计划，提示用户再签一次（`accountBatch.feeOutdated`），不把它当作失败。

Web 取价（`pimlico_getUserOperationGasPrice` 的 `fast`）后把 maxFee 和 priority fee 都乘 1.5 再签：controller 签名有人工延迟，Sepolia 上曾在一分钟内涨到 3 倍。实际费用仍受 §6 final 阶段的上限约束。

## 8. 后端 Final AND Gate（ACTIVE 判定）

```text
planHash 重算一致
AND EntryPoint v0.7 的 UserOperationEvent(sender = executionAccount, nonce = 预留时的 nonce)
AND event.paymaster == expectedPaymaster == 预留时记录的 paymaster   （否则 SECURITY_FAILURE，释放，不计费）
AND event.userOpHash == final 阶段记录的 userOpHash                   （否则 RELEASED，不计费：该 nonce 被本项目的另一笔赞助操作用掉）
AND event.success                                                    （否则 REVERTED，按实际 gas 计费）
AND 确认数 ≥ PERMIT_PLAN_CONFIRMATIONS
AND 同一 receipt：AuthorizationActivated(executionAccount, token, PERMIT2, amount, expiration)
AND 该区块：executionAccount 的 code = 计划账户代，controller() = 计划 controller
AND ERC20.allowance(executionAccount, Permit2) == amount（精确）
AND Permit2.allowance(executionAccount, token, spender) == (amount, expiration)
AND BoundedSpender：source = PERMIT2、未 disabled、lifetimeBudget 覆盖 granted
→ ONCHAIN_VERIFIED → settle(actualGasCost) → CONSUMED（对外 CONFIRMED = ACTIVE）
任何一项失败 → NOT ACTIVE（VERIFICATION_FAILED / REVERTED / SECURITY_FAILURE）
```

按 `userOpHash` 认账的原因：一个计划被拒（拒签、`FEE_TOO_LOW`）后，新计划会复用同一执行账户的同一 nonce，只按“sender + nonce”对账会把新操作记到旧计划上，旧计划被判 `VERIFICATION_FAILED`，同一笔 gas 记两次。修改前签发、没有记录哈希的计划仍只按 nonce 对账。

状态机、预算、重启恢复与 [SPONSORED_PERMIT2_V2.md §2.4–2.7](SPONSORED_PERMIT2_V2.md) 相同，唯一变化是 `RESERVED → PAYMASTER_DATA_ISSUED` 由后端 verifyingSigner 签名完成（不再请求 Pimlico）。

## 9. 完整实例：100 USDC

假设（USDC 6 位小数，`amount = 100_000_000`）：

```text
controller          = 0xController（MetaMask EOA）
executionAccount    = factory.getAddress(0xController, 0)
entryPoint          = 0x0000000071727De22E5E9d8BAf0edAc6f37da032
expectedPaymaster   = SponsoredPlanPaymaster
Permit2             = 0x000000000022D473030F116dDEE9F6B43aC78BA3
spender             = BoundedSpender
expiration          = 计划时间 + PERMIT2_APPROVAL_TTL_SECONDS（默认 30 天）
```

1. **账户绑定**：服务器首次使用时读取工厂实现的 `entryPoint()` / `expectedPaymaster()` / `permit2()` / `factory()` 与 paymaster 的 `entryPoint()` / `verifyingSigner()` / deposit；任一不符或读不到 → 不签发计划（`503 SPONSOR_UNAVAILABLE`），网关与 bundler 代理同样拒绝。
2. **当前状态**：`ERC20.allowance(executionAccount, Permit2) = 0` → calls：

   ```text
   0  USDC.approve(Permit2, 100_000_000)
   1  Permit2.approve(USDC, BoundedSpender, 100_000_000, expiration)
   2  BoundedSpender.activatePermit2Allowance(USDC)
   ```

3. **披露**：执行账户地址与其 USDC 余额、金额、有效期、spender、Permit2、“Gas 由赞助方承担”；余额不足时资金提示为警告色（spender 划转的是执行账户里的代币，不是 EOA 的）。
4. **UserOperation**：`sender = executionAccount`，未部署时带 `factory` + `createAccount(controller, 0)`；`callData = executeBatch([...])`；paymaster 字段来自 final；controller 对 `ControlledUserOperation{userOpHash}` 做 EIP-712 签名。
5. **执行**：EntryPoint → paymaster 验签 → 账户 `validateUserOp`（paymaster pin + controller 签名）→ 三个调用原子执行。
6. **回读**：额度恰为 100 USDC、Permit2 (100 USDC, expiration)、BoundedSpender 来源 PERMIT2 → ACTIVE。

有人绕过前端构造 `paymaster = 0xAttacker` 或省略 paymaster：账户 `validateUserOp` 拒绝（`WrongPaymaster` / `MissingRequiredPaymaster`）。forge：`test_sponsoredPlanDeploysTheAccountAndActivatesExactly100Usdc`、`test_wrongPaymasterIsRejectedByTheAccount`、`test_missingPaymasterIsRejectedByTheAccount`。

## 10. 披露文案

`syncNodePermit2Copy.ts` `accountBatch.sponsoredDisclosure(amount, expiration)`（中文为规范原文，金额与有效期代入）：

> 本次操作会由你的 MetaMask 控制者签名，并由一个受策略约束的 ERC-4337 executionAccount 执行。该账户仅允许本项目指定的 Paymaster 赞助其受控 UserOperation。操作会建立 executionAccount → Permit2 以及 Permit2 → BoundedSpender 的持续授权，额度为 exactAmount、有效期为 expiration。Gas 由赞助方承担；任何与计划不一致的调用、Paymaster、账户、额度或链上结果都不会进入 ACTIVE。

另有执行账户地址、执行账户余额两行和资金说明（划转用的是执行账户余额，不是 MetaMask 地址余额；紧急退出需 controller 自付 gas）。

路径与用户签名类型对照（勿混写）：

| 计划方法 | 用户签什么 | 谁付授权 / 激活 gas | 谁付后续划转 gas |
| --- | --- | --- | --- |
| `PERMIT2` | EIP-712 `PermitSingle` | relayer（若需激活） | relayer（`pull`） |
| `ERC2612` | 代币 `Permit` | relayer | relayer（`pull`） |
| `ACCOUNT_BATCH`（Level 2） | EIP-712 `ControlledUserOperation` | bundler 提交 UserOp，paymaster 付费 | relayer（`pull`）；`emergencyExit` 由 controller 自付 |

## 11. Sepolia Level 2 E2E 矩阵

“自动化”= 已有自动化测试（forge / SyncNode vitest / 主后端 jest / Web jest）。Sepolia 列须区分两类结果：

- **真钱包 / 预检广播**：正常授权、划转、紧急退出、canary（§13.2、§13.3、§13.8）——链上有收据。
- **只读模拟**：`scripts/level2NegativeSepolia.ts`（`eth_call handleOps` + 网关 + bundler 拒收，**不广播**；§13.4 / §13.7 的 42/42、46/46）。不得与广播成功混称为同一类 E2E。

其余矩阵项仍为 PENDING。任何新的 Sepolia 部署或广播前需单独确认。

### 11.1 Direct4337Adapter（主路径）

| # | 场景 | 期望 | 自动化覆盖 | Sepolia |
| --- | --- | --- | --- | --- |
| A | MetaMask controller + Direct4337 + Controlled4337Account 正常流程 | ACTIVE | forge 100 USDC；Web hook / executor / adapter 测试 | **PASS（广播）**（2026-10-15 §13.2；2026-10-16 第二代 canary §13.8） |
| B | 缺失 paymaster | 账户 `validateUserOp` 拒绝 | forge `test_missingPaymaster…`；bundler 代理 `PAYMASTER_REQUIRED` | **PASS（模拟）**：`AA23 / MissingRequiredPaymaster`；代理 `PAYMASTER_REQUIRED` |
| C | 错误 paymaster | 账户拒绝 | forge `test_wrongPaymaster…`；网关 / Web `PAYMASTER_MISMATCH` | **PASS（模拟）**：`AA23 / WrongPaymaster(0x7777…834C)`；网关 `PAYMASTER_MISMATCH`；代理 `PAYMASTER_REQUIRED` |
| D | 格式错误的 paymasterData | 拒绝 | forge `test_truncatedPaymasterField…`、`test_malformedPaymasterData…` | **PASS（模拟）**：截断 `AA93`；stub 签名 `AA34`；过期 `AA32` |
| E | 非 EntryPoint 调用者 | 拒绝 | forge `test_validationOnlyFromThePinnedEntryPoint`、`test_executeIsEntryPointOnly` | **PASS（模拟）**：`executeBatch` / `execute` → `NotEntryPoint`；他人 `emergencyExit` → `NotController` |
| F | controller 签名无效 | 拒绝 | forge `test_signatureFromAnotherKeyFails`、`test_malformedControllerSignatureFails`、`test_signatureMadeBeforeTheFinalPaymasterDataFails` | **PASS（模拟）**：他人密钥 / 64 字节 / 早于 final paymasterData 签名均 `AA24`；真实 bundler 拒收 `AA24` |
| G | controller 不符 | 网关 / 后端拒绝 | `paymasterGate.test.ts`（其它 controller）、Web `accountBatchMismatch` | 部分：factoryData 换成其它 controller → `FACTORY_DATA_MISMATCH` |
| H | executionAccount 不符 | 拒绝 | 网关 `SENDER_MISMATCH`；Web 预测地址校验 | **PASS（模拟）**：网关 `SENDER_MISMATCH`；他人已部署账户（当前 nonce）链上 `AA24` |
| I | 账户 codeHash 不符 | 拒绝 | 网关（其它代码）、`sponsoredPlan.test.ts`（绑定）；Web codeHash 校验 | 部分：其它工厂 → 网关 / 代理 `ACCOUNT_FACTORY_NOT_ALLOWED`；codeHash 本身 PENDING |
| J–Q | 篡改金额 / MAX / 换 token / spender / expiration / 重排 / 多少 call / 非零 ETH | 拒绝 | `paymasterGate.test.ts`、`sponsoredPlan.test.ts`（calls 比较、MAX）、Web 精确额度复核 | **PASS（模拟）**：网关 `CALLDATA_MISMATCH` / `TARGET_MISMATCH` / `CALL_COUNT_MISMATCH` / `ETH_VALUE_NOT_ALLOWED`；paymaster 签名后改 calldata → 链上 `AA34`，真实 bundler 拒收 `AA34` |
| R | delegatecall / 未知执行模式 | 拒绝 | 合约无此入口；解码器只认 `execute` / `executeBatch`（`UNDECODABLE_CALLDATA`） | **PASS（模拟）**：`emergencyExit` 经 EntryPoint → `UNSUPPORTED_EXECUTION_MODE`；乱码 → `UNDECODABLE_CALLDATA` |
| T | 重复 final | 只有一个预留成功 | `paymasterGate.test.ts`（并发、不签第二次）、`sponsorLedger.integration.test.ts` | PENDING |
| U | 预留后签名失败 | 释放预留 | `paymasterGate.test.ts` | PENDING |
| V | bundler 丢弃 UserOperation | 恢复循环处理 | `sponsorRecovery.test.ts` | PENDING |
| W | receipt revert | NOT ACTIVE（REVERTED） | `permitPlan.test.ts` | PENDING |
| X | 执行证据中的 paymaster 不符 | SECURITY_FAILURE | `permitPlan.test.ts` | PENDING |
| Y–AA | ERC-20 额度 / Permit2 expiration / BoundedSpender 状态不符 | VERIFICATION_FAILED | `permitPlan.test.ts` | PENDING |
| AC | MetaMask 无法给出有效 controller 签名 | 失败，不回退自付 | Web executor（拒签 → batchRejected，其它 → failed） | PENDING |
| AE | 成功 receipt + 全部回读精确 | ACTIVE | `permitPlan.test.ts` | PENDING |
| AF | 产品外构造的用户自付 UserOperation | 账户拒绝（缺 paymaster） | forge | **PASS（模拟）**：同 B |
| AG | 产品外使用攻击者 paymaster | 账户拒绝 | forge | **PASS（模拟）**：同 C |

### 11.2 Native5792Adapter（可选，VALIDATION PENDING）

| # | 场景 | 期望 | 状态 |
| --- | --- | --- | --- |
| S | 未知解码器 | 拒绝 | 服务器只接受 Controlled4337Account 解码 |
| AB | 钱包能力缺少 paymasterService / atomic / 目标账户语义 | Native5792 不可用；Direct4337 继续 | Web 未实现 Native5792，不探测能力 |
| AD | 启用 Native5792 且 `wallet_getCallsStatus` 非终态成功 | NOT ACTIVE | SyncNode `/calls-status` 保留（600 / 非原子 → SECURITY_FAILURE），当前无调用方 |

## 12. Release Gate

图例：✅ 已实现且有自动化测试；⏳ 待 Sepolia / 真钱包 / 外部验证；➖ 不适用（附原因）。

```text
Wallet / Capability（仅 Native5792 需要）
  ➖ capability 采样、atomic、paymasterService、wallet_sendCalls 语义 → Direct4337 不依赖
  ✅ 不支持的路径 fail closed（NO_SPONSORED_PATH；授权成功路径用户账户不发 eth_sendTransaction、无自付回退；紧急退出除外）

EntryPoint / Bundler
  ✅ EntryPoint v0.7 pinned（合约 immutable、计划、网关、代理、Web）
  ✅ v0.7 UserOperation 编解码（跨语言向量一致）
  ✅ 无混合版本端点（v0.6 字段拒绝）
  ✅ 实际 bundler 支持 v0.7 并按 EntryPoint 报告拒绝原因（Sepolia，`AA24` / `AA34`，§13.4）

Account Level 2
  ✅ controller 绑定、codeHash、expectedPaymaster 绑定（forge + 网关 + Web）
  ✅ 缺失 / 错误 paymaster 链上拒绝、正确 paymaster 接受、无效签名拒绝（forge，真实 EntryPoint）
  ✅ 无绕过执行入口、执行模式受限
  ✅ Controlled4337Account 实现 + 工厂部署到 Sepolia（§13.1）
  ✅ 首个 executionAccount 由真实 UserOperation 创建（§13.2）

Canonical Plan
  ✅ V2 不可变、planHash 确定、executionAccount / controller / codeHash / EntryPoint /
     expectedPaymaster / 精确金额 / expiration / 有序 calls 全部绑定

Paymaster
  ✅ v0.7 数据布局精确（向量）、合约与后端签名者一致（首次使用时链上校验，不一致 → SPONSOR_UNAVAILABLE）
  ✅ stub 完整校验、final 完整重验、calls 精确比较、错误 EntryPoint / sender / codeHash / paymaster 拒绝、重放拒绝
  ✅ 真实 paymaster 部署并存入 deposit（Sepolia，§13.1；第二代带质押，§13.7）
  ✅ 真实 bundler 接受并上链一个赞助 UserOperation（§13.2；第二代预检与 canary，§13.8）
  ✅ verifyingSigner 可轮换（owner，事件），轮换或撤质押后后端 60 s 内停签（§13.6）

Exact Allowance
  ✅ MAX 拒绝、精确金额、current > target 下调、approve(0) 路径
  ⏳ approve(0) 兼容代币矩阵（USDT 类）真链验证

Decoder / Ownership
  ✅ Controlled4337Account 解码器冻结；未知账户 / 不可解码 calldata 拒绝
  ➖ MetaMask 解码器：Level 2 不解码 MetaMask 账户

Runtime Verification / Readback
  ✅ receipt success、实际 EntryPoint / sender / paymaster、同一 receipt 激活事件
  ✅ ERC-20 额度精确、Permit2 金额 + expiration 精确、账户代码与 controller 回读、BoundedSpender 状态、lifetimeBudget
  ✅ 以上在 Sepolia 实测（§13.2、§13.8）

Operations
  ✅ 原子预留（Postgres CAS 代替 Redis）、预算预留 / 结算 / 释放、签名失败释放、丢失 UserOperation 恢复、重启恢复
  ⏳ metrics / alerting                         ← 下一步优先 #1（与独立审查并列）
  ⏳ 独立安全审查                               ← 下一步优先 #1
```

全部 ⏳ 清零后才能标记 **PRODUCTION READY**。完成前继续保持 **VALIDATION PENDING**。

**下一步顺序（仅文档约定；文档修订保持 VALIDATION PENDING，无需全量重测）：**

1. **审查范围清单** → 据此开展 **独立安全审查**（外部或独立于实现方）
2. **同时**：制定 **监控指标与告警规则**（deposit、日预算、绑定失败、`FEE_TOO_LOW` / `-32505`、恢复积压等）
3. 之后：**目标代币兼容性**（`approve(0)` / USDT 类真链矩阵）与 **生产配置检查**（Level 2 必填项、质押下限、预算上限、密钥轮换 runbook、密钥与 RPC 不出前端）

矩阵中其余 PENDING（T–AE 等）可与上列并行，但不替代第 1–2 步。

**并行轨道（实现中，VALIDATION PENDING）：** 保留用户 EOA 为 owner、由项目 4337 Executor 赞助调用 `activateErc2612Permit` 的路径，见 [ERC2612_SPONSORED_EXECUTOR.md](ERC2612_SPONSORED_EXECUTOR.md)（显式 `SPONSOR_ERC2612_EXECUTOR_ENABLED`；缺配置／非 operator 明确报错、不回退 relayer）。不得用现有 `ERC2612` relayer / Level 2 测试结果宣称该路径已就绪；Sepolia 广播前单独确认。

## 13. 当前状态

```text
Architecture                              FROZEN
Level 2 Security Model                    FROZEN
MetaMask = Controller / Signer            FROZEN
Controlled4337Account = ExecutionAccount  FROZEN
Pinned EntryPoint Policy                  FROZEN
ExpectedPaymaster Account Enforcement     FROZEN
Canonical Approval Plan V2                FROZEN
Exact Allowance Policy                    FROZEN
Paymaster Stub / Final Model              FROZEN
Backend Final AND Gate                    FROZEN
Direct4337Adapter as canonical path       FROZEN
Native5792Adapter                         CONDITIONAL / VALIDATION PENDING

Implementation（本地测试）                已落代码
Sepolia 正常授权 / 划转 / 紧急退出        已验证（广播记录 §13.2–13.3、§13.8）
Sepolia 负向（只读模拟）                  已验证（§13.4 / §13.7；非广播）
其余 Sepolia 验收项                       PENDING
Production Release                        VALIDATION PENDING

下一步（优先）                            审查范围清单 → 独立安全审查；同时定监控指标与告警
再下一步                                  目标代币兼容性 + 生产配置检查
```

### 13.1 Sepolia 部署记录（2026-10-15）— 第一代，已退役

2026-10-16 已取回 deposit、停止赞助，由第二代替换（§13.7）。§13.2–13.4 的记录都基于这一代。

`npm run deploy:level2`，部署者 `0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7`（同时为 paymaster owner），无 stake：

| 项 | 值 |
| --- | --- |
| SponsoredPlanPaymaster | `0x4166f7495939fD358ED5aD7F1a7D402B6865Cf98`（tx `0xd3f992397806d6ee57d7ba71eb885aeee266368dd37e7d35c74689617f18eda6`，block 11915608，gas 6650318） |
| EntryPoint deposit 0.05 ETH | tx `0x2f710d7a7b7618276149c61e0f1fd27dff5ca6327260623128a663ce6f93aa71`（block 11915609） |
| Controlled4337AccountFactory | `0x66e8D79D9FD1D93559B32CB91A1C733becC62beb`（tx `0xb82d1e6c28c85a1de28b2d6171e138830fb3b0445c7fcb2caf849e9b613be858`，block 11915610，gas 10234353） |
| Controlled4337Account 实现 | `0x6F4A803bf1Ed5812cE6e8E128277CaBD085c5183`，clone codeHash `0xeaa4491ad277aa750cb122bdb9b949b9ea13f72c79c12254e42569048006e83d` |
| verifyingSigner | `0x9464af7Ce2eAc8f699dbd05B8667d9eFCF7B99A7`（私钥只在 SyncNode `.env`） |
| EntryPoint / Permit2 | `0x0000000071727De22E5E9d8BAf0edAc6f37da032` / `0x000000000022D473030F116dDEE9F6B43aC78BA3` |
| `SPONSOR_POLICY_ID` | `sepolia-level2-v1` |

部署后用 SyncNode 自己的 `verifyLevel2Binding` 回读：`ok`，deposit 0.05 ETH，binding 与上表一致；`resolveLevel2Settings` 判定启用。所配置 bundler 的 `eth_chainId` = `0xaa36a7`，`eth_supportedEntryPoints` 含 v0.7。

### 13.2 场景 A 真钱包结果（Sepolia，2026-10-15）— PASS

MetaMask 扩展，控制者 `0x933c7F4c1b68BDffEA01c7EcA123365B80a85380`（全新 EOA，0 ETH）。SyncNode 临时 `ERC2612_ENABLED=false`，否则该 EOA + USDC 会被规划为 `ERC2612`。计划 `ACCOUNT_BATCH`，policy `sepolia-level2-v1`，执行账户 `0xA69E21a21f3819307d4fe6355c44B10Ae109D92b`（= 链上 `factory.getAddress(controller, 0)`），签名前由 Circle 水龙头直接向执行账户充入 20 USDC。

- 钱包提示：同意前 0；同意后 1 次 `signTypedData`（`ControlledUserOperation`，userOpHash `0x45e04c912d89f20295f2ad9bdcf36a1b1d441e39a613caf96688d21b4981e8fe`）；`wallet_sendCalls` 0；`eth_sendTransaction` 0。
- 交易 `0x799617e1e1b9ba3b7b8ab0237c41734326ff4eb61367b2c45fc1485d798ad1b7`（block 11915779，success，to = EntryPoint v0.7，bundler `0x4337019d937ebcbd73dd750072d86c1ce664b350`）。同一 receipt：`ControllerInitialized(controller)`、`AccountCreated(account, controller, 0)`、`AccountDeployed(factory, paymaster = 0x4166…Cf98)`、USDC `Approval(account → Permit2, 1000000)`、Permit2 `Approval(account, USDC, spender, 1000000, 1794603108)`、`AuthorizationActivated(source=1 PERMIT2, signed=granted=approvedCap=1000000, expiration=1794603108)`、`UserOperationEvent(sender=account, paymaster=0x4166…Cf98, nonce 0, success, actualGasUsed 1213061, actualGasCost 0.001468 ETH)`。
- 回读：账户代码 = 实现 `0x6F4A…5183` 的 EIP-1167 clone，`controller()` = 控制者；USDC allowance(account, Permit2) = 1 USDC（精确）；Permit2 allowance(account, USDC, spender) = 1 USDC，expiration 2026-11-13T20:51:48Z；BoundedSpender `pullSource` 1、`tokenDisabled` false、`lifetimeBudget` / `approvedCap` / `remainingLifetime` 1 USDC。执行账户 USDC 20（未动），控制者 ETH 0、nonce 0。Web 显示“授权成功：激活已在链上确认，本次授予 1 USDC”。

受限划转：`POST /api/execution`（`owner` = 执行账户，1 USDC，operationId `0xe2163a270c43be42c9c718af2fc3a6258009843f9b636e4d2c38ed01fefae508`）→ `CONFIRMED`，relayer `0x979e…5af6` 调 BoundedSpender `pull`，交易 `0xa6485c6bf6f744ab1ec93f136076f1748ab724ce8ceff45bba7daf2525e225a2`（block 11915790，success）：USDC `Transfer(account → Treasury 0x428F…731b, 1000000)`、`Pulled(source=1 PERMIT2, 1000000)`。前后：执行账户 USDC 20 → 19，Treasury 9.8 → 10.8，ERC-20 allowance(account, Permit2) 1 → 0，Permit2 allowance 1 → 0，`remainingLifetime` 1 → 0。控制者全程未签名、未付 gas。

第二个控制者（余额为 0 时激活）：`0x82c46F94891863d90FC0a74b79F6a1c73E52c9F3`（全新 EOA，0 ETH），执行账户 `0xEcCF3150671a1F56819BdFc9077910Be039B70b9`（= `factory.getAddress(controller, 0)`），签名时执行账户 USDC 余额 0。1 次 `ControlledUserOperation` 签名（userOpHash `0x5150d9ac2cab898f0fe98ffdfa87bd1632ae8eba4275f1a78701e40f72f78db2`），交易 `0xbc648b104e7366674f7cfe730ad92f4625c13dbcd8182ffdf841e7c3e5ef55b0`（block 11915807，success，bundler `0x43370188473a398394e4ba4a7c7cbb2c6265e22a`），事件与回读同上（paymaster `0x4166…Cf98`、精确 1 USDC、expiration 2026-11-13T20:59:00Z、`remainingLifetime` 1 USDC）；控制者 ETH 0、nonce 0。证明激活不依赖执行账户余额。

第三个控制者（多操作 bundle）：`0x371801A352B7D54f2C0841D494019e3B7Ee6a010`（全新 EOA，0 ETH），执行账户 `0xD0F0221Ff50Ca6995aBe21640875f0543B16B782`（= `factory.getAddress(controller, 0)`），余额 0 时激活，弹窗已显示修正后的 `emergencyExit` 撤销说明。交易 `0x0c76a733d243f205a4da19d639944f208fe255d375d085cb3fee130ad89797cc`（block 11915943，success，bundler `0x43370473d8d9527c84d8cc9464dbbed89085dddf`）：本项目 userOpHash `0xecb2793d4059c67211225cb99b79176d8ba0a470231845c4486307f9adb3464e`，paymaster `0x4166…Cf98`，事件与回读同上（精确 1 USDC，expiration 2026-11-13T21:26:24Z）。**同一 bundle 还含一个无关 UserOperation**（sender `0x610e…35F2`，paymaster `0x7777…834C`）；后端按 sender / userOpHash / paymaster 认定本计划的 `UserOperationEvent`，未被另一条干扰，正确 ACTIVE。

第四个控制者（设置页上线 `emergencyExit` 后）：`0xFe0FAcf605F9804e6aa24F29001b9C0831EcaE50`（全新 EOA，0 ETH，20 USDC 在 EOA 上），执行账户 `0xcf7B0f2612278aA551ACeD1c1Cd3E35810c41e44`，余额 0 时激活。1 次 `ControlledUserOperation` 签名（userOpHash `0xdfde91c76fb7a0e17c71113a110ce6a02c05bd4c055762e92fc3d4580aa1e625`），交易 `0x93edb30773064c6a982dcffa4531fe8d277d9d594d34c5f964d68ce28af93644`（block 11919676，success，bundler `0x4337004ec9c1417f1c7a26ebd4b4fbed6acf9e5d`，同一 bundle 另含 1 个无关 UserOperation）：paymaster `0x4166…Cf98`，nonce 0，codeHash 与 clone 一致，`controller()` = EOA，Permit2 allowance 1 USDC（expiration 2026-11-14T09:53:00Z），ERC-20 allowance(account → Permit2) 1 USDC，`remainingLifetime` 1 USDC，`pullSource` = PERMIT2；控制者 ETH 0、nonce 0。

第三个执行账户划转（先激活、后充值）：执行账户 `0xD0F0…B782` 激活后才收到 20 USDC，`POST /api/execution`（1 USDC，operationId `0xc417706de8ecc853f88338f34d2597281e249ae8b81bca67683e2c2e147aa532`）→ `CONFIRMED`，交易 `0xa8858af7856980eca54a53ebaab6683f721141dd4d3e2974302532a58cc002ec`（block 11915975，success，gasUsed 314539）：USDC `Transfer(0xD0F0…B782 → Treasury, 1000000)` + BoundedSpender `Pulled`；执行账户 20 → 19，Treasury 10.8 → 11.8，Permit2 allowance 1 → 0。证明执行账户可以先激活、后充值。

划转拒绝（均未广播，relayer nonce 41 → 41、ETH 不变）：

- 终身额度已用尽：执行账户 `0xA69E…D92b`（余额 19，`remainingLifetime` 0）请求 1 USDC → `400 REJECTED`，`CAPACITY_EXCEEDED`（容量读取阶段拒绝，未预留）。
- 执行账户余额为 0：`0xEcCF…70b9`（`remainingLifetime` 1）请求 1 USDC → relayer 模拟回退 `TRANSFER_FROM_FAILED` → `502 FAILED`，请求标记 FAILED 并释放预留，不占用后续额度。

真钱包运行中发现的披露缺陷（已修）：ACCOUNT_BATCH 弹窗沿用了通用 `standingStatement`，承诺“可在‘智能钱包’设置中通过 Permit2 lockdown 撤销”，但设置页作用于钱包地址，无法撤销执行账户的授权。现改为 `accountBatch.standingStatement`：撤销只能由控制者直接调用执行账户的 `emergencyExit`（自付 gas），设置页的停止划转 / lockdown 不会撤销执行账户授权，`emergencyExit` 在设置页的执行账户部分发起（§13.3）。

### 13.3 停止划转 / `emergencyExit`

Level 2 的“停止划转”就是 `emergencyExit`：执行账户的 `execute` 只接受 EntryPoint，而 paymaster 只赞助已签发计划的调用，所以 `setTokenDisabled` 这类以执行账户为 `msg.sender` 的控制交易发不出去；`emergencyExit` 由 controller 直接调用（自付 gas），一次完成 `Permit2.lockdown`、`approve(Permit2, 0)`、余额转回 controller。服务端无需撤销状态：执行器每次划转前读链上容量，lockdown 后 Permit2 额度为 0，划转在策略阶段被拒（`CAPACITY_EXCEEDED`）。

- SyncNode `GET /api/permit2/execution-account?controller=&token=`（公开只读，`src/sponsored/executionAccountStatus.ts`）：按 binding 预测账户地址；已部署时校验 codeHash 与 `controller()`，不符返回 409（`ACCOUNT_IMPLEMENTATION_MISMATCH` / `CONTROLLER_MISMATCH`），不给出退出调用；返回余额、对 Permit2 的 ERC-20 额度、Permit2 额度 / 过期、`remainingLifetime`、`pullableNow`，以及 `emergencyExit([token],[spender])` 调用；Level 2 未配置时 404 `LEVEL2_DISABLED`。
- 主后端 `GET /api/syncnode/permit2/execution-account?controller=`：token 由服务端配置固定，不带 internal key。
- Web 设置页“执行账户”部分：用响应里的 factory / implementation 重新推导账户地址，并在本地重建 `emergencyExit` calldata，与服务端不一致即视为畸形响应；有暴露（Permit2 额度、对 Permit2 的额度或余额任一非零）时显示“紧急退出”按钮，由 controller 钱包发送、等待回执后重读链上状态；无暴露时显示“已没有可划转的授权或代币”。
- Sepolia 只读核对（2026-10-15，未广播）：新路由对三个控制者返回的执行账户与 §13.2 一致；`eth_call` 模拟 controller #1 / #2 的 `emergencyExit` 成功，`estimateGas` 约 88k / 79k；非 controller 调用回退（`NotController`）。

**真钱包 `emergencyExit`（Sepolia，2026-10-15）— PASS**。第四个控制者 `0xFe0F…aE50`（MetaMask Account 4）、执行账户 `0xcf7B…1e44`：

1. 用户向控制者转 0.002 SepoliaETH，控制者向执行账户转 2 USDC。
2. 受限划转 1 USDC：`POST /api/execution`（operationId `0x2715fc101bafd9b9c687579747ae8cd86bd590d71dd3003c74bf90cd0a70057e`）→ `CONFIRMED`，交易 `0x67a302ee3dee123e1f0d060384b2955969112282f48d9b150d9dca70e6129e9d`（block 11919807，relayer → BoundedSpender，gasUsed 314539）：USDC `Transfer` 1 USDC + `Pulled(PERMIT2)`；执行账户 2 → 1 USDC，ERC-20 / Permit2 额度 1 → 0。
3. 设置页“执行账户”显示地址、余额 1 USDC、未授权与“紧急退出”按钮（余额非零即有暴露）。
4. 第一次点击失败：MetaMask 默认勾选 **Added protection**，把调用改写为 EIP-7702 type-4 交易——授权 Account 4 委托 MetaMask delegator `0x63c0c19a282a1b52b07dd5a65b58948a07dae32b`，并经 DelegationManager `0xdb9b…47db3` 的 `redeemDelegations` 间接调用 `emergencyExit`，附带“USDC 至少增加 0.9”的余额变化 caveat。交易 `0x9881ec612a4acea1ee5d0b165357c324ecd68c3e1454de1bce4b60406191fd32`（block 11919824）回退，gasUsed 208426 / gasLimit 601256，无事件；重放显示包装调用需要约 602k gas（`estimateGas` 602175），超过 MetaMask 设定的上限（再扣 7702 授权固有成本）。**执行回退但 7702 授权已生效**：控制者此后代码为 `0xef0100…63c0…e32b`（MetaMask 智能账户），nonce 1 → 3。直接调用不受影响（`estimateGas` 88104，`msg.sender` 仍是控制者）。
5. 取消勾选 Added protection 后重试：普通 EIP-1559 交易 `0xa01d0446e2ca7be9a2c86eb457e666f0ffb7858b7c84f7eecc35eca57b37f350`（block 11919850，success，控制者 → 执行账户，value 0，gasUsed 74698，费用约 0.000112 ETH）。事件：Permit2 `Lockdown(owner=0xcf7B…, USDC, spender)`、USDC `Approval(0xcf7B… → Permit2, 0)`、USDC `Transfer(0xcf7B… → 0xFe0F…, 1000000)`、账户 `EmergencyExit(controller, [USDC], [spender])`。
6. 回读：执行账户 USDC 0，控制者 USDC 18 → 19；ERC-20 allowance(account, Permit2) 0；Permit2 allowance 金额 0（expiration 不变，lockdown 只清金额）。路由返回 `pullableNow` 0、`limitedBy` `permit2Allowance`，设置页不再显示退出按钮。
7. 退出后再划转 1 USDC（operationId `0xa150b90ffaa3b0ce06b839c29c444dbe0629cc679534aa1d0247cd4754fb6b64`）→ `400 REJECTED`，`CAPACITY_EXCEEDED`（容量 0），未广播。

注意：本次退出前 1 USDC 授权已被第 2 步用完，所以第 7 步只证明“退出后无法划转”，未单独证明“lockdown 清掉了未用额度”（后者由 forge 与 controller #1 / #2 的模拟覆盖）。Web 的 `exitNote` 已加提示：MetaMask 显示 Added protection 时取消勾选再确认。

### 13.4 负向场景（Sepolia 只读模拟，2026-10-15）— 42/42 PASS，未广播

第一代的结果。第二代重跑为 46/46，见 §13.7。**本脚本只做 `eth_call` / 网关 / bundler 拒收验证，不把成功路径广播上链**；与 §13.2 / §13.8 的真钱包广播记录分开统计。

`SYNCNODE_URL=http://127.0.0.1:4100 npx tsx scripts/level2NegativeSepolia.ts`。每次运行生成全新 controller / 攻击者密钥（不打印、不注资），向运行中的 SyncNode 申请真实计划（`ACCOUNT_BATCH`，3 个 call），paymaster 签名用 `SPONSOR_PAYMASTER_SIGNER_KEY` 在本地生成（与网关签发的相同，脚本先核对其为链上 `verifyingSigner`）。三层：

- **链上**：对 Sepolia EntryPoint v0.7 `eth_call handleOps`，使用已部署的工厂 / 账户实现 / paymaster `0x4166…Cf98`。对照组（计划原样 + 两个签名）通过；B/AF `AA23 MissingRequiredPaymaster`；C/AG `AA23 WrongPaymaster`；截断 paymasterAndData `AA93`；stub paymaster 签名 `AA34`；过期 `AA32`；他人密钥、64 字节、早于 final paymasterData 的 controller 签名均 `AA24`；paymaster 签名后把金额改成 MAX 或换 spender（controller 重签）`AA34`；他人已部署账户作 sender（当前 nonce）`AA24`；直接调 `executeBatch` / `execute` → `NotEntryPoint`，他人调 `emergencyExit` → `NotController`。
- **网关**（`pm_getPaymasterStubData`）：对照组发 stub；金额 +1 / MAX / spender / expiration → `CALLDATA_MISMATCH:1`；换 token、重排 → `TARGET_MISMATCH:0`；少 / 多 call → `CALL_COUNT_MISMATCH`；非零 ETH → `ETH_VALUE_NOT_ALLOWED`；`emergencyExit` 经 EntryPoint → `UNSUPPORTED_EXECUTION_MODE`；乱码 → `UNDECODABLE_CALLDATA`；外部 paymaster `PAYMASTER_MISMATCH`；他人账户 `SENDER_MISMATCH`；其它工厂 `ACCOUNT_FACTORY_NOT_ALLOWED`；他人 factoryData `FACTORY_DATA_MISMATCH`；v0.6 EntryPoint / 字段 `ENTRYPOINT_UNSUPPORTED` / `ENTRYPOINT_FORMAT_UNSUPPORTED`；其它链 `CHAIN_MISMATCH`；无 / 未知 planId `PLAN_CONTEXT_REQUIRED` / `PLAN_NOT_FOUND`。
- **Bundler**：代理自行拒绝无 paymaster / 外部 paymaster（`PAYMASTER_REQUIRED`）、其它工厂（`ACCOUNT_FACTORY_NOT_ALLOWED`）、v0.6（`ENTRYPOINT_UNSUPPORTED`）；转发到真实 bundler 的两个操作（他人 controller 签名、paymaster 签名后改 MAX）被拒：`UserOperation reverted with reason: AA24 / AA34 signature error`。脚本只把 `handleOps` 模拟已回退的操作发给 bundler，因此不可能上链。

两次运行前后 paymaster deposit 均为 45592194758553532 wei，确认无广播。第一次运行 4 项 FAIL 均为脚本预期过粗（拒绝码比预期更具体；他人账户 nonce 已为 1 先触发 `AA25`），修正预期后 42/42。

`ERC2612_ENABLED` 已恢复为 `true`（2026-10-15，SyncNode 重启）：新 0 ETH EOA + USDC 的计划回到 `ERC2612`（无 `accountBatch`），Level 2 执行账户路由照常。之后要在 Sepolia 上用真钱包验证 Level 2，需再临时关闭 ERC-2612 或使用不支持 permit 的代币。

恢复后的真钱包核对（同日）：Account 4 `0xFe0F…aE50` 此时已是 7702 委托账户（MetaMask delegator `0x63c0…e32b`，在 `ERC2612_7702_DELEGATES` 中），计划为 `ERC2612`；MetaMask 1 次 `Permit` 签名（nonce 0，value 1 USDC，spender BoundedSpender）。relayer 交易 `0x930d4c913406bc82f6a1e77ce60f0cc1d973323626de2377627f37c586982a8d`（block 11919935，success，gasUsed 733965）：USDC `Approval(0xFe0F… → spender, 1000000)` 与 BoundedSpender 激活事件（source 2，1 USDC，expiration 1794653268 = 30 天）。回读：USDC allowance 1 USDC、permit nonce 0 → 1，SyncNode `source` `ERC20_ALLOWANCE`、`pullableNow` 1 USDC。证明 Sepolia USDC 对带 7702 代码的 owner 走 ERC-1271 验证 permit 能通过。

随后：relayer 划转 1 USDC（operationId `0x0f3d17af831d60276e8f699da23a7a9f05064e283495b6e6f6e1b18e6897d964`）→ `CONFIRMED`，交易 `0x8c82ea8c6846e049bd2479b005a1ef15c794eb156c2946ee5e5c0cbcef12b334`（block 11919955，gasUsed 300863）：USDC `Transfer(0xFe0F… → Treasury, 1000000)`；Account 4 USDC 19 → 18，Treasury 12.8 → 13.8，allowance 1 → 0。用户在设置页点“停止划转”（取消 Added protection）：普通 EIP-1559 交易 `0xea7e4d4b2afe7909947d424916ff8cebbf796bb137d5c1f63f784d851441eed0`（block 11919967，success，`setTokenDisabled(USDC, true)` → BoundedSpender，gasUsed 128154）。之后 SyncNode `tokenDisabled` true、`limitedBy` `tokenDisabled`；再划转 1 USDC（operationId `0xd19236c61e544c1e50794c792f8bf320c383c74098a97767299ab4685ba2d4c0`）→ `400 REJECTED`，**`TOKEN_DISABLED`**（不是额度不足），未广播。MetaMask 对“停止划转”同样默认勾选 Added protection，故提示改为在设置页每个自付 gas 操作下统一显示（`walletProtectionNote`）。

### 13.5 安全审查（人工，聚焦 Level 2，2026-10-15）

范围：`Controlled4337Account` / 工厂 / `SponsoredPlanPaymaster`，SyncNode paymaster 网关、预算账本、bundler 代理、预留回收、计划与激活判定，主后端代理路由。合约、调用比对、bundler 代理、回收（保持期 3600 s > 签名有效期 600 s）、激活判定（`UserOperationEvent` + paymaster 核对 + 确认数 + 回读）未发现问题。

| 级别 | 位置 | 问题 | 状态 |
| --- | --- | --- | --- |
| 高（生产） | `paymasterGate.ts` final；`SPONSOR_BUDGET_*` | 只要 owner 拿不到 ERC-2612（代币无 permit，或 owner 委托给白名单外的 7702 合约），服务器就选 `ACCOUNT_BATCH`。计划对任意 owner 免费创建，费率和 gas 上限由发送者决定，发送者可自己打包并把 beneficiary 填为自己：EntryPoint 按 min(maxFee, baseFee + priority) × (`preVerificationGas` 全额 + 实际执行 gas + 未用执行 gas 的 10% 罚金) 付款，超出真实成本的部分即从 deposit 套出，每个计划最多约 `SPONSOR_MAX_OP_COST_WEI`（0.01 ETH）。GLOBAL / POLICY 预算当时未设（= 不限）。 | **已修**：见下 |
| 低 | final 预留 | 知道 planId 的人可以用格式正确的 final 请求先占掉该计划唯一的预留（1 小时）。planId 为 UUID，Web 失败后自动换新计划。 | **已修**：计划令牌（§13.6） |
| 低 | `/calls-status` | 知道 planId（owner 公开）可伪报 status 600，把计划标为 `SECURITY_FAILURE`。同属单计划拒绝服务。 | **已修**：计划令牌（§13.6） |
| 低 | `/plan`、`/bundler` | 可替他人地址建计划耗光其 owner 配额；bundler 估算只按 IP 限流，消耗 bundler 额度。 | **已修**：owner + IP 限流；代理只为有计划的 sender 估算、只发送本后端签过的操作（§13.6） |
| 提示 | paymaster `verifyingSigner` | 不可轮换；签名密钥泄露 = 可按上面的方式抽空 deposit（用户资金仍需 controller 签名）。deposit 只保留小额并加余额告警。 | **已修**：`setVerifyingSigner` + 质押（§13.6），第二代已部署（§13.7） |
| 提示 | controller 签名 | MetaMask 只显示 `userOpHash`（盲签）；靠 paymaster 只签计划内调用兜底。 | — |

修复（高）：

- `resolveLevel2Settings`：`SPONSOR_BUDGET_GLOBAL_DAILY_WEI` 与 `SPONSOR_BUDGET_POLICY_DAILY_WEI` 为 Level 2 必填，缺任一项则关闭 `ACCOUNT_BATCH` 并在启动时警告。本地 `.env` 设为各 0.02 ETH / 天（约 10 次部署 + 激活）。
- 网关 final 阶段在预留前检查小费、`maxFeePerGas` 相对 base fee、`preVerificationGas`、gas 总量（§6）。默认值取自 Sepolia 实测：部署 + 激活操作 gas 上限合计 1,508,487（`preVerificationGas` 57,546），实际 1,213,053；Pimlico fast 报价 priority 1.21 gwei、base fee 17 wei。由于 EntryPoint 的价格是 min(maxFee, baseFee + priority)，剩余可套利空间约为“gas × 小费上限”，与正常 bundler 收入同量级，由日预算兜底。
- 测试：网关新增各上限的拒绝、边界（恰好 3× base fee + priority）、base fee 不可读、Sepolia 实测报价通过；配置新增预算缺失关闭。注入 bug（放宽两项上限）后对应用例失败。SyncNode 494 passed；负向脚本重跑 42/42（临时以进程环境 `ERC2612_ENABLED=false` 启动 SyncNode，`.env` 未改，跑完按正常配置重启）。

canary（真钱包走一次 final 阶段，确认 Pimlico 实时报价落在上限内）见 §13.8。

### 13.6 低危项与签名者轮换的修复（2026-10-16）

**计划令牌（单计划拒绝服务）**

- 签发 `ACCOUNT_BATCH` 计划时生成 32 字节随机 `planToken`，只返回给创建者一次；服务器只存它的哈希（`hashPlanToken`）。
- paymaster stub / final（`context.planToken`）和 `/calls-status` 必须带上它，否则 `PLAN_TOKEN_MISMATCH`。只知道公开的 planId，既拿不到 paymaster 签名，也不能伪报状态。
- 主后端校验并转发 `planToken`（`backend/src/routes/syncNodePermit2.ts`）。Web 把令牌存在计划进度里；旧版本存下的、没有令牌的进度会被丢弃。

**替别人建计划耗光配额**

- 主后端 `/plan`、`/activate` 的 owner 限流键改为“owner + 调用方 IP”（`permit2-<action>:owner:<owner>:ip:<ip>`）。owner 是公开的，只按 owner 计数时任何人都能刷光它；全局和按 IP 的限额不变。
- bundler 代理：`eth_estimateUserOperationGas` 只服务有可赞助计划的 sender（`NO_SPONSORABLE_PLAN`），`eth_sendUserOperation` 只转发带本后端有效 paymaster 签名的操作（`PAYMASTER_SIGNATURE_INVALID`），见 §7。

**签名者轮换**

- `SponsoredPlanPaymaster.setVerifyingSigner(newSigner)`：`onlyOwner`，发出 `VerifyingSignerChanged(previous, new)`，拒绝零地址。立即生效，包括旧密钥已签、尚未上链的操作。
- 代价：验证时读 storage，ERC-7562（STO-031）只允许已质押的 paymaster 这样做，否则 bundler 拒收。部署脚本因此强制 `addStake`，解质押延迟至少 1 天（ERC-7562 `MIN_UNSTAKE_DELAY`）。
- SyncNode 绑定校验要求：已质押、质押额 ≥ `SPONSOR_MIN_PAYMASTER_STAKE_WEI`（bundler 在该链的 `MIN_STAKE_VALUE`）、解质押延迟 ≥ 86400 s，且 `verifyingSigner` 等于 `SPONSOR_PAYMASTER_SIGNER_KEY` 的地址。绑定每 60 s 重读一次，所以签名者被轮换或质押被撤回后，后端会在一分钟内停签（`SPONSOR_UNAVAILABLE`），不会继续用旧密钥。
- 测试：forge 覆盖轮换、非 owner 拒绝、零地址、旧签名失效、部署脚本质押；SyncNode 覆盖未质押 / 质押不足 / 延迟不足时绑定失败、绑定缓存过期重读。

**轮换步骤**（owner = 部署者 `0xD480…dce7`；密钥只在 `.env` 里使用，不打印）

1. 如果怀疑签名密钥泄露，先用 owner 调 `withdrawTo` 取回大部分 deposit，减少可被套走的金额。
2. 离线生成新签名密钥，只记下它的地址。
3. owner 调 `setVerifyingSigner(新地址)`，确认 `VerifyingSignerChanged` 事件。此后旧密钥签的 paymasterData 全部失效（链上 `AA34`），未上链的操作由恢复任务在保持期后释放，不扣费。
4. 60 s 内 SyncNode 发现绑定不符，停止签发和签名。
5. 把 `.env` 的 `SPONSOR_PAYMASTER_SIGNER_KEY` 换成新密钥，重启 SyncNode。启动日志里的绑定校验通过后恢复赞助。
6. 如第 1 步取回了 deposit，再存回去。

第 3 到第 5 步之间赞助暂停，不会有用旧密钥签出的有效数据。顺序反过来（先换 `.env`）也只会让后端在链上改好之前暂停，同样安全。

**撤质押**：`unlockStake()`，等 1 天后 `withdrawStake(to)`。解锁后 bundler 立即视为未质押，绑定校验同时失败，赞助停止。

### 13.7 第二代部署（Sepolia，2026-10-16）

先从第一代 paymaster `0x4166…Cf98` 取回 deposit 0.045592194758553532 ETH（`withdrawTo` 部署者，tx `0x56669356cf787639fe70859bdf555f263bedd1b2d507c88350667aaa8036fb7f`，block 11921605），第一代随之停止赞助。然后 `npm run deploy:level2`（部署者 = owner `0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7`）：

| 项 | 值 |
| --- | --- |
| SponsoredPlanPaymaster | `0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC`（tx `0xaf2e4569266380c894d9a134e985d2c440fc2e218d3d578260e8f02ea6cd5096`，block 11921609，gas 6969931） |
| deposit 0.04 ETH | tx `0x5b39008a01a59eb7b2007ed7d966fc937289284c8573fbe42b8e0607fb730dd9`（block 11921610） |
| `addStake` 0.05 ETH，解质押延迟 86400 s | tx `0xc38ff02fa870c30989e8b1a00b509f921c4cf07130f23f6497eb855e2f7afff7`（block 11921611，`StakeLocked`） |
| Controlled4337AccountFactory | `0x26c0658c19803026Cac9f9125a93f3829F7F59a6`（tx `0x380dfc657d227ecc22a0ea0494cca77e78414400cea2f837b2c4f969160d6917`，block 11921612，gas 10234353） |
| Controlled4337Account 实现 | `0xf31608CB09f18fD20c6fC742e178CA2391A622C1`，clone codeHash `0xd1a107f9151bcff872509487cff7f8a1a2906d50eaa5d863b692ca78ff085d75` |
| verifyingSigner | `0x9464af7Ce2eAc8f699dbd05B8667d9eFCF7B99A7`（沿用，私钥只在 SyncNode `.env`） |
| `SPONSOR_POLICY_ID` | `sepolia-level2-v2`（第一代的计划不会在第二代下被赞助） |
| `SPONSOR_MIN_PAYMASTER_STAKE_WEI` | 0.05 ETH（Pimlico Sepolia 实测接受，§13.8） |

链上回读：签名者、deposit、质押额与延迟同上；账户实现锁定的 EntryPoint v0.7、paymaster、Permit2、工厂均正确。SyncNode 切到第二代后 `verifyLevel2Binding` 通过。Web 与主后端没有写死第一代地址。

**第二代负向场景（2026-10-16）— 46/46 PASS，只读模拟、未广播**。与 canary / 预检的广播成功分开记录。`scripts/level2NegativeSepolia.ts` 的两个已部署账户换成第二代的：`OTHER_CONTROLLERS_ACCOUNT` = 预检账户 `0x3beF…0d36`，`DEPLOYED_ACCOUNT` = canary 账户 `0x5D5c…1624`。第一代账户锁定的是旧 paymaster，会先以 `AA23 WrongPaymaster` 拒绝，测不到 controller 签名。运行方式同 §13.4（SyncNode 临时以进程环境 `ERC2612_ENABLED=false` 启动，跑完按 `.env` 重启）；block 11922177，计划 `7f9d42ff-a013-4c68-8b78-996ce1627d30`。

- 链上 15 项、网关原有 21 项、bundler 原有 5 项的结果与第一代一致。
- 比 §13.4 多出的 4 项：网关只给 planId 不给令牌、或给错令牌 → `PLAN_TOKEN_MISMATCH`（X3 / X4）；bundler 代理对没有可赞助计划的 sender 拒绝估算 → `NO_SPONSORABLE_PLAN`（EST）；stub 签名的操作在代理处被拒 → `PAYMASTER_SIGNATURE_INVALID`（D2）。
- 有变化的 1 项：paymaster 签名后改成 MAX 的操作（J/K），以前转发给真实 bundler 得到 `AA34`，现在代理自己就拒绝（`PAYMASTER_SIGNATURE_INVALID`），不再转发。转发到真实 bundler 的只剩“他人密钥的 controller 签名”（F1），被拒 `AA24`。
- 前后 paymaster deposit 均为 36324212410657246 wei，本次的执行账户 `0xB895…0aa2` 仍无代码，确认无广播。

### 13.8 预检与 canary（Sepolia，2026-10-16）— PASS

**预检**（`scripts/level2BundlerPreflight.ts`）：用一次性 controller 密钥（不打印、不注资）走与 Web 完全相同的路径：建计划 → stub → 估算 → final → controller 签名 → 发送。质押不足时 bundler 会以 `-32505` 返回它要求的最低质押额。结果 Pimlico 接受：

- final 用的实时报价：maxFee = priority = 1.21 gwei，最高成本 0.0018 ETH，均在上限内。
- tx `0x4929b99d7a0acbdad3c5ce702137aea6121dc551d3325a75577c46e4c5f27708`（block 11921654），userOpHash `0xabaab1b2c17729b1d83c91faafb2b6cbc1eb7f6e02c70f27b66c9ab3782c36dc`，执行账户 `0x3beF9AB76a2ea9f33aDB7553808a179541560d36`，nonce 0，success，gas 1,215,152，费用 0.00147 ETH（paymaster 付）。该账户不持有资产。

**canary**：MetaMask 控制者 4 `0xFe0FAcf605F9804e6aa24F29001b9C0831EcaE50`，第二代执行账户 `0x5D5cEb2df28ECcC36e64fb00238464e38C911624`（= `factory.getAddress(controller, 0)`，签名前未部署、余额 0）。SyncNode 以进程环境 `ERC2612_ENABLED=false` 临时运行。

1. **第一次（失败，未上链）**：计划 `a924eda8…`，controller 签了 userOpHash `0xc20526a4…329c730b0`。发送时 Pimlico 拒收：`maxFeePerGas must be at least 647453137 (current maxFeePerGas: 214396899)`。原因：Web 在签名前取价 0.214 gwei，签名约一分钟后 Pimlico 的最低要求已是 0.647 gwei。修复：取价乘 1.5、`FEE_TOO_LOW` 自动换计划重签（§7）。重试会复用 nonce 0，暴露了只按 nonce 对账的问题，修复为按 `userOpHash` 认账（§8）。旧计划没有记录哈希，等保持期到后由恢复任务释放：`EXPIRED`，预留 `RELEASED`，未扣费。
2. **重试（成功）**：计划 `3fd50c1e-7578-4849-a17d-ba9567f565b3`，本轮成功尝试内 1 次 `ControlledUserOperation` 签名（userOpHash `0xc184eec3e9b91492dac1baa97a9e51e34decf9eb9c84a0633d1ab7f47702ae37`）；整次 canary 因第 1 次费用过期共签了两次。tx `0x4bc20ddab137ab32e471d8d6945a49365673924f8890eb2214a9ba9b53426349`（block 11922121，success，bundler `0x4337045b9bc98b68963633ae96b34446a0c8f965`，bundle 只含这一个操作）。用户账户未发交易；UserOp gas 由 paymaster 支付。
   - `UserOperationEvent`：userOpHash 与签名的、与 SyncNode final 阶段记录的一致；sender = 执行账户，paymaster `0x1207…68dC`，nonce 0，success，actualGasUsed 1,215,126，actualGasCost 0.002205453674203362 ETH。
   - 签名费用：priority 1.814999973 gwei、maxFee 1.815000003 gwei（Pimlico `fast` 1.21 × 1.5）。上限：priority ≤ 3 gwei；maxFee ≤ base fee × 3 + priority（base fee 约 14 wei）；最高成本 0.00274 ETH ≤ 0.01 ETH。余量带来的额外花费约 0.0007 ETH。
   - 回读：账户代码为实现 `0xf316…22C1` 的 EIP-1167 clone；ERC-20 allowance(account, Permit2) = 1 USDC；Permit2 allowance(account, USDC, spender) = 1 USDC，expiration 2026-11-14T18:07:48Z。
   - SyncNode：计划 `CONSUMED`，授予 1000000；预留最高 0.00274 ETH，按实际 0.002205 ETH 结算（`SETTLED`）。paymaster deposit 0.03853 → 0.036324212410657246 ETH。
   - Web 显示“授权成功：激活已在链上确认，本次授予 1 USDC”。

canary 之后 SyncNode 不带 `ERC2612_ENABLED=false` 重启，`.env` 的 `true` 生效，ERC-2612 恢复。

## 14. 配置

SyncNode（`.env`，全部仅服务器）：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `BUNDLER_URL` | 空 | ERC-4337 v0.7 bundler（含 key）；只经 `/api/bundler` 访问 |
| `CONTROLLED_ACCOUNT_FACTORY` | 空 | `deploy:level2` 输出的工厂 |
| `SPONSOR_PAYMASTER_ADDRESS` | 空 | `deploy:level2` 输出的 paymaster |
| `SPONSOR_PAYMASTER_SIGNER_KEY` | 空 | paymaster `verifyingSigner` 的私钥；不记录日志、不发给客户端、不持有资金 |
| `SPONSOR_POLICY_ID` | 空 | 计划签发所用 policy（进入 planHash） |
| `SPONSOR_MIN_PAYMASTER_STAKE_WEI` | 空 | Level 2 必填（空或 0 = 关闭 `ACCOUNT_BATCH`）；bundler 在该链的 ERC-7562 `MIN_STAKE_VALUE`，绑定校验要求 paymaster 质押不低于它（§13.6）。用 `scripts/level2BundlerPreflight.ts` 确认 |
| `SPONSOR_PAYMASTER_VALIDITY_SECONDS` | `600` | final 签名有效期，≤ `SPONSOR_RESERVATION_HOLD_SECONDS` |
| `SPONSOR_PAYMASTER_VERIFICATION_GAS` | `60000` | 每个操作携带的 paymaster 验证 gas |
| `SPONSOR_BUDGET_GLOBAL_DAILY_WEI`、`SPONSOR_BUDGET_POLICY_DAILY_WEI` | 空 | Level 2 必填（空 = 关闭 `ACCOUNT_BATCH`）；每 UTC 日 wei |
| `SPONSOR_MAX_PRIORITY_FEE_WEI` | `3000000000` | 签名所允许的最高 `maxPriorityFeePerGas` |
| `SPONSOR_BASE_FEE_MULTIPLIER` | `3` | `maxFeePerGas` ≤ 最新 base fee × 此值 + 该操作 priority fee |
| `SPONSOR_MAX_PRE_VERIFICATION_GAS` | `200000` | `preVerificationGas` 上限（全额计费） |
| `SPONSOR_MAX_OP_GAS` | `2500000` | 全部 gas 上限之和 |
| `SPONSOR_BUDGET_OWNER_DAILY_WEI`、`SPONSOR_BUDGET_TOKEN_DAILY_WEI`、`SPONSOR_MAX_OP_COST_WEI`、`SPONSOR_MAX_STUBS_PER_PLAN`、`SPONSOR_RATE_PER_MINUTE`、`SPONSOR_RESERVATION_HOLD_SECONDS`、`SPONSOR_RECOVERY_INTERVAL_SECONDS` | 见 `.env.example` | 与 V2 相同 |

`CONTROLLED_ACCOUNT_FACTORY`、`SPONSOR_PAYMASTER_ADDRESS`、`SPONSOR_PAYMASTER_SIGNER_KEY`、`SPONSOR_POLICY_ID` 加上 `BUNDLER_URL`、`SPONSOR_MIN_PAYMASTER_STAKE_WEI` 和 GLOBAL / POLICY 日预算要么全设、要么四个 Level 2 变量全空；部分配置、或 `SPONSOR_PAYMASTER_VALIDITY_SECONDS` > `SPONSOR_RESERVATION_HOLD_SECONDS`，都会关闭 `ACCOUNT_BATCH` 并在启动时警告（`src/sponsored/level2Settings.ts`）。没有 bundler 时不签发计划，直接 `NO_SPONSORED_PATH`，避免用户看到披露后才在提交时失败。已退役、启动时报告并忽略：`PAYMASTER_URL`、`PAYMASTER_POLICY_ID`、`PAYMASTER_PROVIDER`、`PAYMASTER_7702_DELEGATES`、`PAYMASTER_4337_IMPLEMENTATIONS`、`SPONSOR_EXPECTED_PAYMASTER`。

部署（`deploy:level2`）读取：`SPONSOR_PAYMASTER_SIGNER_ADDRESS`（只要地址）、`SPONSOR_PAYMASTER_OWNER_ADDRESS`、`SPONSOR_PAYMASTER_DEPOSIT_WEI`、`SPONSOR_PAYMASTER_STAKE_WEI`（必须 > 0）、`SPONSOR_PAYMASTER_UNSTAKE_DELAY`（默认 1 天，不得更短），可选 `PERMIT2_ADDRESS`；输出 `SPONSOR_PAYMASTER_ADDRESS`、`CONTROLLED_ACCOUNT_FACTORY`、`CONTROLLED_ACCOUNT_IMPLEMENTATION`。

Web：`REACT_APP_SYNCNODE_DELEGATE_FLOW=true` + `REACT_APP_SYNCNODE_CONNECT_FLOW=permit2`。Web 不持有任何 paymaster / bundler / RPC key。

## 15. 已知限制

- **Level 2 用的是执行账户资产**：spender 从 executionAccount 划转，**不会**自动获得 MetaMask / controller 地址里的代币权限；用户须把代币转入执行账户（披露中显示地址与余额，不足时警告）。
- **设置页按两处查询授权**：钱包地址（EOA）的授权与停止划转 / 撤销照旧；Level 2 执行账户单独一节，只提供 `emergencyExit`（§13.3）。
- **紧急退出需 controller 付 gas**：只有 controller 自付的 `emergencyExit`（lockdown + approve(0) + 取回余额）；授权与后续 `pull` 不走这条路径。
- **MetaMask Added protection**：MetaMask 对“未知地址”默认提供的保护会把 `emergencyExit` 改写为 7702 委托执行，Sepolia 实测因 gas 上限不足回退，并把控制者升级为 MetaMask 智能账户（§13.3）。“停止划转”同样默认勾选。产品无法关闭该选项，只能在设置页每个自付 gas 的操作（紧急退出、停止划转、撤销、lockdown）下提示用户取消勾选（`walletProtectionNote`）。
- **Web 不 pin 账户代**：Web 校验计划内部一致（地址预测、codeHash、factoryData），但无法独立发现服务器协调替换工厂 / 实现 / paymaster；可增加可选的 Web 端 pin 配置。
- **“一次签名”仅限单次成功尝试**：final 已预留后，用户拒签、或 bundler `FEE_TOO_LOW`、或计划重建，都会换新计划并可能再次请求签名；不能承诺整个重试过程始终只签一次。旧计划预留在保持期（1 小时）后才释放，期间占用预算额度。
- **gas 价格余量多付**：取价乘 1.5 让每笔操作多付约 1/3 的小费（canary 约 0.0007 ETH），由 paymaster 承担，换来签名延迟内不被拒收。
- **残留代码**：`src/gas/erc4337.ts`、`src/client/executeApprovalPlan.ts`（旧 `ERC4337_PAYMASTER` 策略）与 `/api/permit2/plans/:id/calls-status`（仅 Native5792 需要）当前没有 Level 2 调用方。
- **没有 IP 预算作用域**：IP 只在主后端限流。
- **Web 连接时计划请求两次**：`AssetActivityProvider` 首次提交后改变子树元素类型，导致其下整棵树重新挂载一次；第一次的结果被丢弃，不影响用户，但每次连接多一次计划请求（全局问题，不属于 Level 2）。

## 16. 测试命令与当前结果

```powershell
# 合约（真实 EntryPoint v0.7）
cd packages/SyncNode_R2_Final; forge test            # 166 passed
# SyncNode（单元 + PGlite 集成）
npx vitest run; npx tsc --noEmit                     # 523 passed（37 个文件）
# Sepolia 负向（只读模拟，不广播；需运行中的 SyncNode）— 勿与广播 E2E 混计
npx tsx scripts/level2NegativeSepolia.ts             # 46/46 模拟 PASS（第二代 §13.7；第一代 42/42 §13.4）
# Sepolia bundler 预检（会广播一笔由 paymaster 付费的操作；需运行中的 SyncNode）
npx tsx scripts/level2BundlerPreflight.ts            # 第二代广播通过（§13.8）
# 主后端
cd backend; yarn test --testPathPattern=syncNode     # 46 passed（3 个文件）
# Web
cd apps/web; npx craco test --watchAll=false src/features/SyncNodePermit2 src/features/SyncNodeDelegate   # 268 passed（15 个文件）
```

正常授权 / 划转 / 紧急退出的真钱包广播记录见 §13.2、§13.3、§13.8；负向 46/46 仅为模拟。摘要已区分签名类型、gas 付款方、资产所属账户与验证范围；此次仅修订文档，保持 **VALIDATION PENDING**，无需全量重测。后续开工：审查范围清单 → 独立安全审查；同时制定监控指标与告警规则（§12）。
