# Level 3 V6.4.2 — Permit2 双层授权、ERC-4337 原子激活与生产治理完整实施基线

> **文档状态：IMPLEMENTATION APPROVED / PRODUCTION PENDING**  
> **版本：V6.4.2 Final Implementation Baseline**  
> **适用阶段：受控开发、本地测试、Sepolia E2E、独立审计、生产候选评审**  
> **说明：** 本文件批准进入工程实施与验证阶段，不代表源码已完整实现、测试已通过、Sepolia E2E 已完成、独立审计已通过或主网生产已获批准。  
> **主路径：** `Direct4337Adapter → Controlled4337Account → Project Paymaster → Bundler → EntryPoint → Atomic Batch → Permit2 → Level3PolicySpender`  
> **可选路径：** EIP-5792 钱包原子批处理，仅在目标钱包、目标账户与目标链明确支持相同安全约束时启用。  
> **独立候选路径：** EIP-7702，仅在完成同地址委托、账户边界、钱包能力与赞助能力验证后启用。  
> **安全原则：** 用户明确知情同意、额度最小化、不可扩权、可暂停、可撤销、Fail Closed、Sponsored-only、独立链上核验、证据可追溯。

---

## 1. 决策摘要

### 1.1 最终决定

**有条件批准 V6.4.2 进入工程实施、本地验证和 Sepolia E2E。**

当前不批准：

- 主网部署；
- 真实用户资金接入；
- 自动化生产执行；
- 未经真实 E2E 和审计即标记 `PRODUCTION READY`；
- 将设计可行性、Mock 测试或局部测试描述为“100% 已落地”。

### 1.2 决策矩阵

| 事项 | 决策 | 必要条件 |
| --- | --- | --- |
| Permit2 双层授权 | 进入实施 | 官方 AllowanceTransfer 语义 + 真实集成测试 |
| 三步原子激活 | 进入实施 | 同一 EVM 事务上下文；任一步失败整体回滚 |
| Controlled4337Account | 有条件实施 | controller、EntryPoint、nonce、chainId、签名、执行权限验证 |
| Level3PolicySpender | 有条件实施 | 不可扩权、固定收款范围、限额、暂停、撤销、重入保护 |
| Project Paymaster | 有条件实施 | Stub/Final 双阶段校验、并发防重、预算控制、链上验证 |
| Bundler | 有条件实施 | 锁定 RPC、模拟、提交、重试和 receipt 解析规则 |
| EntryPoint | 有条件实施 | 锁定版本、地址、codehash、链 ID |
| EIP-5792 | 可选兼容 | 钱包能力实测；禁止非原子降级 |
| EIP-7702 | 独立候选路径 | 同地址委托和账户安全边界实测 |
| Sepolia | 准许安排测试 | 本地编译、单元/集成、负面测试先通过 |
| Mainnet | **暂不批准** | E2E 证据、独立审计、治理与生产配置评审全部通过 |

---

## 2. 资料优先级与证据可追溯性

所有实现要求必须对应以下五类证据：

1. **官方标准**  
   ERC-4337、EIP-5792、EIP-7702、ERC-7677 的现行文本与版本。

2. **官方源码**  
   Uniswap Permit2、OpenZeppelin、所选 ERC-4337 Account、EntryPoint、Paymaster 相关实现的锁定 commit/tag。

3. **链上事实**  
   chainId、部署地址、runtime codehash、交易哈希、事件、EntryPoint/Permit2 实际代码。

4. **项目源码**  
   精确文件路径、commit hash、编译参数、ABI、部署配置、构建产物。

5. **测试证据**  
   命令、环境、报告、交易哈希、失败复现、回归结果、readback 快照。

### 2.1 证据规则

- 不得使用搜索引擎摘要代替官方源码。
- 不得把 EIP 文本视为“项目已经实现”。
- Google 等搜索服务只用于资料发现，最终证据必须落到官方原始资料、锁定源码和链上事实。
- 任何“PASS”都必须能映射到具体测试记录或链上证据。
- 任何尚未执行的项目必须保持 `PENDING`。

### 2.2 官方参考入口

