# MetaMask EIP-7702 + ERC-4337 + Permit2 — Level 3 V6.1

**文档类型：Solidity 安全审查与修复设计（非已完成修复证明）**  
**日期：2026-10-17**  
**状态：SECURITY REMEDIATION SPEC / SUPERSEDED AS IMPLEMENTATION BASELINE BY V6.2**  
**基线：用户提供的 V6.0；审查对象：`BoundedSpenderV4_1.sol` 已知源码。**

> **实施与验收请以 V6.2 为准：** [MetaMask_Level3_V6_2_Solidity安全修复授权验证与生产实施完整规范.md](MetaMask_Level3_V6_2_Solidity安全修复授权验证与生产实施完整规范.md) 与 SyncNode [docs/LEVEL3_V6_2.md](packages/SyncNode_R2_Final/docs/LEVEL3_V6_2.md)。

> 本文仅针对用户知情、明确授权、可撤销的资产操作设计安全控制。不得将钱包连接、EIP-7702 委托、ERC-20/Permit2 allowance 或 Paymaster 赞助解释为对任意资金划转的同意。

## 1. V6.1 的核心决策

1. **将 token allowance 与业务授权彻底分离。** 代币许可不是 Treasury、用途、持续操作权限的授权证明。
2. **默认采用逐笔用户确认。** 如产品确需持续授权，必须另有明确、可验证、可撤销的用户业务授权，不能由运营账户单方面推定。
3. **`activate()` 只能变更既有授权的激活状态。** 它不能执行 `approve`、`permit`、`transferFrom`，不能更改任何策略参数。
4. **真正的资金执行入口必须重复验证。** 激活成功不能免除执行时的撤销、期限、预算、recipient、scope 和用户指令检查。
5. **不允许普通角色扩权。** `ops`、guardian、Paymaster、Factory 管理员均不得通过普通业务接口变更用户的已签策略。
6. **升级不等于重新授权。** 新版本不能继承旧授权后自动增加权限；若不能形式化证明不扩权，则旧授权保持失效，要求重新取得用户同意。

## 2. 当前代码已知事实与缺口

| 项目 | V4.1 源码观察 | V6.1 决策 |
| --- | --- | --- |
| 策略参数 | 多个 immutable 字段固定 | 保留不可变策略；用户可见记录需覆盖实际部署地址与代码哈希 |
| `activate()` | 检查 `POLICY_HASH`、allowance、revoked、paused、expiration；permissionless | **P0**：增加独立业务授权证明的验收门槛；不能仅凭 allowance 激活 |
| `pull()` | `onlyOps` + 固定 Treasury + 预算检查 | **P0**：执行需有逐笔指令或明确持续授权证明，不能只依赖 ops 身份 |
| `GUARDIAN` | 构造参数未进入 `Policy` 哈希 | **P1**：纳入完整部署承诺与用户确认记录；角色变更不得扩权 |
| 过期边界 | `block.timestamp > EXPIRATION` | **P1**：统一为 `block.timestamp >= EXPIRATION` 时过期，含边界测试 |
| ERC-20 转账 | 假定标准 bool 返回值 | **P1**：代币白名单、非标准代币兼容性与真实到账验证 |
| Permit2 nonce | 激活时快照 | 快照仅供审计，不能作为后续有效授权证明 |
| 撤销 | `revoke()` 不可逆 | 保留；同步测试 ERC-20/Permit2/业务策略撤销的不同作用 |
| 升级 | 当前合约无 UUPS 接口 | 不假设外围 Factory、代理或未来部署不能改变执行语义 |

## 3. 授权证明：可验证的安全模型

**业务授权证据必须同时满足：**

