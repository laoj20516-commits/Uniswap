# Level 3 V6.4.2 — Permit2 双层授权、ERC-4337 原子激活与生产治理完整实施基线

> **文档状态：IMPLEMENTATION APPROVED / PRODUCTION PENDING**  
> **版本：V6.4.2 Final Implementation Baseline**  
> **适用阶段：受控开发、本地测试、Sepolia E2E、独立审计、生产候选评审**  
> **说明：** 本文件批准进入工程实施与验证阶段，不代表源码已完整实现、测试已通过、Sepolia E2E 已完成、独立审计已通过或主网生产已获批准。  
> **主路径（按实际构建、提交与执行顺序）：** `Direct4337Adapter（构建 Canonical Plan / UserOperation）→ Project Paymaster（Stub / Final 赞助数据）→ 用户签名 → Bundler → EntryPoint（验证账户 + Paymaster）→ Controlled4337Account.executeBatch → Atomic Batch（ERC20 → Permit2 → Level3PolicySpender）→ 独立链上回读`  
> **账户位置说明：** `Controlled4337Account` 是 `UserOperation.sender` 与 Token Owner，只在 EntryPoint 验证通过后才被调用执行；任何链路图或描述都不得把它画在 Paymaster / Bundler / EntryPoint 之前作为“执行顺序”。  
> **可选路径：** EIP-5792 钱包原子批处理，仅在目标钱包、目标账户与目标链明确支持相同安全约束时启用。  
> **独立候选路径：** EIP-7702，仅在完成同地址委托、账户边界、钱包能力与赞助能力验证后启用。  
> **安全原则：** 用户明确知情同意、额度最小化、不可扩权、可暂停、可撤销、Fail Closed、Sponsored-only、独立链上核验、证据可追溯。

## 修订记录

| 日期 | 修订内容 |
| --- | --- |
| 2026-10-19 | 修正主路径顺序描述；补充 `permit2Expiration` 下限与 Policy 期限关系（§7.3）；补充非标准 ERC20 策略与四调用变体（§7.5）；补充 Plan 状态与 Policy 激活状态对应关系（§13.4）；Release Gate 状态表补齐 `INDEPENDENT PRODUCTION APPROVAL` 并增加各 Gate 证据要求（§22）；补充 Timelock / Factory admin 放弃要求（§16.4）；新增架构图修图清单（附录 A）。 |
| 2026-10-19 | 按已合入实现修订 §7.5：所有 Token 统一按发行时 ERC20 allowance 选择三 / 四调用，取消按 Token 类别选择序列；Canonical Plan 字段改为 `tokenCodeHash` / `currentErc20Allowance` / `minActiveWindow`；新增 §13.4.1 实现状态名对照；§21 更新本地测试证据。 |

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
| 三步原子激活 | 进入实施 | 同一 EVM 事务上下文；任一步失败整体回滚；已有非零 ERC20 allowance 时使用先清零的四调用变体（§7.5.3） |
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
- 按发行时读取的 ERC20 allowance 构建精确的原子激活调用（三调用，或先清零的四调用，§7.5.3）；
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
- 增删、重排 Plan 中的激活调用（三调用或 §7.5.3 四调用变体）；
- 在 Plan 构建后根据新读取的 allowance 改变调用数量（必须重新发行 Plan）；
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
tokenCodeHash               // 白名单登记的 Token runtime codehash（§7.5.1）
currentErc20Allowance       // 发行时读取的 allowance(executionAccount, Permit2)，决定三 / 四调用（§7.5.3）
minActiveWindow             // 服务端治理配置的最短有效窗口（秒，> 0，§7.3.2）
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
- 激活调用顺序与数量（与 Canonical Plan 中的 calls 严格一致）。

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
- 不允许忽略 ERC20 `false` 返回值；对 `approve` 的返回数据按 §7.5 的 SafeERC20 等价规则判定；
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
- 将 `expiration == 0` 理解为永久有效（Permit2 会把 `0` 存为当前 `block.timestamp`，授权只在激活所在区块内有效，见 §7.3）；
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

