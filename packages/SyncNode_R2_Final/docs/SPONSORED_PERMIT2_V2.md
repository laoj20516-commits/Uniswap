# Sponsored Permit2 — Approval Plan V2 实现文档

> **已被 [LEVEL2_DIRECT4337.md](LEVEL2_DIRECT4337.md) 取代（SUPERSEDED）。** 本文中的 EIP-5792
> `wallet_sendCalls`、ERC-7677 / Pimlico Paymaster、EntryPoint v0.6、Coinbase Smart Wallet、
> MetaMask 7702 decoder 与 `PAYMASTER_*` 配置均已退役。仍然有效的部分：plan 状态机、
> Postgres CAS 预算预留 / 释放、恢复与对账、planHash 与最终链上 AND 验证的思路——以
> LEVEL2_DIRECT4337.md 中的字段与门禁为准。

状态：**FINAL BASELINE 已落代码 / VALIDATION PENDING**。本文把《Sponsored Permit2 生产实现完整文档》及 V2 补充（controller / executionAccount 双主体、planHash、业务 calls 逐字节比较、MetaMask decoder 实测后冻结）逐条映射到代码，并如实标出哪些只经过单元 / 集成测试、哪些还需要真实钱包和真实链上验证。

部署决策（已确认）：

| 决策 | 选择 |
|---|---|
| Paymaster 签名方 | `pimlico_behind_gate`：Pimlico 的 verifying paymaster 签名，SyncNode 网关是唯一策略边界；不部署自有 Paymaster 合约 |
| 原子预留存储 | `postgres_cas`：plan 状态与预算计数在同一个 Postgres 事务里 compare-and-set（代替文档中的 Redis） |

## 1. 总流程

```text
浏览器 wallet_getCapabilities(account, [chainId])   ← 当前账户 + 当前链，0x0 合并
        │ atomic ∈ {supported, ready} 且 paymasterService.supported === true ?
        ├─ 否 → NO_SPONSORED_PATH（不回退 eth_sendTransaction，不让用户自付）
        ▼
主后端 POST /api/syncnode/permit2/plan  → SyncNode POST /api/permit2/plans
        │ 服务器选方法：PERMIT2 → ERC2612 → ACCOUNT_BATCH(V2) → 422 NO_SPONSORED_PATH
        ▼  ACCOUNT_BATCH：服务器生成 Canonical Approval Plan V2（ISSUED，planHash）
浏览器 wallet_sendCalls v2.0.0
        atomicRequired: true
        capabilities.paymasterService = { url: 主后端 /api/syncnode/permit2/paymaster,
                                          context: { planId, policyId, planHash }, optional: false }
        ▼
钱包 → pm_getPaymasterStubData（网关校验 → STUB_VALIDATED，强制 isFinal:false）
     → pm_getPaymasterData    （网关校验 → CAS 预留 plan + 预算 → Pimlico 签名 → PAYMASTER_DATA_ISSUED）
        ▼
钱包 / bundler → 计划的 EntryPoint（7702: v0.7；Coinbase Smart Wallet: v0.6）→ UserOperationEvent
        ▼
浏览器 wallet_getCallsStatus（严格解析）→ 上报 /calls-status（600 / 非原子 → SECURITY_FAILURE）
        ▼
SyncNode readActivationStatus：UserOperationEvent + 同一 receipt 的 AuthorizationActivated
        + 在 UserOperation 所在区块对 executionAccount 回读 ERC-20 / Permit2 / BoundedSpender
        → ONCHAIN_VERIFIED → 按实际 gas 结算 → CONSUMED（对外 CONFIRMED，即 ACTIVE）
```

## 2. 规范 → 实现对照

### 2.1 EIP-5792 能力探测与发送（Web）

| 规范 | 实现 |
|---|---|
| 运行时探测，不按钱包品牌分支 | `apps/web/src/features/SyncNodePermit2/syncNodeWalletCalls.ts`（能力解析，链条目覆盖 `0x0`）；`useSyncNodePermit2Authorization.ts` |
| 只有 atomic + paymasterService 才走赞助 | SyncNode `permitPlan.ts` `walletCanSendSponsoredBatch` / `selectSponsoredMethod`；否则 `422 NO_SPONSORED_PATH` |
| `wallet_sendCalls` v2.0.0、`atomicRequired: true`、`paymasterService.optional: false`、context 带 `{planId, policyId, planHash}` | `syncNodeSendCallsParams`（calls 只发 `{to, data}`，`kind` 不进钱包请求） |
| 只接受 V2 计划 | `syncNodePermit2Api.ts` `parseAccountBatch`：version 2、`controller === executionAccount === owner`、`EIP7702` + EntryPoint v0.7 或 `ERC4337` + EntryPoint v0.6、uint48 expiration、`expiresAt > createdAt`、每个 call `value === '0x0'` 且 kind 已知 |
| 发送前再比对计划 | `syncNodePermit2Executor.ts` `accountBatchMismatch`：本地按金额 / token / 现有 allowance 重建期望 calls，逐个比较 to / data / kind 和过期时间 |
| 错误码映射 | `SEND_CALLS_ERRORS` + `describeSyncNodeSendCallsError`（沿 `.cause` 链最多 8 层找已知码；viem 把未知码包成 `UnknownRpcError` code -1） |