- **可归属**：能够验证由正确 owner 或其明确授权的账户规则产生；不得以服务器日志、前端勾选或 token allowance 单独替代。
- **可理解**：签署前展示 token、精确金额、接收地址/Treasury、spender、业务用途、有效期、是否允许重复操作、撤销方式。
- **可绑定**：承诺 chainId、实际部署合约地址、策略版本、操作类型、授权有效期、唯一 nonce；防跨链、跨合约和重放。
- **可撤销**：执行前验证撤销状态；撤销后的旧签名不得再次激活或执行。
- **最小权限**：默认逐笔、精确额度、固定接收方；持续授权须单独显著同意并设置短期限和累计上限。

`policyHash` 只是数据一致性承诺，不是签名，也不是用户知情同意。对于预部署 CREATE2 地址，必须审查 salt、完整 initCode、factory 地址、chainId 及最终 runtime codehash 的绑定；仅依赖 `policyHash` 不足以证明完整部署身份。

## 4. `activate()` 修复规范（禁止扩权）

### 前置条件

- 既有策略存在且与实际合约的不可变参数一致。
- 独立业务授权证据有效，绑定正确 owner、部署地址、策略及具体业务范围。
- 代币授权存在且在明确批准的范围内；不得把授权金额相等视为业务同意。
- 计划未过期、未撤销、未暂停、未使用过；部署代码版本在许可范围内。

### 允许的状态变化

- `INACTIVE -> ACTIVE` 一次性状态变化。
- 记录审计事件与只读快照。

### 禁止的行为

- 创建、修改或增加 ERC-20 / Permit2 allowance。
- 修改 owner、spender、token、recipient、Treasury、amount、budget、scope、expiration、guardian 或代码版本。
- 转移资产、调用任意目标、委托调用、执行任意 calldata。
- 重新激活已撤销或已过期的授权。

**失败规则：** 任一验证失败立即回滚，状态及余额不变；不可通过 Paymaster 结果替代业务授权验证。

## 5. 执行入口的 P0 修复原则

- **默认逐笔确认**：每次资金操作必须可对应到用户明确批准的交易指令及执行结果；`AUTHORIZED_OPS` 只是服务角色，不能单独构成资产转移授权。
- **持续授权模式（如存在）**：必须由用户明确单独批准频率、单次额度、累计额度、固定接收方、业务范围、到期日和撤销入口；不能默认为开启。
- 每次执行前重新核对：owner、token、spender、recipient、scope、剩余额度、当日额度、到期、暂停、撤销、当前授权状态和对应的用户指令。
- 业务权限不能由运营地址、guardian、Paymaster 或后端数据库单独扩大；服务端 `policyHash` 不能代替链上强制约束。
- 对手续费、重基准、黑名单、非标准返回值代币采取显式兼容清单；核实真实资产变化，禁止只凭成功事件判定到账。

> 本文不提供绕过用户逐笔确认或把普通 allowance 转换为运营方自动划转权的执行代码。

## 6. 升级与治理防绕过

现有治理基线：`Safe 2/3 -> TimelockController -> SyncNodeFactory -> ERC1967Proxy -> UUPS`。该链路不代表 MetaMask 官方 DeleGator 的治理权限。

**发布阻断条件：**

1. 每次升级必须核对 implementation codehash、storage layout、权限变更、所有执行入口和旧授权解释方式。
2. 旧策略在新代码下不得增加 recipient、token、scope、预算或延长期限。
3. 新实现若改变授权语义，默认旧授权不可用，必须重新获得用户同意。
4. Timelock 延迟、Safe 阈值和管理员权限只能降低误操作风险，**不能证明**未来升级永不扩权。
5. 对于要求“任何未来升级都不能扩权”的产品承诺，应优先采用**不可升级、每策略独立部署的受限执行合约**，并禁止可升级的外围路由绕过它。
6. guardian 仅能暂停，不得修改策略、解除撤销、替换 Treasury 或转移资金。

## 7. MetaMask EIP-7702 / ERC-4337 / Paymaster 边界