- Uniswap Permit2: `https://github.com/Uniswap/permit2`
- Permit2 AllowanceTransfer: `https://github.com/Uniswap/permit2/blob/main/src/AllowanceTransfer.sol`
- ERC-4337: `https://eips.ethereum.org/EIPS/eip-4337`
- EIP-5792: `https://eips.ethereum.org/EIPS/eip-5792`
- EIP-7702: `https://eips.ethereum.org/EIPS/eip-7702`
- ERC-7677: `https://eips.ethereum.org/EIPS/eip-7677`
- OpenZeppelin Contracts: `https://github.com/OpenZeppelin/openzeppelin-contracts`
- MetaMask Developer Docs: `https://docs.metamask.io/`

> **上游核验状态：** 上述为官方入口。本文件不宣称已在本次交付中逐 commit 复核其最新状态；执行时必须锁定实际版本、地址、commit/tag 与 codehash。

---

## 3. 最终系统边界与账户所有权

```text
用户查看 Policy + 明确批准
        ↓
Controller / Signer
        ↓
Direct4337Adapter
        ↓
Canonical Plan
        ↓
Paymaster Stub / Final
        ↓
签名 UserOperation
        ↓
Bundler
        ↓
EntryPoint
   ├─ Account validateUserOp
   └─ Paymaster validation
        ↓
Controlled4337Account.executeBatch(...)
        ↓
Atomic Batch
   1. ERC20.approve(Permit2, approvedAmount)
   2. Permit2.approve(token, Level3PolicySpender, amount, expiration)
   3. Level3PolicySpender.activateByOwner(policyHash)
        ↓
UserOperation / transaction result
        ↓
独立链上回读
        ↓
全部 PASS → ACTIVE
否则 → PENDING_VERIFICATION / REJECTED / FAILED
```

### 3.1 关键不变量

```text
tokenOwner == executionAccount
controller != 必然等于 tokenOwner
executionAccount == UserOperation.sender
```

必须保证：

- 不允许由不同地址的 Smart Account 替 EOA 创建 EOA 的 ERC20 allowance。
- Controller 是账户控制者，不自动等于 ERC20 资产所有者。
- Controlled4337Account 只接受锁定 EntryPoint 的合法执行路径。
- 账户验证签名、nonce、chainId、UserOperation 内容及 Paymaster 约束。
- Paymaster 服务返回值不是最终执行许可。
- Sponsored-only 是项目政策：没有正确 Paymaster 时拒绝，不允许静默切换到用户自付。
- EIP-7702 不自动等价于 Controlled4337Account。

---

## 4. Direct4337Adapter 与 Canonical Plan

### 4.1 Direct4337Adapter 职责

Direct4337Adapter 负责：

- 获取用户已确认的 Policy；
- 构建 Canonical Plan；
- 构建精确三条原子调用；
- 构造 UserOperation；
- 请求 Paymaster Stub/Final；
- 将最终 UserOperation 交给用户签名；
- 提交 Bundler；
- 跟踪 userOpHash / transactionHash；
- 调用后端核验与链上 readback。

### 4.2 禁止行为

Direct4337Adapter 不得：

- 改写用户已经批准的 token；
- 改写 spender；
- 改写 treasury；
- 增加 amount；
- 延长 expiration；
- 修改 policyHash；
- 增删、重排三条调用；
- 将 `value=0` 改为非零；
- 在原子路径失败时拆成三笔交易继续执行。

### 4.3 Canonical Plan 最小字段

```text
planId
policyId
chainId
entryPoint
controller
executionAccount
token
permit2
spender
treasury
approvedAmount
permit2Expiration
policyExpiration
policyHash
calls[]
createdAt
expiresAt
policyVersion
accountImplementationId / codehash
```

每条 `calls[]`：

```text
to
data
value
kind
```

### 4.4 编码规则

- 金额统一使用无损整数；
- 禁止 JS `number` 参与 token amount、nonce、deadline、gas、签名数据等精确值；
- Canonical Plan 必须有确定性的序列化/哈希策略；
- 用户确认后，任何字段变化必须重新取得明确批准。

---

## 5. Controlled4337Account

### 5.1 核心安全要求

Controlled4337Account 必须验证：

- `msg.sender == EntryPoint`（执行路径按实现锁定）；
- controller 签名；
- nonce；
- chainId；
- UserOperation 内容；
- Paymaster 约束；
- 账户状态；
- 调用选择器；
- Batch 格式；
- 三条调用顺序与数量。

### 5.2 原子 Batch 要求

账户必须提供严格原子执行：

```text
executeBatch(
  call1,
  call2,
  call3
)
```

要求：