EIP-5792 错误映射：

| 码 | 含义 | 结果 |
|---|---|---|
| 4001 | 用户拒绝 | rejected |
| 4100 | 未授权 | failed |
| 5700 | 不支持所需 capability（paymasterService） | noSponsoredPath |
| 5710 | 不支持该链 | failed |
| 5720 | 重复 id | failed |
| 5730 | 未知 bundle id（仅 getCallsStatus） | — |
| 5740 | batch 太大 | failed |
| 5750 | 用户拒绝账户升级 | rejected |
| 5760 | 不支持原子执行 | noSponsoredPath |
| -32602 | 参数无效 | failed |

### 2.2 Canonical Approval Plan V2（SyncNode）

| 字段 | 说明 |
|---|---|
| `version` | 固定 2 |
| `planId` / `policyId` / `chainId` | policyId = `PAYMASTER_POLICY_ID` |
| `controller` | 真正控制账户的身份（EIP-7702 下是 EOA 自己；ERC-4337 下是连接的智能账户地址本身，所有者由账户合约校验） |
| `executionAccount` | `userOp.sender`，ERC-20 / Permit2 / BoundedSpender 调用者，也是所有 allowance 的 owner |
| `accountFamily` / `accountImplementation` | `EIP7702` + 委托实现（MetaMask EIP7702StatelessDeleGator），或 `ERC4337` + 账户实现（Coinbase Smart Wallet v1 `0x000100abaad02f1cfC8Bbe32bD5a564817339E72`） |
| `entryPoint` | 由实现的 decoder 决定：7702 DeleGator → v0.7 `0x0000000071727De22E5E9d8BAf0edAc6f37da032`；Coinbase Smart Wallet → v0.6 `0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789` |
| `token` / `permit2` / `spender` / `amount` / `expiration` | exact allowance：`amount < uint160.max`，MAX 被拒绝 |
| `createdAt` / `expiresAt` | 链上时间，TTL = `PERMIT_PLAN_TTL_SECONDS` |
| `calls[]` | 有序 `{to, value=0, data, kind}`，kind ∈ `ERC20_APPROVE_PERMIT2` / `PERMIT2_APPROVE` / `ACTIVATE` |
| `planHash` | `keccak256(abi.encode("SyncNode.SponsoredApprovalPlan", 以上全部字段, calls))` |

- 代码：`src/sponsored/plan.ts`（`buildSponsoredCalls`、`computePlanHash`、`SponsoredPlanTerms`），`src/onboarding/permitPlan.ts`（`createPermitPlan`、`sponsoredTermsOf`）。
- 存储：`permit_plans` 新列（`policy_id`、`execution_account`、`account_family`、`account_implementation`、`sponsor_calls`、`plan_hash`、`sponsor_*`），CHECK 约束 `permit_plans_sponsor_check` 保证 V2 计划字段齐全、状态合法、method 必须是 `ACCOUNT_BATCH`（`src/db/schema.sql`、`src/db/permitPlanStore.ts`）。
- 不可变：只有 `sponsor_*` 状态列会变；服务器每次使用前重新计算 planHash，不一致直接 `SECURITY_FAILURE`，从不信任客户端带来的 planHash（客户端值仅用于比对）。
- 账户绑定：`planAccount`（`src/sponsored/accounts.ts`），只用链上代码 + 钱包报告的 `atomic`，不看钱包品牌：
  - 已委托（7702 designator）到已注册实现 → `EIP7702` + 该实现；
  - 代码是 Coinbase 工厂的 ERC-1967 最小代理，且实现槽指向已注册的 ERC-4337 实现 → `ERC4337` + 该实现（已部署的 Coinbase Smart Wallet）；
  - 无代码 + `atomic: "supported"` + 恰好一个带工厂的已注册 ERC-4337 实现 → `ERC4337`（未部署的 Coinbase Smart Wallet，由 UserOperation 的 `initCode` 部署）；
  - 无代码 + `atomic: "ready"`（钱包会升级 EOA）且恰好一个已注册 7702 实现 → `EIP7702`；
  - 其他（委托给别的实现、代理指向别的实现、其它合约账户、注册多个候选）→ 不发 V2 计划，`NO_SPONSORED_PATH`。
- ERC-4337 账户永远不提供 EIP-2612 路径（中继不校验 ERC-1271 / ERC-6492 签名），即使代币支持 permit 也走 `ACCOUNT_BATCH`。

### 2.3 Paymaster 网关（`POST /api/paymaster`，`src/sponsored/paymasterGate.ts`）