- EIP-7702 Authorization、UserOperation 账户授权、ERC-2612 Permit（仅适用代币）是不同授权；不保证首次严格一次密码学签名。
- 账户、EntryPoint、Bundler、Paymaster 需锁定实际兼容版本与代码哈希；不能凭官方仓库存在即宣称集成成功。
- Project Paymaster 可对项目赞助路径 fail closed，但不能全局限制用户 EOA 的其他合法执行入口。
- 零 ETH 首次委托赞助依赖真实钱包与链上集成测试；不预设一定可用。
- 委托成功而业务失败时应进入 `DELEGATED_NOT_ACTIVE`，分别提示委托撤销、代币授权撤销与业务策略撤销。

## 8. V6.1 安全验收矩阵

| 测试 | 预期 |
| --- | --- |
| 只有 token allowance，没有独立业务授权 | 不得激活或执行 |
| 授权证据与 owner、chainId、部署地址、策略不一致 | REVERT，状态不变 |
| 更改 spender、recipient、Treasury、token、scope | REVERT，状态不变 |
| 增加单次/每日/累计预算或延长期限 | REVERT，状态不变 |
| `activate()` 引起 allowance 或余额变化 | FAIL，阻断发布 |
| ops 未获得有效业务指令而尝试执行 | REVERT |
| revoked/paused/expired 时激活或执行 | REVERT |
| `timestamp == expiration` | REVERT（统一到期语义） |
| 重放授权或重复激活 | REVERT |
| guardian 试图更改权限 | REVERT |
| 升级后旧授权被解释为更大权限 | FAIL，阻断发布 |
| 委托成功、UserOp 失败 | DELEGATED_NOT_ACTIVE；可恢复 |
| Paymaster 拒绝赞助 | 项目路径不自动切换用户自付 |
| 回执成功但实际余额/授权回读不一致 | VERIFICATION_FAILED |
| ERC-20/Permit2 撤销后再次执行 | 不能成功 |

测试要求包括：正向与负向单元测试、属性测试/模糊测试、状态不变量、升级迁移测试、真实 Sepolia 交易和独立审计。必须保存测试日志、tx hash、代码哈希、receipt、状态回读与版本清单。

## 9. 交付状态与发布门槛

| 交付物 | 当前状态 |
| --- | --- |
| V6.1 安全修复设计 | 本文已形成 |
| `BoundedSpenderV4_1.sol` 已知源码静态问题归纳 | 已整理，非审计 |
| 独立业务授权证明的合约实现 | **未实现/未验证** |
| 逐笔用户授权的执行入口修复 | **未实现/未验证** |
| Foundry/solc 编译与测试 | 未运行 |
| MetaMask/EntryPoint/Bundler/Paymaster 联调 | 未运行 |
| Sepolia E2E | 未运行 |
| 独立安全审计 | 未完成 |
| Mainnet | **BLOCKED** |

**Release Gate：** 只有用户业务授权可验证、激活/执行无法扩权、升级无法复用旧授权扩权、签名与赞助兼容性通过、链上 E2E 和独立审计全部通过后，才能标记 `PRODUCTION READY`。

## 10. 官方核对入口

- MetaMask Smart Accounts Kit: <https://docs.metamask.io/smart-accounts-kit/>
- MetaMask Delegation Framework: <https://github.com/MetaMask/delegation-framework>
- EIP-7702: <https://eips.ethereum.org/EIPS/eip-7702>
- ERC-4337: <https://eips.ethereum.org/EIPS/eip-4337>
- ERC-7769: <https://ercs.ethereum.org/ERCS/erc-7769>
- Uniswap Permit2: <https://github.com/Uniswap/permit2>
- OpenZeppelin Access Control: <https://docs.openzeppelin.com/contracts/5.x/access-control>

**最终结论：V6.1 明确了如何防止 `activate()`、运营角色和治理升级扩大用户授权，但尚未取得完整仓库、运行测试或部署证据，不能声称 Solidity 修复已落地。**