- 任意子调用失败 → 整个事务回滚；
- 不允许吞掉 revert；
- 不允许忽略 ERC20 `false` 返回值；
- 不允许部分成功；
- 不允许嵌套调用绕过验证；
- 不允许未经批准的额外 call；
- 不允许非零 ETH `value`，除非 Plan 明确批准且业务确实需要。

### 5.3 `activateByOwner` 的身份语义

在 ERC-4337 Batch 中：

```text
msg.sender == executionAccount
```

因此 `activateByOwner` 的“Owner”必须与实际执行账户语义一致，不能错误地假设 `msg.sender` 是外部 EOA controller。

---

## 6. Permit2 双层授权

### 6.1 第一层：ERC20 → Permit2

```solidity
ERC20.approve(
    canonicalPermit2,
    approvedAmount
)
```

链上验证：

```text
ERC20.allowance(executionAccount, Permit2)
```

### 6.2 第二层：Permit2 → Level3PolicySpender

```solidity
Permit2.approve(
    token,
    Level3PolicySpender,
    uint160(approvedAmount),
    uint48(permit2Expiration)
)
```

链上验证：

```text
Permit2.allowance(
    executionAccount,
    token,
    Level3PolicySpender
)
```

### 6.3 Permit2 字段

AllowanceTransfer 核心字段：

```text
amount      uint160
expiration  uint48
nonce       uint48
```

### 6.4 数量与期限状态

必须分别维护：

```text
initialApprovedAmount
remainingPermit2Allowance
cumulativeSpent
policyLifetimeLimit
policyExpiration
permit2Expiration
```

不能：

- 持续要求剩余额度等于初始额度；
- 用当前 allowance 反推全部历史支出；
- 将 `expiration == 0` 理解为永久有效；
- 默认使用最大授权。

### 6.5 后续授权变化

激活成功后，用户仍可能：

- 降低 ERC20 allowance；
- 降低/撤销 Permit2 allowance；
- 调用 Permit2 lockdown；
- 转移 Token 余额；
- 暂停或撤销 Policy。

因此：

> `ACTIVE` 只表示 Policy 已按规则完成激活，不表示未来任何时间都必然具备足够余额或授权。

---

## 7. 三步原子激活

### 7.1 固定三条调用

```text
Call 1
token.approve(
    canonicalPermit2,
    approvedAmount
)

Call 2
Permit2.approve(
    token,
    policySpender,
    uint160(approvedAmount),
    uint48(permit2Expiration)
)

Call 3
policySpender.activateByOwner(
    expectedPolicyHash
)
```

### 7.2 调用前验证

必须固定并校验：

- chainId；
- executionAccount；
- controller；
- token；
- Permit2；
- spender；
- treasury；
- amount；
- expiration；
- policyHash；
- calls 数量；
- calls 顺序；
- to；
- calldata；
- value。

### 7.3 数值边界

```text
approvedAmount > 0
approvedAmount <= type(uint160).max
permit2Expiration <= type(uint48).max
```

### 7.4 原子性负面测试

分别让以下调用失败：

```text
Call 1 fail
Call 2 fail
Call 3 fail
```

必须证明：

- 本次 ERC20 allowance 变更不残留；
- 本次 Permit2 allowance 变更不残留；
- Policy activation 不残留；
- 状态机不进入 ACTIVE。

---

## 8. Level3PolicySpender 安全模型

### 8.1 不可扩权

`activateByOwner()` 只能确认用户已批准的权限，不得：

- 替换 spender；
- 替换 token；
- 替换 treasury；
- 增加 amount；
- 延长 expiration；
- 增加新的 scope；
- 增加新的业务操作；
- 新增 recipient；
- 将有限授权提升为无限授权。

### 8.2 Policy 核心字段

```text
owner
token
treasury
spender
policyHash
perTxLimit
dailyLimit
lifetimeLimit
policyExpiration
activated
paused
revoked
dailySpent
lifetimeSpent
```

### 8.3 执行约束

每次真实业务支出必须验证：

- Policy 已激活；
- 未撤销；
- 未暂停；
- 未过期；
- recipient 在允许范围；
- token 正确；
- amount <= perTx；
- dailySpent + amount <= dailyLimit；
- lifetimeSpent + amount <= lifetimeLimit；
- Permit2 allowance 足够；
- ERC20 balance 足够；
- 实际成功后再更新累计支出。

### 8.4 Guardian

Guardian：