只服务 `pm_getPaymasterStubData` / `pm_getPaymasterData`；其它方法 `-32601 METHOD_NOT_ALLOWED`。所有拒绝都是 `-32602`，`error.data.reason` 为下列代码（`error.message` 以同一代码开头），且在调用上游前返回；Provider URL / key 不会出现在任何响应或日志中。

校验顺序（stub 和 final 相同）：

1. `params = [userOp, entryPoint, chainIdHex, context]`，chainId 必须是配置链 → `CHAIN_MISMATCH`
2. EntryPoint 必须是已注册 decoder 用到的版本（当前 v0.7 / v0.6）→ `ENTRYPOINT_UNSUPPORTED`
3. `parseUserOperation(userOp, version)`（`src/sponsored/userOperation.ts`）按 EntryPoint 版本解析：v0.7 打包字段（`factory` / `factoryData`、`eip7702Auth`），带 `initCode` / `paymasterAndData` / `authorization` → `ENTRYPOINT_FORMAT_UNSUPPORTED`；v0.6 必须有 `initCode`（`factory` 20 字节 ++ `factoryData`，非空但短于 20 字节 → `MALFORMED_USER_OPERATION`），带 v0.7 字段 / `eip7702Auth` / `authorization` → `ENTRYPOINT_FORMAT_UNSUPPORTED`
4. `context.planId`（uuid）必填 → `PLAN_CONTEXT_REQUIRED`
5. 每个 sender 每分钟限流 → `RATE_LIMITED`
6. 加载计划 → `PLAN_NOT_FOUND` / `PLAN_NOT_SPONSORABLE`
7. 重新计算 planHash；存储被篡改 → `PLAN_HASH_MISMATCH` 并置 `SECURITY_FAILURE`；context.planHash 不符 → `PLAN_HASH_MISMATCH`
8. policy / chain / entryPoint 与计划一致（7702 计划拿到 v0.6 操作、Coinbase 计划拿到 v0.7 操作都会被拒）→ `POLICY_MISMATCH` / `CHAIN_MISMATCH` / `ENTRYPOINT_UNSUPPORTED`
9. 状态必须 `ISSUED | STUB_VALIDATED` → `PLAN_STATE:<state>`
10. 链上时间未过期 → `PLAN_EXPIRED`（并置 `EXPIRED`）
11. `userOp.sender == plan.executionAccount` → `SENDER_MISMATCH`
12. 所有权验证（fail closed，`OwnershipVerifierRegistry` 按 family + 实现查找；没有对应验证器 → `CONTROLLER_MISMATCH`）：
    - EIP-7702：`sender == controller`；当前代码正好是该实现的 designator，或 `eip7702Auth` 指向该实现且 chainId 等于本链（0 被拒）→ `CONTROLLER_MISMATCH` / `ACCOUNT_IMPLEMENTATION_MISMATCH`；带工厂部署 → `ACCOUNT_FACTORY_NOT_ALLOWED`
    - Coinbase Smart Wallet（`coinbaseSmartWalletOwnershipVerifier`）：`sender == controller`；不允许 `eip7702Auth`；
      - 已部署：不允许再次部署（`ACCOUNT_FACTORY_NOT_ALLOWED`），代码必须是 Solady ERC-1967 最小代理，实现槽 == 计划实现 → `ACCOUNT_IMPLEMENTATION_MISMATCH`；
      - 未部署：必须带部署（否则 `ACCOUNT_IMPLEMENTATION_MISMATCH`），工厂必须是 `0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a`（`ACCOUNT_FACTORY_NOT_ALLOWED`），`factoryData` 必须解码为 `createAccount(owners, nonce)` 且 owners 非空，工厂 `getAddress(owners, nonce) == sender`（`FACTORY_DATA_MISMATCH`），工厂 `implementation() ==` 计划实现（`ACCOUNT_IMPLEMENTATION_MISMATCH`）。部署出的账户由 `owners` 控制，sender 由这些 owners 唯一决定，因此连接的地址就是钱包所有者的账户。
13. Decoder registry 按 `(family, implementation, chainId)` 解码 callData；无 decoder → `UNSUPPORTED_ACCOUNT_IMPLEMENTATION`；不是该实现接受的入口 → `UNDECODABLE_CALLDATA`；ERC-7579 非默认模式（try、delegatecall、mode payload）→ `UNSUPPORTED_EXECUTION_MODE`。Coinbase Smart Wallet 只接受 `execute(address,uint256,bytes)` / `executeBatch((address,uint256,bytes)[])`，`executeWithoutChainIdValidation` 等其它入口 → `UNDECODABLE_CALLDATA`
14. Canonical Business Execution Equality（`src/sponsored/callsEquality.ts` `compareCanonicalCalls`）：`CALL_COUNT_MISMATCH` / `TARGET_MISMATCH:i` / `ETH_VALUE_NOT_ALLOWED` / `CALLDATA_MISMATCH:i`。只比较业务 calls；nonce、签名、gas、费用、paymaster 字段允许变化。

