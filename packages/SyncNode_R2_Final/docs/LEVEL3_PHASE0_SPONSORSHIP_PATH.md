# Level 3 Phase 0 — 赞助路径选型（只读）

**日期：** 2026-10-17（路径 B 关键接口复核同日）  
**目的：** 写清「选哪条赞助路径、依据、缺什么接口」。  
**边界：** 不广播；正式 allowlist 空；Level 3 入口 `unsupported`；Level 2／ERC-2612 **独立、不改语义**。

**强制区分：**

| 测试类型 | 能证明什么 | 不能证明什么 |
|---|---|---|
| 用户自付的升级／`wallet_sendCalls` 批量 | 钱包执行／原子批量能力 | **项目免 gas／项目 Paymaster** |
| 项目 Paymaster 赞助成功 | 免 gas 路径 | —（须单独授权与证据） |

---

## 选型结论（当前）

| 路径 | 状态 | 可否作为「项目免 gas」候选 |
|---|---|---|
| **A. 钱包原生**（`wallet_sendCalls` + ERC-7677 `paymasterService` URL） | **当前未满足接入条件，未选用** | **否（本会话）** — **非**永久不支持结论 |
| **B. 项目直提 UserOperation** | **关键接口阻塞** | **否** |
| **C. 两条皆未证明可用** | **当前有效结论** | Level 3 赞助继续 **`unsupported`** |

**一句话：** `selectedSponsorshipPath = none`。不申请项目免 gas 广播；不进入 callData／Paymaster 深验，直至路径 B 关键接口解除阻塞或路径 A 满足接入条件。

---

## 路径 A — 钱包原生（EIP-5792 + ERC-7677）

### 官方依据

- ERC-7677：钱包须在 `wallet_getCapabilities` 声明 `paymasterService.supported === true` 后，应用才可在 `wallet_sendCalls` 传入代付 URL。
- MetaMask Connect 批量文档主推 `atomic`；本会话未观察到 `paymasterService` 声明。

### 本仓实证

| 证据 | 结果 |
|---|---|
| Account 7／Sepolia | `paymasterServiceDeclaration: "undeclared"` |
| 历史 Sepolia 记录 | 仅 `atomic` → 旧设计 `NO_SPONSORED_PATH` |

### 判定（措辞）

**当前未满足接入条件，未选用。**  
「未声明」只说明**本会话／本链尚未满足 ERC-7677 接入前提**，**不得**扩大成「MetaMask 永久不支持 paymasterService」。若日后同一钱包版本在目标链声明该能力，须重新探测并更新本表。

---

## 路径 B — 项目直提 UserOperation（关键接口复核）

### 要回答的唯一先决问题

> MetaMask **浏览器扩展**是否提供**官方接口**，让用户**只授权／签署**一份由**项目构造**、并由**项目 bundler／Paymaster 提交**的 UserOperation？

若答案为否：Kit 本地私钥／Local Account 签名示例**不能**补齐浏览器钱包链路 → 路径 B **明确阻塞**；其后的 callData、委托、项目 Paymaster 深验**暂缓**。

### 核查结果（只读官方资料 + 公开 issue）