> 发行时 ERC20 allowance 为 0 使用三条调用；非 0 时在前面增加 `approve(Permit2, 0)` 形成四条调用（§7.5.3）。除这两种形式外不存在其他合法激活序列。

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
permit2Expiration != 0
permit2Expiration > block.timestamp
permit2Expiration <= type(uint48).max
policyExpiration > block.timestamp
permit2Expiration <= policyExpiration
```

#### 7.3.1 `permit2Expiration` 下限的原因

Permit2 AllowanceTransfer 中 `expiration == 0` 是特殊值（`BLOCK_TIMESTAMP_EXPIRATION`）：`approve` 时会被存为当前 `block.timestamp`；`transferFrom` 在 `block.timestamp > expiration` 时 revert `AllowanceExpired`。因此：

- `permit2Expiration == 0` 会导致授权只在激活交易所在区块内有效，后续所有业务支出必然失败；
- `permit2Expiration <= block.timestamp` 同理无意义，必须拒绝。

#### 7.3.2 链下与链上双重校验

- **链下（Direct4337Adapter / Paymaster Stub / Final）：** UserOperation 可能在 Plan 有效期内任意时刻上链，因此必须满足 `permit2Expiration > Plan.expiresAt + minActiveWindow`，`minActiveWindow` 由 Policy 版本固定并写入 Plan，不得由客户端临时调整。
- **链上（`Level3PolicySpender.activateByOwner`）：** 必须读取 `Permit2.allowance(msg.sender, token, address(this))` 与 `ERC20.allowance(msg.sender, Permit2)`，校验：
  - Permit2 `amount` 等于 policyHash 绑定的 `approvedAmount`；
  - Permit2 `expiration` 等于 policyHash 绑定的 `permit2Expiration`，且 `> block.timestamp`；
  - ERC20 allowance `>= approvedAmount`；
  - 任一不满足即 revert，使整个 Atomic Batch 回滚。

  这样即使 Call 2 的参数被错误构造，也无法完成激活。

#### 7.3.3 与 `policyExpiration` 的关系

- 按最小授权原则，Permit2 授权不得比 Policy 存活更久：`permit2Expiration <= policyExpiration`；
- 推荐两者相等，避免“Policy 仍有效但 Permit2 已过期”导致的静默不可用；
- 若业务需要 `permit2Expiration < policyExpiration`（例如分期续授权），续授权必须作为新的用户明确批准流程，不得由服务端或 Spender 自动延长。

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

四调用变体（§7.5）同样必须对每一条调用单独做失败注入，包括 `approve(Permit2, 0)` 失败。

### 7.5 非标准 ERC20 Token 策略

固定调用序列与非标准 Token 存在冲突，必须显式处理，不得在执行时临时拼接调用。

#### 7.5.1 Token 白名单（默认 Fail Closed）

- 只支持登记在 Token 白名单中的 Token；未登记 Token 在 Plan 构建阶段直接拒绝。
- 白名单条目按 `chainId + token address + runtime codehash` 唯一登记；codehash 变化（代理升级）即视为未登记，需重新评审。登记的 runtime codehash 写入 Canonical Plan（`tokenCodeHash`）并纳入 Plan 哈希，签名前重新读取链上代码核对。
- 白名单为空或未配置时，所有 Token 一律拒绝。
- 对代理 Token，codehash 只固定代理壳的 runtime；实现合约及其升级权限仍须在登记评审中单独审查，不能把代理壳 hash 当作实现永不变化的证明。
- 登记前按以下行为分类评审；分类只决定能否登记，不决定激活调用序列（序列规则见 §7.5.3）：

| 类别 | 行为 | 示例 | 是否可登记 |
| --- | --- | --- | --- |
| A | 标准：`approve` 返回 `true` | 多数 OpenZeppelin ERC20 | 可登记 |
| B | `approve` 无返回值 | 部分早期 Token | 可登记 |
| C | 已有非零 allowance 时直接改为非零会 revert（通常同时无返回值） | Ethereum 主网 USDT | 可登记 |
| D | 不支持：fee-on-transfer、rebasing、ERC777 hooks、行为可由管理员任意变更且未评审 | — | 拒绝 |

#### 7.5.2 返回值判定（SafeERC20 等价）

对 Batch 中选择器为 `approve(address,uint256)` 的调用，账户执行层必须按以下顺序判定：

- 调用 revert → 原样冒泡原始 revert 数据，整体回滚；
- 目标地址没有代码 → 失败；
- 返回数据长度为 0 → 视为成功（无返回值 Token）；
- 返回数据恰为 32 字节且解码为 `true` → 成功；
- 返回 `false` 或其他长度 / 格式 → 失败。

任一失败必须使整个 Batch 回滚。`Permit2.approve` 与 `activateByOwner` 只需判定调用未 revert。

#### 7.5.3 调用序列选择规则（按发行时的 ERC20 allowance）

正常已就绪账户主路径根据发行 Canonical Plan 时读取的 ERC20 allowance（`currentErc20Allowance`，即 `allowance(executionAccount, Permit2)`）选择原子调用序列，**所有 Token 使用同一规则**：

```text
currentErc20Allowance == 0（三调用）
  Call 1  token.approve(canonicalPermit2, approvedAmount)
  Call 2  Permit2.approve(token, policySpender, uint160(approvedAmount), uint48(permit2Expiration))
  Call 3  policySpender.activateByOwner(expectedPolicyHash)