Stub 阶段：`markStubValidated`（每计划最多 `SPONSOR_MAX_STUBS_PER_PLAN` 次 → `STUB_LIMIT`）→ 预算预检（`BUDGET_EXCEEDED:<SCOPE>`）→ 转发上游，上游 context 由服务器决定（Pimlico `{ sponsorshipPolicyId }` / Alchemy `{ policyId }`），**响应强制 `isFinal: false`**，保证一定进入第二阶段。上游不可达 → `-32603 PAYMASTER_UNAVAILABLE`（不含 URL）。

Final 阶段：
- 必须带 gas 限额与 `maxFeePerGas` → `GAS_FIELDS_REQUIRED`；最大成本 > `SPONSOR_MAX_OP_COST_WEI` → `OP_COST_TOO_HIGH`。最大成本按 EntryPoint 版本计算：v0.7 = (preVerification + verification + call + paymasterVerification + paymasterPostOp) × maxFeePerGas（paymaster 限额缺省按 150k）；v0.6 = (preVerification + 3 × verification + call) × maxFeePerGas（v0.6 的 paymaster 共用 verificationGasLimit，postOp 最多再用两倍）。
- `ledger.reserve`：**一个事务**内 `ISSUED|STUB_VALIDATED → RESERVED`（记录 userOp nonce 和最大成本）并给 GLOBAL / POLICY / OWNER / TOKEN 四个预算行加 reserved；任一超限整体回滚 → `BUDGET_EXCEEDED:<SCOPE>`；并发 final 只有一个能 CAS 成功，其余 `PLAN_STATE`（重放拒绝）。
- 上游失败（不可达、HTTP ≠ 200、JSON-RPC 错误、返回的 paymaster 不是 `SPONSOR_EXPECTED_PAYMASTER`）→ 释放预留（计数归零，状态 `RELEASED`）并返回 `-32603 PAYMASTER_SIGNING_FAILED`。
- 成功 → `RESERVED → PAYMASTER_DATA_ISSUED`（记录 paymaster）；如果这一步 CAS 失败（期间被关闭），同样释放并拒绝。同一计划永远不会签第二次。

### 2.4 状态机（14 态）

```text
ISSUED ──stub──▶ STUB_VALIDATED ──final(CAS+预算)──▶ RESERVED ──Pimlico 签名──▶ PAYMASTER_DATA_ISSUED
                                                        │ 上游失败                    │
                                                        ▼                            ▼
                                                     RELEASED            SUBMITTED（有 event，确认数不足）
                                                                                     ▼
                                                                         CONFIRMED（确认数足够）
                                                                                     ▼ 回读通过
                                                                         ONCHAIN_VERIFIED ──结算──▶ CONSUMED
失败终态：EXPIRED（过期未用 / 预留超时）、REVERTED（UserOp revert，按实际 gas 计费）、
         VERIFICATION_FAILED（回读不符，按实际 gas 计费）、SECURITY_FAILURE（planHash 篡改 / 钱包报告 600 或非原子）、
         RELEASED（上游签名失败 / nonce 被其它 paymaster 的操作用掉，不计费）
FAILED：保留在枚举与 CHECK 中，当前没有写入方。
```

所有迁移都是 `UPDATE … WHERE sponsor_status IN (...)` 的 CAS（`src/db/sponsorLedger.ts` `PostgresSponsorLedger`）。

### 2.5 预算

- 作用域：GLOBAL `*`、POLICY `policyId`、OWNER `controller`、TOKEN `token`；UTC 日窗口；`limit = null` 表示不限但照常计数（`src/sponsored/ledger.ts`）。
- 表：`sponsor_budget_counters(reserved_wei, spent_wei)`、`sponsor_reservations(status OPEN/RELEASED/SETTLED)`。
- `release`：reserved 退回，不计 spent；`settle`：reserved 换成 EntryPoint 实际收取的 `actualGasCost`。两者各自幂等，计划状态迁移和预留关闭分别生效、同一事务。
- 预算行固定顺序加锁，避免死锁。

### 2.6 `wallet_getCallsStatus` 与 ACTIVE 判定

Web 严格解析（`parseSyncNodeCallsStatus`）：

| 钱包返回 | 结果 |
|---|---|
| v1 `CONFIRMED` 字符串 | unverified（不当作成功） |
| < 200、≥ 700、非整数 | pending |
| 2xx 且 `atomic !== true` | failed（附报告） |
| 2xx 缺 receipts / 无法解析 | unverified |
| 2xx、atomic、全部 receipt `status 0x1` | success（仍需服务器链上判定） |
| 2xx 有 receipt 非 0x1 | failed（reverted） |
| 3xx | pending |
| 4xx / 5xx / 6xx | failed（附报告） |

有报告的非 pending 结果经主后端 `POST /api/syncnode/permit2/calls-status` → SyncNode `POST /api/permit2/plans/:id/calls-status`（`reportWalletCallsStatus`）。**600 或 2xx 非原子 → `SECURITY_FAILURE`，之后链上出现什么都不会 ACTIVE**；其它报告只是提示。