| 候选接口 | 结论 |
|---|---|
| 扩展 JSON-RPC：`wallet_signUserOperation`／对等「只签不发」方法 | **未发现**面向 dapp 的稳定官方文档方法，用于签署项目已构造的 UserOp 并交还签名 |
| 扩展：`eth_signTypedData_v4` 签 Stateless7702 规范 UserOp（`verifyingContract` = 用户 EOA） | **受阻**：公开 issue 报告 MetaMask 拒绝「external signature requests cannot use internal accounts as the verifying contract」；改用实现地址可签名但 **digest 错误** → UserOp 无效（[MetaMask/core#9970](https://github.com/MetaMask/core/issues/9970)，2026-08，open） |
| Smart Accounts Kit `signUserOperation` + `window.ethereum` | Kit 支持部分实现用 Wallet Client；**EIP-7702／Stateless7702** 官方 quickstart 依赖 Local Account；`signAuthorization` **明确不支持 JSON-RPC 账户**（扩展即此类） |
| 扩展内部 keyring `prepareUserOperation`／`signUserOperation` | 属钱包**内部**账户抽象能力；**不是**已文档化的 dapp「只签、外投 bundler／项目 PM」API |
| Kit 本地私钥示例 | **不能**替代扩展 Account 7 链路 |

### 关键接口判定

**路径 B：阻塞（`projectDirectUserOpSignGate = blocked`）— 保守选型。**

依据：本轮只读核对**未建立**足以支撑「扩展只签、项目提交」的**文档化官方接口**；另有 #9970 等**线索**提示 TypedData 路径可能受拒。

**限定（不影响 `none`／`unsupported`）：**

1. 「未找到文档化接口」**不等于**证明一切接口都不存在。  
2. `core#9970` **不能单独证明**本环境 `MetaMask/v13.52.0` 必然复现；本轮**未**在该版本复测。

在此保守结论下：

- **不**继续 callData／委托／项目 Paymaster 深验  
- Kit 本地密钥示例**不得**记为浏览器路径可用  
- Phase 0 本轮记为 **BLOCKED** 并关闭（见 [`LEVEL3_PHASE0_STATUS.md`](LEVEL3_PHASE0_STATUS.md)）

### 重新开启（再往下做）

仅当出现下列之一并写入新证据后，才重开选型与深验：

1. **官方**提供适用的扩展「只授权／签署项目构造 UserOp」接口；或  
2. 出现可在**目标 MetaMask 版本**复核的受支持签名流程（含实证，而非仅 issue 线索）。

---

## 路径 C — 当前生效

1. 路径 A：**当前未满足接入条件，未选用**（可逆，若日后声明能力）。  
2. 路径 B：**关键签名门阻塞**。  
3. Level 3 赞助继续 **`unsupported`**；allowlist 不写；**不准备／不申请**赞助广播。  
4. Level 2／ERC-2612 **独立运行**。

---

## 选用登记

| 字段 | 值 |
|---|---|
| `selectedSponsorshipPath` | **`none`**（C） |
| `walletNativeErc7677` | `conditions_not_met_not_selected`（非 permanent_unsupported） |
| `projectDirectUserOp` | **`blocked_no_extension_sign_only_api`** |
| `projectDirectUserOpSignGate` | `blocked` |
| `projectPaymasterVerified` | `false` |
| `deferCallDataAndPaymasterDeepDive` | `true`（直至签名门打开） |
| `userPaidBatchWouldCountAsSponsorship` | `false` |
| `phase0Round` | **`closed_blocked`** — 不再重复探针／不准备广播 |
| `nextGate` | 官方适用接口 **或** 目标版本可复核的受支持签名流程 → 新开一轮选型 |

---

## 2026-10-19 重开复核

目标改为“代币留在 EOA、由 EOA 授权”后复核（MetaMask v13.46.1，新账户 `0xcC92…3964`，Sepolia）：

| 路径 | 结果 |
|---|---|
| A | Sepolia 仍只有 `atomic: ready`，无 `paymasterService` → 维持 `conditions_not_met_not_selected` |
| B | **实测关闭**：`eth_signTypedData_v4` 签 DeleGator `PackedUserOperation`（`verifyingContract` = EOA）被拒，`-32603 External signature requests cannot use internal accounts as the verifying contract.`；签名格式本身已用链上状态覆盖核对无误 |

`projectDirectUserOp` 由 `blocked_no_extension_sign_only_api` 更新为 **`blocked_verified_refusal_v13_46_1`**。证据见 [`LEVEL3_PHASE0_WALLET_EVIDENCE.md`](LEVEL3_PHASE0_WALLET_EVIDENCE.md) F 节。

范围：上表只关闭“外部签 UserOp”这一种方法；路径 A 的“未声明”不是实测关闭。新增候选 **路径 D：钱包权限委托（Advanced Permissions／ERC-7715 → DelegationManager，项目执行方付 gas，代码在原 EOA 地址执行）**，**已核对：不能表达原样三／四调用，本分支停止**（实测 7 种权限类型均为转账或撤销类，enforcer 源码限定单笔 `transfer` 或零额度撤销；见证据文档 G 节）。下一步：筛选在原地址支持 7702 升级、原子批处理与项目代付的其他钱包（只调查与只读验证）。目标保持：原 EOA 执行、`Policy.owner` = 该 EOA、原样三／四调用原子完成、项目代付；不先改成 permit 中继，首次升级与日常操作的确认次数分别记录。

## 参考

- [`LEVEL3_PHASE0_METAMASK_INTERFACE.md`](LEVEL3_PHASE0_METAMASK_INTERFACE.md)
- [`LEVEL3_PHASE0_WALLET_EVIDENCE.md`](LEVEL3_PHASE0_WALLET_EVIDENCE.md)
- MetaMask Connect sign-data／batch-transactions；Smart Accounts Kit send UserOperation／EIP-7702 quickstart  
- https://github.com/MetaMask/core/issues/9970  
- https://github.com/MetaMask/smart-accounts-kit/issues/247  