currentErc20Allowance != 0（四调用）
  Call 1  token.approve(canonicalPermit2, 0)
  Call 2  token.approve(canonicalPermit2, approvedAmount)
  Call 3  Permit2.approve(token, policySpender, uint160(approvedAmount), uint48(permit2Expiration))
  Call 4  policySpender.activateByOwner(expectedPolicyHash)
```

要求：

- `currentErc20Allowance` 与完整调用序列均绑定在 Canonical Plan 中并纳入 Plan 哈希；
- 签名前再次读取链上 allowance，与 `currentErc20Allowance` 不一致即拒绝（`ERC20_ALLOWANCE_CHANGED`），必须重新发行 Plan，不得静默调整调用序列；
- 两种序列都必须在同一 UserOperation 的同一 `executeBatch` 内原子执行，使用一次用户批准与一次 UserOperation 签名；不允许拆分成多笔交易或降级为用户自付 gas；
- 四调用不是额外交易，失败时原有非零 allowance 随整体回滚恢复。

说明：签名前的 allowance 检查不等于合约执行时存在快照断言，不能声称任何上链前的 allowance 变化都会自动触发不匹配回滚。链上仍按已签名的固定调用序列执行，任一子调用失败则整体回滚。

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

`activateByOwner()` 还必须在链上自检两层授权与 policyHash 绑定值一致（Permit2 `amount` / `expiration`、ERC20 allowance），不一致即 revert，详见 §7.3.2。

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
7. 由 Plan 条款重建调用序列并与 calldata 逐字节比较：`currentErc20Allowance == 0` 时恰好三条，否则恰好四条（§7.5.3）；
8. 比较 `to / data / value / order`；
9. 校验账户实现与 codehash；
10. 校验 Token 白名单条目（chainId、地址、runtime codehash 与 Plan 的 `tokenCodeHash` 一致），并重新读取 ERC20 allowance 与 `currentErc20Allowance` 一致；
11. 校验 `permit2Expiration` / `policyExpiration` 边界（§7.3，含 `> Plan.expiresAt + minActiveWindow`）；
12. 拒绝未知 selector；
13. 拒绝嵌套绕过；
14. 校验 policyHash；
15. 校验预算；
16. 校验限流；
17. 校验一次性使用规则；
18. 返回 Stub Paymaster 数据。

### 9.2 Final 阶段

Final 必须重新执行关键校验，不得仅信任 Stub 结果。

额外要求：

- 并发安全 `reserve(planId)`；
- 检查 Plan 当前状态（必须为 `ISSUED`，见 §13.4）；
- 重新检查 expiration 边界（§7.3）；
- 重新检查 Token 白名单条目与 codehash；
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
10. Controlled4337Account 执行 Atomic Batch（三调用，或已有非零 allowance 时的四调用）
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
UserOperationEvent.success == false   → FAILED
其他任一项未通过或证据暂不可得          → PENDING_VERIFICATION
```

`ACTIVE` 只能由 Plan 状态 `VERIFIED` 产生，对应关系见 §13.4。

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

本节涉及两套独立状态，不得混用：