服务器 ACTIVE 判定（`readSponsoredStatus` + `verifySponsoredActivation`）：

```text
planHash 重新计算一致
AND 计划 EntryPoint（v0.7 / v0.6，事件签名相同）的 UserOperationEvent(sender = executionAccount, nonce = 预留的 nonce)
AND event.paymaster == 预留时记录的 paymaster（否则 RELEASED，不计费）
AND event.success（否则 REVERTED，按实际 gas 计费）
AND 确认数 ≥ PERMIT_PLAN_CONFIRMATIONS
AND 同一 receipt 中 AuthorizationActivated(executionAccount, token, PERMIT2, amount, expiration)
AND 在该区块：ERC20.allowance(executionAccount, Permit2) ≥ amount
AND Permit2.allowance(executionAccount, token, spender) == (amount, expiration)
AND BoundedSpender(executionAccount, token)：source = PERMIT2、未 disabled、lifetimeBudget 冻结且剩余 ≥ granted
→ ONCHAIN_VERIFIED → settle(actualGasCost) → CONSUMED（对外 CONFIRMED）
```

calls 与计划一致由网关在出资前保证（UserOperation hash 覆盖 callData，签名后不可改）。

### 2.7 重启恢复（`src/sponsored/recovery.ts`）

循环间隔 `SPONSOR_RECOVERY_INTERVAL_SECONDS`，也可 `POST /api/permit2/sponsor/recover`（internal）手动触发。对每个 OPEN 预留：

- 有该 nonce 的 `UserOperationEvent`：
  - 计划仍是 `RESERVED`（签名后崩溃）→ event 的 paymaster 是我们的则补记 `PAYMASTER_DATA_ISSUED`，否则 `RELEASED`；
  - 在途状态 → 走正常 `readActivationStatus` 结算；
  - 已是终态（如 `SECURITY_FAILURE`）→ 只按实际 gas 结算，不改状态。
- 没有 event：在 `SPONSOR_RESERVATION_HOLD_SECONDS` 内保持 OPEN；超时 → `EXPIRED` 并释放。
- **从不只因账户 nonce 变化就释放**。
- 单个预留出错只记日志（`sponsor-recovery-error`），预留保持 OPEN。

### 2.8 披露文案（§28）

`syncNodePermit2Copy.ts` `accountBatch.sponsoredDisclosure(amount, expiration)`，在 `SyncNodePermit2AuthorizationModal` 中 `plan.accountBatch` 存在时显示；中文为规范 §28 原文，英文为等价翻译。

## 3. MetaMask 状态

```text
MetaMask Account Decoder     IMPLEMENTED BASELINE + REAL USEROP VALIDATION PENDING
```

- 实现：`metaMaskEip7702Decoder`（`src/sponsored/accounts.ts`），只认 EIP7702StatelessDeleGator `0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B` 的 ERC-7579 `execute(bytes32 mode, bytes)`，callType single / batch、execType 默认（revert）、其余 mode 字节为 0。
- 依据：delegation-framework 源码与 ABI；**尚未用真实 Sepolia MetaMask UserOperation 样本核对**。核对方式：设置 `SPONSOR_LOG_USEROP_SAMPLES=true`，在测试网走一次真实钱包流程，比对日志里的 `callData` / `eip7702Auth` / `sender`；确认后再在本表把状态改为 FROZEN。
- 未知实现一律 fail closed；`PAYMASTER_7702_DELEGATES` 中没有 decoder 的地址启动时告警且永不赞助。
- MetaMask 默认 7702 路径是否给当前账户 + 链报告 `paymasterService`：**必须运行时探测，不能假定**。Sepolia 实测（2026-10）：MetaMask 只报告 `atomic`，不报告 `paymasterService` → `NO_SPONSORED_PATH`（符合设计，不回退自付）。其它 ERC-4337 合约账户（MetaMask Smart Accounts Kit 等）没有绑定所有权验证器，`planAccount` 返回 null → `NO_SPONSORED_PATH`。

## 3a. Coinbase Smart Wallet 状态

```text
Coinbase Smart Wallet Decoder       IMPLEMENTED BASELINE + REAL USEROP VALIDATION PENDING
Coinbase Ownership Verifier         IMPLEMENTED（factory getAddress / ERC-1967 实现槽，fail closed）
```

