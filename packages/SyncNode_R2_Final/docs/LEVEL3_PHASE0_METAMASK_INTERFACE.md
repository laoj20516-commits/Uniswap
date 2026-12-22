# Level 3 Phase 0 — MetaMask 官方接口只读核对

**日期：** 2026-10-17  
**依据：** MetaMask 文档 + Delegation Framework Deployments + 本仓 Account 7 浏览器证据 + 既有 Sepolia 只读核对（`SEPOLIA_DEPLOY.md`）  
**边界：** 只读；**不广播**；正式 allowlist 空；Level 3 入口 `unsupported`；Phase 0 **整体未通过**。

浏览器只读能力采集（`atomicStatus: ready` 等）已完成，见 [`LEVEL3_PHASE0_WALLET_EVIDENCE.md`](LEVEL3_PHASE0_WALLET_EVIDENCE.md)。本文不再重复探测那四个字段。

---

## 1. 官方执行链路（EIP-5792）

来源：[wallet_getCapabilities](https://docs.metamask.io/metamask-connect/evm/reference/json-rpc-api/wallet_getCapabilities/)、[wallet_sendCalls](https://docs.metamask.io/metamask-connect/evm/reference/json-rpc-api/wallet_sendCalls/)、[batch transactions](https://docs.metamask.io/metamask-connect/evm/guides/send-transactions/batch-transactions/)

| 步骤 | 方法 | 本仓状态 |
|---|---|---|
| 能力查询 | `wallet_getCapabilities` | **已证**（Account 7 / Sepolia → `atomic: ready`） |
| 原子批量提交 | `wallet_sendCalls`（文档示例 `version: "2.0.0"`，`atomicRequired`，`calls[]`） | **未调用**（冻结边界禁止 send） |
| 状态回读 | `wallet_getCallsStatus` | **未调用** |
| `ready` 语义 | 用户批准后经 **EIP-7702** 升级为 MetaMask smart account，再原子执行 | 与探针 `requiresUserApprovalForUpgrade: true` 一致 |

**签名／编码（文档层，非本会话实测 payload）：**

- 执行入口是 **`wallet_sendCalls` 的 calls 数组**，不是 `personal_sign`／随意 TypedData 冒充批量。
- 升级发生在用户批准 `wallet_sendCalls`（或等价升级 UX）时；账户变为指向 MetaMask 委托实现的 7702 EOA。
- 若已升级为**第三方**智能账户，官方说明当前**不**支持对该账户做 atomic batch。

---

## 2. 官方委托实现（EIP-7702）

| 项 | 值 | 来源 |
|---|---|---|
| 实现名 | `EIP7702StatelessDeleGator` | MetaMask Delegation Framework |
| Sepolia／多链确定性地址 | `0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B` | [Deployments.md v1.3.0](https://github.com/MetaMask/delegation-framework/blob/main/documents/Deployments.md) |
| DelegationManager | `0xdb9B1e94B5b69Df7e401DDbedE43491141047dB3` | 同上 |
| 本仓只读复核（2026-10-13） | `NAME()` / `VERSION()=1.3.0`；`entryPoint()` = v0.7；`delegationManager()` 匹配 | [`SEPOLIA_DEPLOY.md`](SEPOLIA_DEPLOY.md) |
| Account 7 当前委托 | **尚未设置** | CLI probe `code=null` |

Smart Accounts Kit 文档将同一实现用作 `EIP7702StatelessDeleGatorImpl`／`Implementation.Stateless7702`；Kit 侧 `signAuthorization` 路径与扩展内 `wallet_sendCalls` 升级路径**不同**，且文档注明部分授权 API **不支持 JSON-RPC 账户**。

**结论（接口层）：** MetaMask 扩展「atomic ready → 用户批准升级」路径绑定的是 **MetaMask 自家 DeleGator 实现**，**不是**任意项目自定义委托地址。不能把「能升级」解读为「能签任意 delegate 的原始 7702 authorization」。

---

## 3. EntryPoint 对接（文档 + 链上只读）

| 项 | 值 |
|---|---|
| MetaMask DeleGator `entryPoint()`（Sepolia 已读） | `0x0000000071727De22E5E9d8BAf0edAc6f37da032`（EntryPoint v0.7） |
| 本仓 Level 3 意图 EntryPoint | 同址（`LEVEL3_ENTRY_POINT_V07`） |

**接口层判定：** EntryPoint **地址一致**，具备「同一 EP 合约」候选兼容性。  
**仍未证明：** 经 MetaMask 升级后的账户，能否用**项目 bundler／项目 UserOperation 形状**完成一次成功赞助；`validateUserOp`／callData（含 ERC-7579 `execute`）编码是否与项目适配器一致。

既有文档（`SPONSORED_PERMIT2_V2.md`）曾记录：DeleGator callData 解码依赖 ERC-7579 `execute(bytes32 mode, bytes)`，**尚未用真实 MetaMask UserOp 样本锁定**。

---

## 4. Paymaster 对接（关键）

| 证据 | 含义 |
|---|---|
| Account 7 Sepolia capabilities：**无** `paymasterService` | 记为 **`undeclared`**（已证） |
| MetaMask 文档 atomic 流程 | 描述升级 + `wallet_sendCalls`；**未**在本探针中声明 ERC-7677 `paymasterService` |
| 本仓历史 Sepolia 实测（`SEPOLIA_DEPLOY.md`） | MetaMask 只报 `atomic`，不报 `paymasterService` → 旧 V2「钱包驱动赞助」对 MetaMask 走 `NO_SPONSORED_PATH` |

**接口层判定：**

1. **不能**依赖 `wallet_sendCalls` + `capabilities.paymasterService.url = 项目 Paymaster` 作为 MetaMask Level 3 赞助入口（当前能力未声明）。
2. **不能**据此断言「所有代付方式都不可用」——仍可能存在 **dapp／后端组 UserOp → bundler → 项目 Paymaster** 的路径，但那是**另一条集成**，且须广播授权后才能端到端证明。
3. `projectSponsorshipVerified` 保持 **`false`**。

---

## 5. 与 Level 3 产品假设的对照

| Level 3 需要证明的项 | MetaMask 官方接口结论 | Phase 0 |
|---|---|---|
| 钱包原子批量能力 | Sepolia `atomic: ready`（需用户批准升级） | 浏览器侧 **已记录** |
| 委托实现可识别且可 allowlist | 官方升级 → `0x63c0…E32B`（候选）；**非**任意自定义 impl | 候选已知；**未**写入正式 allowlist |
| owner == executionAccount | 7702 后仍为同一 EOA 地址执行 | 模型上符合；链上未设委托故未观测 |
| 签名方式 | 官方路径：`wallet_sendCalls`（+ 升级授权）；非 personal_sign 冒充 | **payload 未采** |
| 批量编码 | EIP-5792 calls；升级后链上可能再经 DeleGator／7579 execute | **未采** |
| 项目 EntryPoint | 地址与 DeleGator 锁定的 v0.7 **一致（候选）** | 接口候选；**E2E 未证** |
| 项目 Paymaster | 钱包 **未声明** paymasterService；UserOp＋项目 PM **未证** | **阻塞赞助验收** |
| 任意 7702 auth／项目自有委托／项目直接 UserOp | 官方扩展路径 **不保证** | **未证** |

---

## 6. 接入判断（只读，不放行）

赞助路径正式选型见 [`LEVEL3_PHASE0_SPONSORSHIP_PATH.md`](LEVEL3_PHASE0_SPONSORSHIP_PATH.md)：

- **A（钱包 ERC-7677）**：**当前未满足接入条件，未选用**（非永久不支持）。  
- **B（项目直提 UserOp）**：**扩展只签／授权项目构造 UserOp 的官方接口门阻塞** → **未选定**。  
- **当前：`selectedSponsorshipPath = none`**，Level 3 赞助继续 `unsupported`。

**在未获广播授权且路径未选定前不得做的：**

- 触发升级／`wallet_sendCalls`／设置 7702 委托（含用户自付，除非另授且标 `sponsorship: false`）  
- 写入正式 allowlist  
- 接通 Stub→estimate→Final→send  
- 开放 Level 3 用户入口  
- 将用户自付批量记为项目免 gas PASS

---

## 7. 参考链接

- https://docs.metamask.io/metamask-connect/evm/reference/json-rpc-api/wallet_getCapabilities/
- https://docs.metamask.io/metamask-connect/evm/reference/json-rpc-api/wallet_sendCalls/
- https://docs.metamask.io/metamask-connect/evm/guides/send-transactions/batch-transactions/
- https://docs.metamask.io/smart-accounts-kit/development/get-started/smart-account-quickstart/eip7702/
- https://github.com/MetaMask/delegation-framework/blob/main/documents/Deployments.md
- 本仓：[`LEVEL3_PHASE0_WALLET_EVIDENCE.md`](LEVEL3_PHASE0_WALLET_EVIDENCE.md)、[`SEPOLIA_DEPLOY.md`](SEPOLIA_DEPLOY.md)、[`LEVEL3_V6_2.md`](LEVEL3_V6_2.md)