- **Plan 状态**（§13.1 / §13.2）：服务端对一次激活 Plan 的生命周期记录，Plan 一次性使用；
- **Policy 激活状态**（§3、§11.2）：对外展示的激活结果，取值 `NOT_ACTIVATED / PENDING_VERIFICATION / ACTIVE / REJECTED / FAILED`。

`paused` / `revoked` 是激活之后的 Policy 运行时链上状态，与以上两套状态正交，不回写 Plan 状态。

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
```

`PENDING_VERIFICATION` 不是 Plan 状态，而是 `SUBMITTED` / `INCLUDED` / `RETRY_REVIEW` 期间的 Policy 激活状态（§13.4）。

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

### 13.4 Plan 状态与 Policy 激活状态对应关系

| Plan 状态 | 进入条件 | Policy 激活状态 | 是否终态 |
| --- | --- | --- | --- |
| `ISSUED` | Canonical Plan 已生成，Stub 可调用 | `NOT_ACTIVATED` | 否 |
| `RESERVED` | Final 阶段并发安全 `reserve(planId)` 成功，已返回最终 Paymaster 数据 | `NOT_ACTIVATED` | 否 |
| `SUBMITTED` | 已签名 UserOperation 被 Bundler 接受，取得 `userOpHash` | `PENDING_VERIFICATION` | 否 |
| `INCLUDED` | 链上可见对应 `UserOperationEvent`，回读尚未全部完成 | `PENDING_VERIFICATION` | 否 |
| `VERIFIED` | §11.2 七项证据全部 PASS | `ACTIVE` | 否 |
| `CONSUMED` | `VERIFIED` 后完成 sponsor 预算结算与证据归档，Plan 关闭 | `ACTIVE` | 是 |
| `EXPIRED` | 在 `RESERVED` 之前 Plan 超过 `expiresAt` | `NOT_ACTIVATED` | 是 |
| `REJECTED` | Stub / Final / 前置校验拒绝，或 Bundler 同步明确拒绝且满足 reservation 释放条件 | `REJECTED` | 是 |
| `FAILED` | 已上链但 `UserOperationEvent.success == false`（Batch 回滚，nonce 已消耗） | `FAILED` | 是 |
| `RETRY_REVIEW` | Bundler 超时 / 丢单 / RPC 不一致 / 重组 / 回读暂不一致 | `PENDING_VERIFICATION` | 否 |

转换规则：

- `ACTIVE` 只能由 `VERIFIED` 产生；任何其他 Plan 状态都不得展示为已激活；
- `RETRY_REVIEW` 只能回到 `INCLUDED` / `VERIFIED`（链上已找到 UserOp）或进入 `FAILED` / `REJECTED`（已确认未上链且无法再上链），不得直接进入 `ACTIVE`；
- 已签名 UserOperation 在 Paymaster `validUntil` 过期或该 nonce 已被其他操作消耗之前，可能仍被任意 Bundler 打包，因此在此之前不得释放 reservation，也不得将 Plan 标记为 `REJECTED`；
- 终态 Plan 不可复用；重新激活必须创建新 Plan 并重新取得用户明确批准；
- 链重组导致 `UserOperationEvent` 消失时，`INCLUDED` / `VERIFIED` 必须回退到 `RETRY_REVIEW`，Policy 激活状态回退为 `PENDING_VERIFICATION`；`CONSUMED` 仅在达到既定确认深度后写入。

#### 13.4.1 当前实现状态名对照（`src/level3/direct4337.ts`）

实现保留了自己的状态名，与本节的对应关系如下：

| 实现状态 | 对应本节 Plan 状态 | Policy 激活状态 | 说明 |
| --- | --- | --- | --- |
| `ISSUED` | `ISSUED` | `NOT_ACTIVATED` | 未占用 nonce |
| `RESERVED` | `RESERVED` | `NOT_ACTIVATED` | 已预约 nonce 与预算，尚未保存最终 Paymaster 数据 |
| `SPONSORED` | `RESERVED` | `NOT_ACTIVATED` | 已保存最终 Paymaster 数据，等待用户签名 |
| `REJECTED` | `RESERVED` | `NOT_ACTIVATED` | 钱包明确拒签；**非终态**，未过期可复用原 sponsorship 重试 |
| `SIGNED` | `RESERVED` | `NOT_ACTIVATED` | 已保存用户签名，尚未提交 |
| `SUBMITTING` | `SUBMITTED` | `PENDING_VERIFICATION` | 提交中 |
| `UNKNOWN` | `RETRY_REVIEW` | `PENDING_VERIFICATION` | 提交结果不确定，可原样重发同一签名操作 |
| `PENDING_VERIFICATION` | `RETRY_REVIEW` | `PENDING_VERIFICATION` | 证据不匹配，等待可信证据重新核验 |
| `CONFIRMED` | `VERIFIED` | `ACTIVE` | 事件、执行内容与独立 readback 同次核验通过 |
| `REVERTED` | `FAILED` | `FAILED` | UserOperation 已上链但执行失败 |
| `EXPIRED` | `EXPIRED` | `NOT_ACTIVATED` | finalized 区块时间晚于 `validUntil` 且 nonce 未推进，已释放 nonce 预约，预算保留 |

与本节的差异（实现侧尚未覆盖）：

- 没有 `CONSUMED`：新 ledger 按最大预约成本保守记账，没有实际费用结算，`CONFIRMED` 不代表已完成结算；
- `EXPIRED` 可在预约之后进入（以 finalized 过期证明为前提），比本节表格中“仅 `RESERVED` 之前”的定义更宽，语义上覆盖了本节 `REJECTED` 终态的释放条件；
- `CONFIRMED` 之后发生重组时的回退尚未实现，依赖确认数阈值控制风险。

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
  └─ 在 TimelockController 上持有：PROPOSER / EXECUTOR / CANCELLER
        ↓
TimelockController（自身 DEFAULT_ADMIN_ROLE 仅由 Timelock 合约地址持有）
  └─ 在 SyncNodeFactory 上持有：DEFAULT_ADMIN_ROLE / ADMIN_ROLE / UPGRADER_ROLE
        ↓
SyncNodeFactory
```