- 合约（各链同址，Sepolia 已核对代码）：工厂 `CoinbaseSmartWalletFactory` `0x0BA5ED0c6AA8c49038F819E587E2633c4A9F428a`，实现 v1 `0x000100abaad02f1cfC8Bbe32bD5a564817339E72`，EntryPoint v0.6 `0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789`；已部署账户代码 = Solady ERC-1967 最小代理运行时（`SOLADY_ERC1967_PROXY_RUNTIME`）。
- 实现：`coinbaseSmartWalletDecoder` + `coinbaseSmartWalletOwnershipVerifier`（`src/sponsored/accounts.ts`），链上读取在 `src/onboarding/permitPlanChain.ts`（`erc1967Implementation`、`coinbaseSmartWalletAddress`、`coinbaseFactoryImplementation`）。
- 启用：`PAYMASTER_4337_IMPLEMENTATIONS=0x000100abaad02f1cfC8Bbe32bD5a564817339E72`，配合 `PAYMASTER_URL` / `PAYMASTER_POLICY_ID`；Pimlico 支持 EntryPoint v0.6。
- 待实测：
  - 未部署账户时钱包报告的 `atomic` 状态（规划规则假定 `"supported"`；若报告 `"ready"` 会被当成 7702 EOA，网关随后以 `ENTRYPOINT_UNSUPPORTED` 拒绝）；
  - 钱包从哪里调用 `paymasterService.url`：浏览器端调用时本地 `http://localhost` 可用（主后端对该路由开放 CORS），由 Coinbase 服务器调用则需要公网可达的 URL；
  - 真实 UserOperation 的 `initCode` / `callData` 与 decoder 一致（`SPONSOR_LOG_USEROP_SAMPLES=true` 采样后冻结）。

## 4. Sepolia E2E 矩阵（A–S）

“单测”= 已有自动化测试（SyncNode vitest / Web jest / 后端 jest）；“真钱包”= 需要在 Sepolia 用真实 MetaMask 跑。当前**全部真钱包项均为 PENDING**。

| # | 场景 | 期望 | 自动化覆盖 | 真钱包 |
|---|---|---|---|---|
| A | MetaMask 新 EOA，atomic=ready，接受升级 | 仅 paymasterService=true 时走赞助；网关接受指向本实现的 `eip7702Auth` | `paymasterGate.test.ts`（eip7702Auth 升级）、`sponsoredPlan.test.ts`（planAccount 无代码 EOA） | PENDING |
| B | 已升级账户，atomic=supported | 同上 | `paymasterGate.test.ts`（designator 账户）、`permitPlan.test.ts` | PENDING |
| C | paymasterService 缺失 / false | `NO_SPONSORED_PATH` | `permitPlan.test.ts`（NO_SPONSORED_PATH）、Web hook 测试 | PENDING |
| D | 拒绝升级 | 5750 → rejected，无 calls | `syncNodeWalletCalls.test.ts`（错误映射） | PENDING |
| E | 不支持原子 | 5760 / `NO_SPONSORED_PATH` | `syncNodeWalletCalls.test.ts`、`useSyncNodePermit2Authorization.test.ts`（5700） | PENDING |
| F | 篡改金额 | 拒绝 | `paymasterGate.test.ts`（CALLDATA_MISMATCH）、`sponsoredPlan.test.ts`（16 个字段都改变 planHash） | PENDING |
| G | MAX 授权 | 拒绝 | `paymasterGate.test.ts`（CALLDATA_MISMATCH:1）、`sponsoredPlan.test.ts`（MAX 不建计划） | PENDING |
| H | 换 spender / token / expiration | 拒绝 | `paymasterGate.test.ts`（TARGET / CALLDATA mismatch；存储篡改 → PLAN_HASH_MISMATCH + SECURITY_FAILURE） | PENDING |
| I | calls 重排 | 拒绝 | `paymasterGate.test.ts`（TARGET_MISMATCH:1） | PENDING |
| J | 多 / 少 call | 拒绝 | `paymasterGate.test.ts`（CALL_COUNT_MISMATCH） | PENDING |
| K | 非零 ETH | 拒绝 | `paymasterGate.test.ts`（ETH_VALUE_NOT_ALLOWED） | PENDING |
| L | controller 不符 | 拒绝 | `paymasterGate.test.ts`（SENDER_MISMATCH）、`sponsoredPlan.test.ts`（CONTROLLER_MISMATCH；无验证器的 family fail closed） | PENDING |
| M | 不支持的账户实现 | 拒绝 | `paymasterGate.test.ts`（ACCOUNT_IMPLEMENTATION_MISMATCH、UNDECODABLE_CALLDATA）、`sponsoredPlan.test.ts` | PENDING |
| N | 并发 final | 只有一个预留成功 | `paymasterGate.test.ts`、`sponsorLedger.integration.test.ts`（PGlite 并发 CAS） | PENDING |
| O | 错误 EntryPoint | 拒绝 | `paymasterGate.test.ts`（7702 计划用 v0.6、Coinbase 计划用 v0.7、未注册 EntryPoint → ENTRYPOINT_UNSUPPORTED / ENTRYPOINT_FORMAT_UNSUPPORTED） | PENDING |
| P | status=600 | `SECURITY_FAILURE` | `permitPlan.test.ts`（reportWalletCallsStatus）、`syncNodeWalletCalls.test.ts`、后端 calls-status 集成测试 | PENDING |
| Q | 200 但回读不符 | `VERIFICATION_FAILED` | `permitPlan.test.ts`（6 种回读 + 4 种 receipt 不符） | PENDING |
| R | RESERVED 时重启 | 恢复循环处理 | `sponsorRecovery.test.ts` | PENDING |
| S | 预留后 Paymaster 签名失败 | 释放预留 | `paymasterGate.test.ts`（不可达 / HTTP 500 / JSON-RPC 错误 / 意外 paymaster → RELEASED、计数归零） | PENDING |
| T | Coinbase Smart Wallet 未部署，atomic=supported | ERC4337 / v0.6 计划；`initCode` 经工厂部署到 sender | `permitPlan.test.ts`（规划）、`paymasterGate.test.ts`（v0.6 stub / final 成本）、`sponsoredPlan.test.ts`（工厂 / createAccount / getAddress / 实现校验） | PENDING |
| U | Coinbase Smart Wallet 已部署 | ERC4337 / v0.6；实现槽 = 计划实现，不允许再次部署 | 同上（代理代码、实现槽被改、重复部署） | PENDING |
| V | 智能账户 + 支持 EIP-2612 的代币 | 仍走 ACCOUNT_BATCH，不提供 EIP-2612 | `permitPlan.test.ts` | PENDING |