- 只能执行防御性暂停；
- 不得扩权；
- 不得解除 owner 的暂停；
- 不得恢复已撤销 Policy；
- 不得修改 treasury、token、spender 或额度。

### 8.5 Treasury 语义

Treasury 是后续受 Policy 限制的业务收款端。

**三步激活本身不等于立即转移资金到 Treasury。**

---

## 9. Paymaster Stub / Final

### 9.1 Stub 阶段

Stub 必须：

1. 校验 Plan 存在且未过期；
2. 校验 chainId；
3. 校验 EntryPoint；
4. 校验 sender == executionAccount；
5. 校验 controller 关系；
6. 解码账户 calldata；
7. 恰好解析三条调用；
8. 比较 `to / data / value / order`；
9. 校验账户实现与 codehash；
10. 拒绝未知 selector；
11. 拒绝嵌套绕过；
12. 校验 policyHash；
13. 校验预算；
14. 校验限流；
15. 校验一次性使用规则；
16. 返回 Stub Paymaster 数据。

### 9.2 Final 阶段

Final 必须重新执行关键校验，不得仅信任 Stub 结果。

额外要求：

- 并发安全 `reserve(planId)`；
- 检查 Plan 当前状态；
- 检查 expiration；
- 检查 sponsor budget；
- 检查 replay；
- 检查 policy；
- 返回最终 Paymaster 数据。

### 9.3 Sponsored-only

如果：

- Paymaster 不可用；
- Paymaster 地址错误；
- Paymaster 签名无效；
- budget 不足；
- Plan 不匹配；

则：

```text
Fail Closed
```

禁止：

```text
fallback to user-paid gas
```

---

## 10. Bundler 与 EntryPoint

### 10.1 实际 ERC-4337 顺序

```text
1. 用户签名 UserOperation
2. Bundler 接收 UserOperation
3. Bundler simulate / estimate
4. Bundler 提交 EntryPoint
5. EntryPoint 验证账户
6. EntryPoint 验证 Paymaster
7. 验证 nonce / gas / format
8. 验证通过
9. EntryPoint 调用账户执行
10. Controlled4337Account 执行三步 Atomic Batch
11. 产生 UserOperation 结果
12. 解析 receipt / event / logs
13. 独立链上 readback
```

### 10.2 版本锁定

必须记录：

```text
EntryPoint version
EntryPoint address
EntryPoint runtime codehash
Bundler provider
Bundler endpoint
RPC chainId
Paymaster contract address
Paymaster runtime codehash
```

---

## 11. ERC-4337 执行结果判定

### 11.1 不得只看外层 receipt

```text
transaction receipt.status == 1
```

不能单独证明目标 UserOperation 的业务逻辑成功。

必须校验：

- EntryPoint 事件；
- UserOperation receipt；
- sender；
- nonce；
- userOpHash；
- transactionHash；
- chainId；
- execution result；
- 账户事件；
- Policy 事件；
- 链上状态。

### 11.2 ACTIVE 判定

只有以下全部通过：

```text
ERC20 readback PASS
Permit2 readback PASS
Policy readback PASS
UserOperation PASS
EntryPoint evidence PASS
Paymaster evidence PASS
Plan consistency PASS
```

才允许：

```text
ACTIVE
```

否则：

```text
PENDING_VERIFICATION
```

---

## 12. 独立链上回读

### 12.1 ERC20

```text
allowance(executionAccount, Permit2)
balanceOf(executionAccount)   // 必要时
```

### 12.2 Permit2

```text
allowance(
  executionAccount,
  token,
  Level3PolicySpender
)
```

必须读取：

```text
amount
expiration
nonce
```

### 12.3 Policy

读取：

```text
policyHash
owner
token
treasury
perTxLimit
dailyLimit
lifetimeLimit
policyExpiration
activated
paused
revoked
dailySpent
lifetimeSpent
```

### 12.4 首次激活与后续执行分离

首次激活：

- 检查授权是否按 Plan 正确建立；
- 检查 Policy 是否激活。

后续执行：

- Permit2 allowance 可以正常下降；
- 不得将 allowance 下降误判为“激活失败”。

---

## 13. 状态机与恢复

### 13.1 正常成功路径

```text
ISSUED
  ↓
RESERVED
  ↓
SUBMITTED
  ↓
INCLUDED
  ↓
VERIFIED
  ↓
CONSUMED
```

### 13.2 异常分支