Safe 不直接持有 SyncNodeFactory 上的任何角色；所有 Factory 管理与升级操作必须经过 Timelock 延迟。

#### 16.4.1 Timelock 与 Factory 的 admin 放弃要求

OpenZeppelin `TimelockController` 构造函数的可选 `admin` 参数会被授予 `DEFAULT_ADMIN_ROLE`，持有者可不经延迟直接增删 PROPOSER / EXECUTOR / CANCELLER，从而绕过整个 Timelock。因此：

- 部署 `TimelockController` 时 `admin` 参数必须为 `address(0)`；角色变更只能由 Timelock 自身（`address(this)` 默认持有 `DEFAULT_ADMIN_ROLE`）经提案 + 延迟执行；
- 若部署脚本确需临时 admin 完成初始配置，配置完成后必须在同一部署流程内执行 `renounceRole(DEFAULT_ADMIN_ROLE, deployer)`；
- SyncNodeFactory 上的 `DEFAULT_ADMIN_ROLE / ADMIN_ROLE / UPGRADER_ROLE` 移交给 Timelock 后，deployer 及任何 EOA 必须 `renounceRole`；
- 必须明确记录 `minDelay`，以及 EXECUTOR 是否对任意地址开放（`address(0)` 即任何人可执行已到期提案）；
- 部署后必须链上回读并作为证据归档：

```text
Timelock.hasRole(DEFAULT_ADMIN_ROLE, deployer)              == false
Timelock.hasRole(DEFAULT_ADMIN_ROLE, timelock)              == true
Timelock.hasRole(PROPOSER_ROLE / CANCELLER_ROLE, safe)      == true
Timelock.getMinDelay()                                      == 已批准值
Factory.hasRole(DEFAULT_ADMIN_ROLE / ADMIN_ROLE / UPGRADER_ROLE, timelock) == true
Factory.hasRole(任一管理角色, deployer 或任何 EOA)              == false
```