回归验证：对 `compareCanonicalCalls`、预留 CAS、恢复保持窗口、Web 原子检查、执行器 kind 检查、Coinbase `getAddress == sender` 校验、ERC-4337 账户屏蔽 EIP-2612 分别注入 bug，对应测试均失败；恢复后全部通过。

## 5. Release Gate

图例：✅ 已实现且有自动化测试；⏳ 待真实钱包 / 真实链验证；➖ 因部署决策不适用（附替代项）。

```text
EIP-5792
  ✅ capability probe（atomic + paymasterService，按链合并 0x0，不按品牌）
  ⏳ MetaMask fresh EOA capability 实测记录（atomic.status / paymasterService.supported / 0x0）
  ⏳ MetaMask 已升级账户 capability 实测记录
  ⏳ paymasterService 在使用处确有报告

EntryPoint
  ✅ 计划绑定实现对应的 EntryPoint（7702 → v0.7，Coinbase Smart Wallet → v0.6），网关只接受计划的那个，格式不符拒绝
  ✅ UserOperation v0.7 / v0.6 解析（v0.6 initCode 拆分、成本公式）
  ⏳ Pimlico bundler / paymaster 在 v0.7 与 v0.6 上的实际数据格式（Sepolia 实测）

Paymaster（pimlico_behind_gate）
  ➖ 自有 Paymaster 合约部署 / PaymasterSigner digest / paymasterData 布局
     → 替代：Pimlico verifying paymaster；网关是策略边界；SPONSOR_EXPECTED_PAYMASTER 绑定其地址
  ⏳ 配置 SPONSOR_EXPECTED_PAYMASTER 为 Pimlico Sepolia paymaster 地址并实测
  ✅ Stub 校验完整（强制 isFinal:false）
  ✅ Final 校验完整（预留后才请求签名，失败释放）

账户
  ✅ 账户实现检测（planAccount：designator / ERC-1967 代理实现槽 / 无代码 + atomic 状态）
  ⏳ MetaMask decoder 基于真实 calldata 冻结
  ⏳ Coinbase Smart Wallet decoder 基于真实 initCode / calldata 冻结
  ✅ ownership / controller 验证（EIP-7702；Coinbase Smart Wallet 已部署 / 未部署，fail closed）

Canonical Plan
  ✅ 逐字节一致；MAX / token / spender / amount / expiration / 重排 / 多少 call / 非零 ETH 全部拒绝

预留与预算（postgres_cas，代替 Redis）
  ✅ 原子预留（plan + 预算同一事务 CAS）
  ✅ 重放拒绝（同一计划只签一次）
  ✅ 预算预留、结算、释放

状态
  ✅ wallet_getCallsStatus = 200 / atomic = true / receipts status = 1 严格解析
  ✅ ERC-20 / Permit2 / BoundedSpender 回读（executionAccount，UserOp 所在区块）
  ✅ lifetimeBudget 校验
  ✅ 重启恢复；✅ 丢失的 UserOperation（保持窗口后释放）
  ⏳ 独立安全审查
```

全部 ⏳ 通过后才可标记 **PRODUCTION READY**。当前：

```text
Canonical Approval Plan V2          FROZEN（已落代码）
Controller / ExecutionAccount       FROZEN（已落代码）
Canonical planHash                  FROZEN（已落代码）
Business calls exact equality       FROZEN
Whole UserOp byte equality          NOT REQUIRED
MetaMask Capability Shape           VALIDATION PENDING
MetaMask Real UserOp Decoder        VALIDATION PENDING
Coinbase Smart Wallet Capability    VALIDATION PENDING
Coinbase Real UserOp Decoder        VALIDATION PENDING
Real Paymaster Binding (Pimlico)    VALIDATION PENDING
Sepolia Real-wallet E2E             PENDING
Independent Security Review         PENDING
Release Status                      VALIDATION PENDING
```