```text
EXPIRED
REJECTED
RETRY_REVIEW
FAILED
PENDING_VERIFICATION
```

### 13.3 恢复规则

必须处理：

- Bundler timeout；
- Bundler 丢单；
- userOp 延迟；
- 替换交易；
- RPC 不一致；
- 链重组；
- receipt 暂不可用；
- readback 暂不一致；
- Paymaster 临时失败。

禁止：

- 因超时直接重发相同 Plan；
- 在可能已上链时盲目释放 reservation；
- 未核验链上状态就重新创建新 Plan。

---

## 14. EIP-5792 可选路径

仅当钱包实际能力确认支持：

- 原子批处理；
- 目标 chainId；
- 目标账户；
- 所需调用语义；
- 所需赞助语义；

才允许启用。

能力探测：

```text
wallet_getCapabilities
```

调用时必须按锁定钱包实现和 EIP 版本验证：

```text
wallet_sendCalls
atomicRequired = true
```

不支持时返回：

```text
ATOMIC_EXECUTION_UNSUPPORTED
```

禁止：

```text
3 次独立交易降级执行
```

---

## 15. EIP-7702 独立候选路径

EIP-7702 必须单独验证：

- 同地址委托；
- 实际账户代码；
- controller；
- EntryPoint；
- Paymaster；
- 钱包支持；
- Bundler 支持；
- nonce；
- 重放边界；
- codehash；
- delegate 变更风险；
- 撤销与恢复。

不得默认：

```text
EIP-7702 == Controlled4337Account
```

---

## 16. 治理与升级安全

### 16.1 最终治理链

```text
Safe 2/3
   ↓
TimelockController
   ↓
SyncNodeFactory
   ↓
CREATE2 ERC1967Proxy
   ↓
UUPS Implementation
```

### 16.2 Factory 权限

Factory 负责：

- create；
- 注册；
- owner 映射；
- upgrade target；
- 单点升级；
- 批量升级；
- 分页升级；
- 升级失败事件；
- 版本治理。

### 16.3 UUPS 约束

必须保证：

- `_authorizeUpgrade` 不可被普通用户直接调用；
- 升级权限只经治理路径进入；
- implementation UUID 检查；
- storage layout 验证；
- initializer / reinitializer 防重放；
- upgrade 后链上 readback；
- 升级失败不可破坏现有节点。

### 16.4 治理角色

建议最终：

```text
Safe 2/3
  ├─ PROPOSER
  ├─ EXECUTOR
  └─ CANCELLER
        ↓
TimelockController
  ├─ DEFAULT_ADMIN_ROLE
  ├─ ADMIN_ROLE
  └─ UPGRADER_ROLE
        ↓
SyncNodeFactory
```

### 16.5 PolicySpender 是否可升级

必须在生产前明确：

- 是否可升级；
- 谁可升级；
- timelock 延迟；
- storage layout；
- codehash 变化；
- 用户已批准 Policy 如何保持不可扩权；
- upgrade 后是否需要重新用户确认。

---

## 17. 安全原则与威胁模型

重点威胁：

- 伪造 controller；
- 错误 token owner；
- 错误 sender；
- Plan 字段替换；
- callData 重排；
- 未知 selector；
- 嵌套绕过；
- 账户 implementation 升级后 decoder 失效；
- 超额授权；
- 最大授权；
- expiration 延长；
- policyHash 与 UI 不一致；
- treasury 替换；
- guardian 越权；
- revoke 与 pending UserOp 竞态；
- 重入；
- 跨链重放；
- nonce 重放；
- 链重组；
- RPC 不一致；
- Paymaster replay；
- sponsor budget 耗尽；
- Bundler censor / timeout；
- 部分成功；
- silently fallback 到 user-paid gas。

核心原则：

```text
Explicit Consent
Least Privilege
No Privilege Expansion
Fail Closed
Sponsored-only
Atomic Execution
Onchain Verification
Revocable
Pausable
Auditable
```

---

## 18. 测试矩阵