任何一项不满足即阻止主网发布（§22.2）。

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
- silently fallback 到 user-paid gas；
- `permit2Expiration == 0` 或已过期导致激活后授权立即失效；
- 非标准 ERC20（无返回值 / 需先清零）导致激活失败或被错误判定成功；
- Token 代理升级后行为变化（codehash 变化）；
- Timelock / Factory 残留 deployer 或 EOA admin，绕过延迟。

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
| Atomicity | 三调用逐一失败；四调用逐一失败（含失败后恢复原非零 allowance） | 无半完成状态 |
| Permit2 | 真实实现、过期、扣减、撤销、`expiration` 边界（0 / 当前区块 / 超过 policyExpiration） | 符合锁定上游；边界值被拒绝 |
| Token 兼容 | 标准 / 无返回值 / 需先清零 Token；未登记 Token、空白名单、codehash 变化 | 已登记 Token 按 §7.5 成功；其余 Fail Closed |
| 状态机 | §13.4 全部转换、重组回退、reservation 释放条件 | 无非法转换；`ACTIVE` 只来自 `VERIFIED` |
| Policy | 限额、暂停、撤销、recipient | 无越权 |
| Paymaster | Stub/Final、并发、重放、预算 | 错误请求拒绝 |
| Bundler | simulate / submit / timeout / retry | 恢复安全 |
| ERC-4337 | UserOp 成功/失败 | 不误判外层 receipt |
| Readback | ERC20 / Permit2 / Policy | 三方一致 |
| Governance | Safe / Timelock / Factory / UUPS；§16.4.1 角色回读 | 权限链正确；无残留 deployer / EOA admin |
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
- `permit2Expiration == 0`；
- `permit2Expiration <= block.timestamp`；
- `permit2Expiration > policyExpiration`；
- `permit2Expiration <= Plan.expiresAt + minActiveWindow`；
- Call 2 参数与 policyHash 绑定值不一致时 `activateByOwner` 自检 revert；
- 无返回值 Token（B 类）approve 成功被正确识别；
- 返回 `false` 的 approve 导致整体回滚；
- 发行后 ERC20 allowance 变化导致签名前核对失败（`ERC20_ALLOWANCE_CHANGED`）；
- 四调用 Plan 被删去清零调用后 `CANONICAL_PLAN_MISMATCH`；
- 需先清零的 Token 在已有非零 allowance 时经四调用原子激活成功；
- 未登记 Token / D 类 Token / codehash 变化的 Token 被拒绝；
- 四调用变体中 `approve(Permit2, 0)` 失败；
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
- Permit2 lockdown；
- 重组导致 `VERIFIED` 回退到 `RETRY_REVIEW`；
- Paymaster `validUntil` 未过期时尝试释放 reservation 被拒绝；
- Timelock 部署时 `admin != address(0)` 或 deployer 未放弃 admin 被发布检查拦截；
- Factory 上残留 deployer / EOA 角色被发布检查拦截。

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
- `expiration` 边界与 `activateByOwner` 链上自检（§7.3）；
- Token 白名单与登记分类、按 allowance 选择三 / 四调用（§7.5）。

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
- Timelock / Factory admin 放弃与角色回读（§16.4.1）；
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
| 实际 Solidity 编译 | 本地通过（2026-10-19，`forge build`） |
| Storage layout 验证 | PENDING |
| Controlled4337Account 测试 | 本地通过（2026-10-19，`Controlled4337AccountTest`、`Level3Direct4337Test`） |
| Permit2 官方实现集成测试 | 本地通过（2026-10-19，本地 EntryPoint v0.7.0 + 固定的 Sepolia Permit2 runtime fixture）；真实网络 PENDING |
| Atomic rollback 测试 | 本地通过（2026-10-19，三调用与四调用逐一失败回滚） |
| Paymaster Stub/Final 测试 | 本地通过（2026-10-19，受控链 / Bundler 依赖 + 真实本地 Postgres）；真实 Paymaster / Bundler PENDING |
| `expiration` 边界与 `activateByOwner` 自检测试 | 本地通过（2026-10-19） |
| Token 白名单与四调用变体测试 | 本地通过（2026-10-19） |
| 状态机转换与重组回退测试 | 状态转换与安全过期释放本地通过（2026-10-19）；`CONFIRMED` 之后的重组回退未实现，PENDING |
| Timelock / Factory 角色回读 | PENDING |
| Bundler 实测 | PENDING |
| Sepolia E2E | PENDING |
| 独立安全审计 | PENDING |
| 主网批准 | **NOT APPROVED** |