下一步：Pimlico 绑定（`SPONSOR_EXPECTED_PAYMASTER`）→ MetaMask 真实 UserOp 采样 → Sepolia 真钱包 A–S → Release Candidate。任何链上广播前需单独确认。

## 6. 与规范的偏差 / 已知限制

- **没有 IP 预算作用域**：IP 维度只在主后端做速率限制（`FixedWindowLimiter`），预算按 GLOBAL / POLICY / OWNER / TOKEN。
- **撤销批次不赞助**：网关只赞助 V2 授权计划；`停止划转` / `撤销` 仍由所有者自付（账户抽屉中的按钮）。
- **`SPONSOR_RESERVATION_HOLD_SECONDS` 必须 ≥ Pimlico paymaster 签名有效期**：否则可能先释放预留、操作随后又上链；恢复循环会按实际 gas 补记终态计划，但预算短时间内会少算。
- **旧 ACCOUNT_BATCH 计划（V2 之前）** 查询返回 `410 PLAN_EXPIRED`，需要重新开始。
- **只支持两类账户**：EIP-7702（MetaMask DeleGator，v0.7）与 ERC-4337 Coinbase Smart Wallet v1（v0.6）；Web 只接受这两种 family + EntryPoint 组合。其它 ERC-4337 账户在绑定 decoder 与所有权验证器之前没有赞助路径。
- **EIP-5792 v1 的 `CONFIRMED` 字符串**按 unverified 处理，不当作成功。
- **同一计划的 final 重试被拒绝**（`PLAN_STATE:PAYMASTER_DATA_ISSUED`）：钱包需要新计划。
- **`POST /api/onboarding/approval-plan` 的 `ERC4337_PAYMASTER` 策略**仍会对智能账户返回，但 `/api/paymaster` 只赞助 V2 计划的 UserOperation（`context.planId`），因此经本网关的这条路径不再获得赞助；`npm run e2e:sepolia:aa`（Coinbase Smart Wallet，EntryPoint v0.6）不创建 V2 计划，也不能通过本网关。Coinbase Smart Wallet 现在应通过 `POST /api/permit2/plans` 的 V2 `ACCOUNT_BATCH` 获得赞助；旧路径需要退役或改为 V2 计划后再使用。
- **`FAILED` 状态**目前没有写入方，保留以兼容 CHECK 约束。

## 7. 配置

| 变量 | 默认 | 说明 |
|---|---|---|
| `PAYMASTER_URL` | 空 | ERC-7677 Provider（含 key，仅服务器）。空 = 无 ACCOUNT_BATCH |
| `PAYMASTER_POLICY_ID` | 空 | 计划的 policyId，也作为上游 context |
| `PAYMASTER_PROVIDER` | `pimlico` | 上游 context 形状 |
| `PAYMASTER_7702_DELEGATES` | 空 | 可赞助的 EIP-7702 实现；必须有 decoder（当前只有 MetaMask DeleGator） |
| `PAYMASTER_4337_IMPLEMENTATIONS` | 空 | 可赞助的 ERC-4337 账户实现；必须有 decoder 与所有权验证器（当前只有 Coinbase Smart Wallet v1 `0x000100abaad02f1cfC8Bbe32bD5a564817339E72`） |
| `SPONSOR_BUDGET_{GLOBAL,POLICY,OWNER,TOKEN}_DAILY_WEI` | 不限 | 每日预算（UTC），不设也计数 |
| `SPONSOR_MAX_OP_COST_WEI` | `10^16` | 单个 UserOperation 最大成本（gas 限额 × maxFeePerGas） |
| `SPONSOR_MAX_STUBS_PER_PLAN` | `8` | 每计划 stub 请求上限 |
| `SPONSOR_RATE_PER_MINUTE` | `30` | 每 sender 每分钟网关请求上限 |
| `SPONSOR_EXPECTED_PAYMASTER` | 空 | 设置后，其它 paymaster 的响应 / 事件不算本部署的赞助 |
| `SPONSOR_RESERVATION_HOLD_SECONDS` | `3600` | 无 UserOperation 的预留保持多久 |
| `SPONSOR_RECOVERY_INTERVAL_SECONDS` | `60` | 恢复循环间隔 |
| `SPONSOR_LOG_USEROP_SAMPLES` | `false` | 记录 UserOperation 样本（用于 MetaMask decoder 实测） |

## 8. 测试命令

```powershell
# SyncNode（单元 + PGlite 集成）
cd packages/SyncNode_R2_Final; npx vitest run; npx tsc --noEmit
# 主后端
cd backend; yarn test --runTestsByPath src/routes/syncNodePermit2.integration.test.ts; npx tsc --noEmit -p .
# Web
cd apps/web; npx jest src/features/SyncNodePermit2; npx eslint src/features/SyncNodePermit2 --max-warnings=0
```