| 测试组 | 必须覆盖 | 通过标准 |
| --- | --- | --- |
| Compile | solc/OZ/依赖/优化配置 | 可复现构建 |
| Storage | Proxy / UUPS / Account / Policy | 无不兼容布局 |
| Access Control | controller / owner / operator / guardian / EntryPoint | 未授权均拒绝 |
| Atomicity | 三条调用逐一失败 | 无半完成状态 |
| Permit2 | 真实实现、过期、扣减、撤销 | 符合锁定上游 |
| Policy | 限额、暂停、撤销、recipient | 无越权 |
| Paymaster | Stub/Final、并发、重放、预算 | 错误请求拒绝 |
| Bundler | simulate / submit / timeout / retry | 恢复安全 |
| ERC-4337 | UserOp 成功/失败 | 不误判外层 receipt |
| Readback | ERC20 / Permit2 / Policy | 三方一致 |
| Governance | Safe / Timelock / Factory / UUPS | 权限链正确 |
| Sepolia E2E | 钱包、Bundler、EntryPoint、Paymaster | 全链路证据可复核 |
| Audit | 独立审计与修复回归 | 重大问题关闭 |

### 18.1 最低负面用例

至少覆盖：

- ERC20 approve 失败；
- Permit2 approve 失败；
- activate 失败；
- 错误 policyHash；
- 错误 token；
- 错误 spender；
- 错误 treasury；
- amount 越界；
- expiration 越界；
- call 重排；
- call 增删；
- 非零 value；
- sender 错误；
- chainId 错误；
- EntryPoint 错误；
- Paymaster 错误；
- nonce 重放；
- Plan 重复消费；
- Stub 通过 Final 拒绝；
- 并发 reserve；
- owner pause；
- guardian pause；
- revoke 后执行；
- perTx 超限；
- daily 超限；
- lifetime 超限；
- 重入；
- recipient 替换；
- sponsor 缺失；
- Bundler timeout；
- receipt 成功但 UserOp 失败；
- RPC 不一致；
- 链重组；
- Permit2 allowance 下降；
- ERC20 allowance 撤销；
- Permit2 lockdown。

---

## 19. 推荐工程目录

```text
contracts/
  account/
    Controlled4337Account.sol

  policy/
    Level3PolicySpender.sol

  test/
    Level3AtomicActivation.t.sol
    Permit2Integration.t.sol
    PolicyLimits.t.sol
    AccountValidation.t.sol
    PaymasterPolicy.t.sol
    GovernanceUpgrade.t.sol

apps/web/src/level3/
  account/
    Direct4337Adapter.ts
    Native5792Adapter.ts

  permit2/
    encodeApprovalCalls.ts
    readPermit2State.ts

  policy/
    buildPolicy.ts
    policyHash.ts

  activation/
    buildActivationPlan.ts
    verifyActivation.ts

  userop/
    buildUserOperation.ts
    signUserOperation.ts
    submitUserOperation.ts
    waitForUserOperation.ts

server/src/paymaster/
  plan/
    canonicalizePlan.ts
    planStore.ts
    reservePlan.ts
    consumePlan.ts

  decoder/
    decodeOrderedCalls.ts

  validation/
    validateStub.ts
    validateFinal.ts
    validateCalls.ts
    validateController.ts
    validateAccountCodehash.ts

  rpc/
    getPaymasterStubData.ts
    getPaymasterData.ts

server/src/verification/
  verifyUserOperation.ts
  verifyEntryPointEvents.ts
  readErc20State.ts
  readPermit2State.ts
  readPolicyState.ts
  finalizeActivation.ts
```

> 上述为目标目录，不表示所有文件当前已经存在。

---

## 20. 分阶段实施路线

### Phase A — 源码清点与上游锁定

- 获取完整仓库；
- 锁定 commit；
- 锁定 dependencies；
- 锁定 solc；
- 锁定 OZ；
- 锁定 Permit2；
- 锁定 EntryPoint；
- 锁定 Paymaster；
- 锁定 Bundler；
- 建立需求 → 源码 → 测试映射表。

### Phase B — 合约安全实现与本地测试

- Controlled4337Account；
- executeBatch；
- validateUserOp；
- Policy 不可扩权；
- pause/revoke；
- 原子回滚；
- 权限负面测试。

### Phase C — Permit2 真实集成

- 官方 Permit2；
- 两层 allowance；
- expiration；
- nonce；
- 扣减；
- lockdown；
- revoke；
- 非标准 Token 兼容策略。

### Phase D — Paymaster 与状态机

- Stub；
- Final；
- decoder；
- codehash；
- reservation；
- replay；
- sponsor budget；
- fail closed；
- recovery。

### Phase E — Sepolia ERC-4337 E2E

固定：

```text
wallet
controller
executionAccount
EntryPoint
Bundler
Paymaster
Permit2
PolicySpender
token
chainId
```