> 不得将“架构原则正确”或“理论可行”标记为工程 `PASS`。
>
> “本地通过”只表示在开发机上执行通过（实现位于 `src/level3/direct4337*.ts`、`contracts/account/Controlled4337Account.sol`、`contracts/level3/Level3PolicySpender.sol`），不等于 §22 的 `BUILD & LOCAL TESTS PASS` Gate：该 Gate 仍需可复现构建、storage layout 报告与独立评审签署。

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
INDEPENDENT PRODUCTION APPROVAL  PENDING
PRODUCTION APPROVED              NOT APPROVED
```

状态表必须与 §22 流程链逐项一一对应，不得省略任何一道 Gate。

### 22.1.1 各 Gate 通过证据

| Gate | 通过所需证据 | 签署方 |
| --- | --- | --- |
| IMPLEMENTATION APPROVED | 本基线文件定稿 | 项目负责人 |
| SOURCE REVIEWED | 锁定 commit；需求 → 源码 → 测试映射表；上游 Permit2 / OZ / EntryPoint commit 与 codehash | 内部安全评审 |
| BUILD & LOCAL TESTS PASS | 可复现构建；storage layout 报告；§18 测试矩阵与 §18.1 负面用例全部 PASS 的报告 | 内部安全评审 |
| SEPOLIA E2E VALIDATED | Phase E 采集清单全部齐备（userOpHash、transactionHash、事件、三方 readback）；三调用与四调用各至少一次成功与一次失败回滚记录 | 内部安全评审 |
| SECURITY AUDIT & REMEDIATION | 独立审计报告；所有 Critical / High 问题关闭及回归证据 | 独立审计方 |
| MAINNET CANDIDATE | 主网部署配置评审；§16.4.1 角色回读脚本与预期结果；Token 白名单（含 codehash）；监控、pause / revoke、incident response 演练记录 | 项目负责人 + 内部安全评审 |
| INDEPENDENT PRODUCTION APPROVAL | 独立于开发团队的生产审批记录，确认以上全部证据可复核 | 独立生产审批人 |
| PRODUCTION APPROVED | 主网部署后的 codehash 与角色回读与候选配置一致 | 独立生产审批人 |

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
- 审计重大问题未关闭；
- `permit2Expiration` 边界校验或 `activateByOwner` 链上自检缺失；
- 存在未登记或 D 类 Token 可进入激活流程；
- Timelock 或 Factory 上残留 deployer / EOA admin 角色；
- 任一 Release Gate 缺少 §22.1.1 所列证据。

---

## 23. 最终决定

**决定：保留现有架构方向，不推倒重来。**

批准在以下前提下继续工程实施与 Sepolia 验证：

- 用户明确知情同意；
- 最小授权；
- Permit2 双层授权；
- 三步原子激活（已有非零 ERC20 allowance 时为先清零的四调用变体）；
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

---

## 附录 A：架构图修图清单（给作图方）

对象：《Level 3 V6.4.2 — Permit2 双层授权、ERC-4337 原子激活与生产治理完整架构图》（16 个板块的单页总览图）。

### A.1 必须修改（与本文档冲突）

| # | 图中位置 | 现状 | 改为 | 依据 |
| --- | --- | --- | --- | --- |
| 1 | 顶部“主链路”一行 | `Direct4337Adapter → Controlled4337Account → Paymaster → Bundler → EntryPoint → 原子批量执行 → Level3PolicySpender` | `Direct4337Adapter → Paymaster(Stub/Final) → 用户签名 → Bundler → EntryPoint → Controlled4337Account.executeBatch → 原子 Batch(ERC20 → Permit2 → Level3PolicySpender) → 链上回读` | 文首主路径；§10.1 |
| 2 | 板块 1 标题 | “实际执行顺序：从左到右”，且 1.3 Controlled4337Account 排在 1.4 Paymaster / 1.5 Bundler / 1.6 EntryPoint 之前 | 二选一：标题改为“组件职责总览（非执行顺序）”；或把 1.3 移到 1.6 EntryPoint 之后、1.7 原子 Batch 之前 | 文首账户位置说明；§10.1 |
| 3 | 板块 7 异常分支 | 只有 `EXPIRED / REJECTED / RETRY_REVIEW / FAILED` | 增加一行“Policy 激活状态”：`SUBMITTED / INCLUDED / RETRY_REVIEW → PENDING_VERIFICATION`，`VERIFIED / CONSUMED → ACTIVE`，`FAILED → FAILED`，`REJECTED → REJECTED`；并注明“ACTIVE 只来自 VERIFIED” | §11.2；§13.4 |
| 4 | 板块 8 EIP-5792 第 3 条 | “不支持时回退” | “不支持时拒绝执行，禁止拆成多笔交易” | §14 |
| 5 | 板块 6 步骤 1–8 | 构建 UserOp 后直接“gas 估算 → 签名提交”，缺 Paymaster 步骤 | 在步骤 1 与签名之间插入“Paymaster Stub（`pm_getPaymasterStubData`）→ gas 估算 → Paymaster Final（`pm_getPaymasterData`）→ 用户签名” | §9；§10.1 |
| 6 | 板块 6 步骤 2 | `gas 估算 / 模拟（bundler_simulate）` | `gas 估算（eth_estimateUserOperationGas）` | ERC-4337 Bundler RPC |
| 7 | 板块 10 治理链 | `Safe 2/3 (ADMIN)` | `Safe 2/3（Timelock 的 PROPOSER / EXECUTOR / CANCELLER）`；Timelock 下标注“持有 Factory 的 DEFAULT_ADMIN / ADMIN / UPGRADER” | §16.4 |
| 8 | 右上角状态徽章 | “Sepolia 测试进行（仅测试网）” | “Sepolia 测试已准许（PENDING）” | §1.2；§21 |
| 9 | 板块 14 发布决策门槛 | 缺 `INDEPENDENT PRODUCTION APPROVAL` | 在 `MAINNET CANDIDATE` 与 `PRODUCTION APPROVED` 之间增加 `INDEPENDENT PRODUCTION APPROVAL — PENDING` | §22；§22.1 |
| 10 | 板块 2 关键不变量第 2 条 | “controller 不是资产所有者” | “controller 不必然等于资产所有者” | §3.1 |

### A.2 必须补充（本次文档新增内容）

| # | 图中位置 | 补充内容 | 依据 |
| --- | --- | --- | --- |
| 11 | 板块 5 Permit2 双层授权 | 在 expiration 说明下增加：`permit2Expiration ≠ 0`、`> block.timestamp`、`≤ policyExpiration`（推荐相等） | §7.3 |
| 12 | 板块 1.9 / 板块 3 第 4 步 | `activateByOwner` 旁标注“链上自检 Permit2 amount / expiration 与 ERC20 allowance，不一致即回滚” | §7.3.2；§8.1 |
| 13 | 板块 1.7 / 板块 3 第 4 步 | 增加脚注：“已有非零 ERC20 授权时使用四调用：approve(0) → approve(amount) → Permit2.approve → activateByOwner，仍为同一笔原子操作” | §7.5.3 |
| 14 | 板块 4 Canonical Plan | 增加字段 `tokenCodeHash`、`currentErc20Allowance`、`minActiveWindow`、`policyVersion`、`accountImplementationId / codehash`；`expiration` 拆为 `permit2Expiration` 与 `policyExpiration`；三条调用字段补 `kind` | §4.3 |
| 15 | 板块 6 Stub 检查列表 | 增加“Token 白名单与 codehash”“expiration 边界” | §9.1 |
| 16 | 板块 10 治理 | 增加一条：“Timelock `admin = address(0)`；deployer 在 Timelock / Factory 上的角色全部放弃并回读” | §16.4.1 |
| 17 | 板块 11 测试矩阵 | 增加“Token 兼容”“状态机”两行 | §18 |
| 18 | 板块 15 安全原则与威胁模型 | 增加“非标准 Token”“expiration = 0”“残留 admin 绕过 Timelock” | §17 |

### A.3 作图验收要求

- 图中所有状态值（`PASS / PENDING / NOT APPROVED`）必须与本文档 §21、§22.1 一致，不得出现比文档更乐观的表述；
- 凡标注“顺序”“时序”的板块，必须与 §10.1 一致；
- 修订后的图在页脚标注“对应文档：Level_3_V6.4.2_Final_Implementation_Baseline.md（2026-10-19 修订）”。