采集：

```text
planId
policyId
userOpHash
transactionHash
events
receipt
ERC20 readback
Permit2 readback
Policy readback
```

### Phase F — 生产候选评审

- 独立审计；
- 修复回归；
- Safe/Timelock 权限移交；
- deploy config review；
- runtime codehash；
- monitoring；
- pause；
- revoke；
- incident response；
- rollback / upgrade strategy；
- mainnet release review。

---

## 21. 当前证据状态

| 工作项 | 状态 |
| --- | --- |
| V6.4 设计规范 | 已有文档 |
| V6.4.1 实施决策 | 已有文档 |
| V6.4.2 最终实施基线 | **本文完成** |
| 当前完整源码 | PENDING |
| 上游精确 commit/tag | PENDING |
| 链上 codehash | PENDING |
| 实际 Solidity 编译 | PENDING |
| Storage layout 验证 | PENDING |
| Controlled4337Account 测试 | PENDING |
| Permit2 官方实现集成测试 | PENDING |
| Atomic rollback 测试 | PENDING |
| Paymaster Stub/Final 测试 | PENDING |
| Bundler 实测 | PENDING |
| Sepolia E2E | PENDING |
| 独立安全审计 | PENDING |
| 主网批准 | **NOT APPROVED** |

> 不得将“架构原则正确”或“理论可行”标记为工程 `PASS`。

---

## 22. Release Gate

```text
IMPLEMENTATION APPROVED
          ↓
SOURCE REVIEWED
          ↓
BUILD & LOCAL TESTS PASS
          ↓
SEPOLIA E2E VALIDATED
          ↓
SECURITY AUDIT & REMEDIATION
          ↓
MAINNET CANDIDATE
          ↓
INDEPENDENT PRODUCTION APPROVAL
          ↓
PRODUCTION APPROVED
```

### 22.1 当前 Release Gate 状态

```text
IMPLEMENTATION APPROVED          PASS
SOURCE REVIEWED                  PENDING
BUILD & LOCAL TESTS PASS         PENDING
SEPOLIA E2E VALIDATED            PENDING
SECURITY AUDIT & REMEDIATION     PENDING
MAINNET CANDIDATE                PENDING
PRODUCTION APPROVED              NOT APPROVED
```

### 22.2 任何以下情况均阻止主网发布

- P0 安全缺陷；
- 未验证资金控制路径；
- 未完成 Permit2 真实集成；
- 未完成 Atomic rollback；
- 未完成 Paymaster 双阶段验证；
- 未完成 Sepolia E2E；
- readback 不一致；
- revoke 机制失效；
- governance 权限不清晰；
- codehash 无法确认；
- storage layout 不安全；
- 审计重大问题未关闭。

---

## 23. 最终决定

**决定：保留现有架构方向，不推倒重来。**

批准在以下前提下继续工程实施与 Sepolia 验证：

- 用户明确知情同意；
- 最小授权；
- Permit2 双层授权；
- 三步原子激活；
- 不可扩权；
- Sponsored-only；
- Fail Closed；
- 可暂停；
- 可撤销；
- ERC-4337 实际顺序正确；
- Paymaster Stub/Final 双阶段验证；
- UserOperation 独立结果判定；
- ERC20 / Permit2 / Policy 三方链上 readback；
- Safe / Timelock / UUPS 治理边界清晰；
- 所有测试证据可追溯。

### 当前最终状态

```text
LEVEL 3 V6.4.2
IMPLEMENTATION APPROVED
PRODUCTION PENDING
```

### 当前不批准

在以下事项完成前，不批准：

```text
Mainnet Deployment
Real User Funds
Production Automation
PRODUCTION READY / PRODUCTION APPROVED
```

---

## 24. 最终说明

本文件是：

- 架构基线；
- 实施基线；
- 测试基线；
- 安全基线；
- 治理基线；
- Release Gate 基线。

本文件不是：

- 已部署证明；
- 已测试通过证明；
- 审计报告；
- Mainnet 批准文件；
- 资金安全保证；
- 投资或收益保证。

只有在完整源码、可复现构建、本地测试、Permit2 真实集成、Paymaster 测试、Sepolia E2E、独立审计、治理评审和最终生产审批全部完成后，才能将状态从：

```text
IMPLEMENTATION APPROVED / PRODUCTION PENDING
```

切换为：

```text
PRODUCTION APPROVED
```
