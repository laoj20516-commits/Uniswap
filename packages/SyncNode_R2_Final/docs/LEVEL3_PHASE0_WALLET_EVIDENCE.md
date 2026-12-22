# Level 3 Phase 0 — 真实钱包只读证据日志

**边界：** 正式 allowlist 为空；Level 3 用户入口继续 `unsupported`；**无广播授权**。

## 状态总览

| 阶段 | 状态 |
|---|---|
| A/B 身份 + CLI 链上只读 | **完成** |
| C 浏览器只读能力采集 | **完成**（2026-10-17T01:27:23Z；**不必再重复**探测四目标字段） |
| MetaMask 官方委托／签名／执行接口核对 | **完成（只读文档+既有链上读）** — [`LEVEL3_PHASE0_METAMASK_INTERFACE.md`](LEVEL3_PHASE0_METAMASK_INTERFACE.md) |
| 赞助路径选型 | **`none`（C）** — A=`conditions_not_met_not_selected`；B=`blocked_no_extension_sign_only_api` |
| 项目 EntryPoint／Paymaster **端到端** | **未证**；B 签名门未开前不深验；不申请赞助广播 |
| Phase 0 整体 | **BLOCKED（扩展签名接口缺口）— 本轮关闭** → [`LEVEL3_PHASE0_STATUS.md`](LEVEL3_PHASE0_STATUS.md) |
| allowlist／广播 | **冻结**；不准备广播；不重复探针 |

## A. 固定身份 — 完成

| 项 | 值 |
|---|---|
| Owner | `0x87F0961C6E4e40948B222d247d7cCB102629A059`（Account 7） |
| chainId | `11155111`（Sepolia） |
| 钱包 | MetaMask `v13.52.0` |

## B. 链上只读 — 完成

| 项 | 值 |
|---|---|
| allowlist | `0` |
| delegation | **尚未设置**（≠ 钱包不支持） |
| EntryPoint／Paymaster E2E | 未证 |

## C. 浏览器只读能力 — 完成（终稿）

```json
{
  "atomicStatus": "ready",
  "requiresUserApprovalForUpgrade": true,
  "paymasterServiceDeclaration": "undeclared",
  "projectSponsorshipVerified": false,
  "formalLevel3RemainsUnsupported": true
}
```

权威 raw：`0xaa36a7.atomic.status = "ready"`。`evidenceGaps` 仍有效（委托 payload／UserOp／项目 PM 等）。

## D. 官方接口核对摘要（详见专用文档）

| 项 | 只读结论 |
|---|---|
| 执行接口 | `wallet_getCapabilities` → `wallet_sendCalls` → `wallet_getCallsStatus` |
| 委托实现（升级后） | 候选 `EIP7702StatelessDeleGatorImpl` `0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B` |
| EntryPoint | DeleGator 锁定 v0.7，与项目意图地址**一致（候选）**；E2E 未证 |
| Paymaster | 钱包 **未声明** `paymasterService`；**不能**走 ERC-7677 钱包代付 URL；项目 PM 须另路径且未证 |
| 任意自定义 7702 delegate | **不**由扩展 atomic 升级路径保证 |

## E. 本轮关闭

- Phase 0：**BLOCKED**；`selectedSponsorshipPath = none`；正式路径 **`unsupported`**。
- **限定：** 未找到文档化接口 ≠ 一切接口不存在；`core#9970` ≠ 已证明 `v13.52.0` 必现。
- **重开：** 官方适用接口，或目标版本可复核的受支持签名流程。
- Level 2／ERC-2612：独立运行。不再重复探针；不准备广播。

## F. 重开复核（2026-10-19，目标改为“代币留在 EOA、由 EOA 授权”）

背景：Direct4337 独立执行账户路径不满足该目标（见 `SEPOLIA_DEPLOY.md` 的 Scope correction），按路线一先做同地址 EIP-7702 最小能力复核，不开发。

| 项 | 值 |
|---|---|
| Owner | `0xcC92e091ac11dE11E36E31C605f1403D4C603964`（新建 MetaMask 账户，nonce 0，无代码，0 ETH，20 USDC） |
| 钱包 | MetaMask `v13.46.1`（早于本文 A 节的 v13.52.0） |
| 采集时间 | 2026-10-19T10:56:26Z，`phase0-browser-probe.html`（只读，未调用发送方法） |
| Sepolia `0xaa36a7` | 仅 `atomic.status = "ready"`；**无** `paymasterService`、`alternateGasFees`、`auxiliaryFunds` |
| 主网 `0x1`（对照） | `atomic: ready`、`alternateGasFees.supported`、`auxiliaryFunds.supported`；同样无 `paymasterService` |
| 路径 A（ERC-7677 钱包代付） | 仍 **`conditions_not_met_not_selected`**（与 v13.52.0 结论一致） |
| USDC `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` | EIP-2612：`version()="2"`，`DOMAIN_SEPARATOR` 与标准域吻合，`nonces(owner)=0`；可升级代理，实现 `0xda317c1d3e835dd5f1be459006471acaa1289068`；对 Permit2 授权为 0 |
| DeleGator UserOp 签名格式（链上核对） | 域 `EIP7702StatelessDeleGator`／`"1"`，`verifyingContract` = EOA；`PackedUserOperation(...,address entryPoint)`；状态覆盖（7702 designator 与 runtime code 两种）下 `getPackedUserOperationTypedDataHash` 与本地 `hashTypedData` 一致 |

路径 B 签名门复测：`scripts/level3-7702-sign-gate.html`（只调用 `eth_signTypedData_v4`；gas 字段全 0、callData 为空、随机 nonce key，不可上链），结果由 `scripts/level3SignGateVerify.ts` 只读核验。

| 时间 | 变体 | 结果 |
|---|---|---|
| 2026-10-19T11:08:31Z | `verifyingContract` = EOA | **拒绝**：`code -32603`，未出现签名弹窗；错误文本未采到（页面当时把错误对象记成 `[object Object]`，已修正后待重采） |
| 2026-10-19T11:13:01Z | `verifyingContract` = EOA（重采） | **拒绝**：`code -32603`，`External signature requests cannot use internal accounts as the verifying contract.`；抛出于 `newUnsignedTypedMessage`（`processTypedMessageV4`），20 ms，无确认界面。存档 `work/level3-sign-gate/2026-10-19T11-13-01Z-eoa.json` |
| 2026-10-19T11:31:40Z | `verifyingContract` = EOA（第三次） | 同一错误复现，31 ms，无确认界面 |
| 未采 | 对照：`verifyingContract` = DeleGator 实现 | 不再需要：错误文本已直接说明拒绝原因是 verifyingContract 为钱包内部账户 |

**结论（v13.46.1／Sepolia），范围严格限定：**

- 已实证：MetaMask 拒绝 dapp 通过 `eth_signTypedData_v4` 签署 `verifyingContract` = 用户 EOA 的 DeleGator `PackedUserOperation`。这套“项目构造 UserOp、钱包外部签名”的方法停止；改 `verifyingContract` 会改变摘要，不是解法。
- 未声明 `paymasterService` 仅表示本次查询未确认该能力，**不等于**所有项目付费的执行方式都已实测关闭。
- **尚未核对：** MetaMask 正式的权限委托接口（Advanced Permissions／ERC-7715，钱包内部授权、返回权限凭证、由项目执行方经 DelegationManager 兑现）。该接口与本节被拒的签名方式不同，见下文 G 节。
- 普通代理或可升级合约不能替 EOA 执行原样三／四调用：外部合约看到的 `msg.sender` 是代理；`delegatecall` 不改变发起调用的地址。要让 token／Permit2／PolicySpender 看到的调用者是 `0xcC92…3964`，代码必须在该地址本身执行（当前仍需 EIP-7702）。
- 限定：MetaMask v13.46.1 扩展、Sepolia；其他钱包或版本须实测，不得凭版本号推定。

## G. 路径 D：MetaMask Advanced Permissions（ERC-7715）能否表达精确三／四调用

目标不变：原 EOA 执行、`Policy.owner` = 该 EOA、原样 `approve(Permit2)` → `Permit2.approve` → `activateByOwner`（已有授权时先清零）原子完成、项目执行方付 gas。

**文档与合约源码核对（2026-10-19，只读）：**

| 依据 | 内容 |
|---|---|
| [Advanced Permissions 概念页](https://docs.metamask.io/smart-accounts-kit/concepts/advanced-permissions/) | 扩展只签预定义权限类型；“Regular delegations cannot be signed through the MetaMask extension”。被授权方（session account）经 DelegationManager `redeemDelegations` 兑现；用户须已升级为 MetaMask smart account |
| [Supported Advanced Permissions](https://docs.metamask.io/smart-accounts-kit/development/get-started/supported-advanced-permissions/) | MetaMask 生产版：ERC-20 allowance（≥ v13.32.1）、ERC-20 periodic／stream（≥ v13.23.0）、原生代币三种；token approval revocation 生产版一栏为空 |
| Kit 文档 Execution modes | “the Delegation Framework currently does not include any `Batch` compatible caveat enforcers” |
| Function call scope（`allowedTargets`／`allowedMethods`／`exactCalldata`） | 能限定目标、方法、精确 calldata，但属于 dapp 构造、用户签名的普通委托——扩展不签 |
| `ERC20TransferAmountEnforcer.sol`／`ERC20PeriodTransferEnforcer.sol`（delegation-framework `main`） | `beforeHook` 强制 `onlySingleCallTypeMode`、`onlyDefaultExecutionMode`；`target == token`；`selector == IERC20.transfer`；calldata 长度 68 |

**钱包实测（2026-10-19T11:33:48Z，v13.46.1，`0xcC92…3964`，只读，未请求授权）：** `wallet_getSupportedExecutionPermissions` 在 Sepolia 返回 7 种：`native-token-{stream,periodic,allowance}`、`erc20-token-{stream,periodic,allowance}`、`token-approval-revocation`；`ruleTypes` 仅 `expiry`／`redeemer`／`payee`（revocation 无 `payee`）。`wallet_getGrantedExecutionPermissions` = `[]`。无函数调用类或自定义类型。存档 `work/level3-sign-gate/2026-10-19T11-33-48Z-erc7715-supported.json`。与文档出入：文档表格中 revocation 的 MetaMask 生产版一栏为空，实测已支持。

**`ApprovalRevocationEnforcer.sol` 核对：** 同样 `onlySingleCallTypeMode`／`onlyDefaultExecutionMode`、`value == 0`；只放行 ERC-20 `approve(spender, 0)`（amount 必须为 0）、Permit2 `approve(token, spender, 0, 0)`、`lockdown`、`invalidateNonces`——全部为“减少权限”的调用。最多覆盖四调用中的 `approve(Permit2, 0)` 一步，且不能与其余调用同批原子执行。

**定稿判定：** 路径 D（MetaMask Advanced Permissions）**不能表达**原样三／四调用：非零 `approve(Permit2, approvedAmount)`、非零 `Permit2.approve`、`activateByOwner` 均无对应权限类型，且无批处理 enforcer。本分支停止。限定：MetaMask v13.46.1、Sepolia；新增权限类型需重新实测与核对 enforcer 源码。

**不得混同：** 若用 ERC-20 transfer 类权限让执行方直接从 EOA `transfer` 到收款方，代币虽留在 EOA、执行方付 gas，但限额由 MetaMask enforcer 而非 `Level3PolicySpender`／Permit2 承担，`Policy.owner`、三调用均不存在——这是另一种架构，不能记为“三调用已实现”。

## H. 钱包筛选（2026-10-19，仅文档调查，未实测）

硬条件：① 能导入并继续使用 `0xcC92…3964`（同地址，不是新建智能账户）；② 在该地址做 EIP-7702 升级；③ `wallet_sendCalls` 原子批处理；④ Sepolia 上声明 ERC-7677 `paymasterService` 并实际调用项目的代付服务；⑤ 首次升级能否零 ETH 完成（单独记录）。

| 钱包 | ① 同地址 | ② 7702 | ③ 原子批处理 | ④ ERC-7677 | 判定 |
|---|---|---|---|---|---|
| Ambire（浏览器扩展） | 可导入助记词／私钥 | “Smarter EOA”，地址不变（[官方博客](https://blog.ambire.com/eip-7702-wallet/)） | 是 | [Candide 汇总表](https://docs.candide.dev/instagas/batch-sponsor-transactions/) 列为 ERC-7677；代码中 paymaster service 受 `erc4337` 开关控制（[ambire-common#2534](https://github.com/AmbireTech/ambire-common/pull/2534)） | **唯一入围，待实测**；Ethereum Sepolia 在其[网络列表](https://help.ambire.com/en/articles/13597504-which-networks-are-supported-by-ambire-wallet)中默认禁用，需手动启用 |
| OKX Wallet | 可导入 | 有官方 7702 升级入口 | 未查证 | 未查证 | 待查，暂不入围 |
| Coinbase Smart Wallet／Base Account | 否（独立智能账户地址） | — | 是 | 是 | 不满足 ①，排除；另有新账户在 Base Sepolia 被拒的公开问题（[base/account-sdk#363](https://github.com/base/account-sdk/issues/363)） |
| Reown AppKit、thirdweb InApp、Openfort | 否（嵌入式新地址） | — | 是 | 是 | 不满足 ①，排除 |
| Safe{Wallet} | 否 | — | 是 | 经其自有中继 | 不满足 ①，排除 |
| MetaMask 扩展 | 是 | 仅自家 DeleGator | 是 | 未声明（F 节） | 已核对，不满足 ④ |

**Ambire 源码与 Sepolia 链上只读核对（2026-10-19）：**

| 项 | 值 |
|---|---|
| [`AmbireAccount7702.sol`](https://github.com/AmbireTech/ambire-common/blob/v2/contracts/AmbireAccount7702.sol)（`v2`） | 常量 `ENTRY_POINT = 0x0000000071727De22E5E9d8BAf0edAc6f37da032`（v0.7，与项目 Paymaster 一致）；`privileges(address(this))` 返回 2（EOA 自身为最高权限） |
| [`deploy.ts`](https://github.com/AmbireTech/ambire-common/blob/v2/src/consts/deploy.ts) `EIP_7702_AMBIRE_ACCOUNT` | `0x5A7FC11397E9a8AD41BF10bf13F22B0a63f96f6d`：Sepolia 有代码，11162 字节，codehash `0x386e55cb86f9a31fdb7926ceab54847aa4542b7a0517216144a956982a21ade3` |
| `AMBIRE_PAYMASTER` `0xA8B267C68715FA1Dca055993149f30217B572Cf0` | Sepolia 有代码；在 EntryPoint v0.7 存款 0、未质押 → Ambire 自有代付在 Sepolia 预计不可用（仍须核对实际交易中的 paymaster 地址，ERC-7677 允许钱包替换 paymaster） |

**本轮验证顺序（用全新 Ambire 测试账户，不导入 `0xcC92…3964`）：**

1. `scripts/wallet-capability-probe.html`（EIP-6963 点名选择钱包，只读）：Sepolia 的 `atomic` 状态与 `paymasterService.supported`。
2. 若声明代付：观察 Ambire 对项目 ERC-7677 端点实际发出的请求（EntryPoint、sender、`callData` 编码、首次升级是否在 UserOp 中携带 7702 授权），确认首次升级能否零 ETH。
3. 首次升级确认次数与后续批处理确认次数分别记录；“一个批次”≠“首次使用只签一次”。
4. 任一项失败即停止该候选，不继续开发整套接入。

**第 1 步结果（2026-10-19T12:12:05Z，只读）：** Ambire `v6.22.6`（EIP-6963 `com.ambire.wallet`，与 MetaMask 并存，已点名选择）；全新测试账户 `0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640`（Sepolia 区块 11948099：无代码、nonce 0、0 ETH）。`wallet_getCapabilities` 对 `0xaa36a7` 返回 `atomic.status = "supported"`、`atomicBatch.supported`、`paymasterService.supported = true`、`auxiliaryFunds.supported = true`。注意：① `supported`（而非 `ready`）意味着钱包声称无需先升级即可原子执行，具体如何对未升级 EOA 实现待第 2 步观察；② 声明不等于可用（参见 [base/account-sdk#363](https://github.com/base/account-sdk/issues/363)）；③ 探测时钱包当前链为 `0x1`，能力按链返回，不影响 Sepolia 结论。Sepolia 网络详情页“Available features”仅列 ERC-4337 Smart Accounts，未列 EIP-7702，待第 2 步确认。

**设置页启用委托（2026-10-19，用户截图）：** Account smart settings 的委托网络列表含 Ethereum Sepolia（状态 disabled）；从设置页启用时，Transaction Builder 显示“Enable the Ambire EIP-7702 Delegation for this account”为一笔独立交易，网络费约 <0.00001 ETH，无代付选项，0 ETH 下 Sign 不可用 → **从设置页升级不能零 ETH 完成**。已拒绝。

**第 2 步结果（2026-10-19T12:34:22Z–12:35:30Z，日志 `work/level3-ambire-7677/2026-10-19T12-18-50-324Z.jsonl`）：** 观察页经 `wallet_switchEthereumChain` 切到 Sepolia 后发送 `wallet_sendCalls`（`atomicRequired: true`，`paymasterService.url = http://127.0.0.1:8766/`）。

| 项 | 观察值 |
|---|---|
| 调用方 | Ambire 扩展直接请求（`Origin: chrome-extension://ehgjhhccekdedpbkifaojjaefeohnoea`），本机 URL 可达 |
| 方法 | 仅 `pm_getPaymasterStubData`，6 次（约每 30 s 一对：gas 全 0 一次、带估算一次）；无 `pm_getPaymasterData`（stub 被拒，流程未进入第二阶段） |
| EntryPoint／chainId／context | `0x0000000071727De22E5E9d8BAf0edAc6f37da032`（v0.7）／`0xaa36a7`／原样回传 `{"observeOnly":true}` |
| sender | **`0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640`（原 EOA 本身）**；无 `factory`／`initCode` |
| `eip7702Auth` | **6 次均无** |
| `callData` | `executeBySender((address,uint256,bytes)[])`（`0xabc5345e`），解码后**原样**为观察页三调用：USDC `approve(Permit2, 1)` → Permit2 `approve(USDC, 0x…dEaD, 1, exp)` → `0x…dEaD` `activateByOwner(0x00…)`，顺序与字节一致 |
| 估算 gas | callGasLimit `0x043537`、verificationGasLimit `0x0333ee`、preVerificationGas `0xe19a` |
| stub 被拒后 | 钱包界面回退为自付网络费约 0.00039 ETH（0 ETH 不可签）；用户拒绝 |

**判定：** 通过——Ambire 确实把原样三调用以原 EOA 为 sender、经 EntryPoint v0.7 交给项目 ERC-7677 端点。**未决：** 首次升级的 7702 授权如何附带（stub 请求中不出现；可能仅在提交 Bundler 时附加，也可能必须先单独自付升级）。需让 stub 阶段返回有效数据、在 `pm_getPaymasterData`（最终阶段）拒绝，才能观察是否带 `eip7702Auth` 及用户确认次数；仍不广播。

**措辞限定（2026-10-19）：** 第 2 步只证明钱包把请求送到了项目端点，**未证明三调用执行成功**。测试账户为 `0xFe06…a640`，不是目标账户 `0xcC92…3964`；`0x…dEaD` 为占位地址，只能检查编码，**不能证明** Policy 激活或失败回滚正确。

**第 2b 步：返回存根、最终拒绝（准备完毕，待执行）**

- 存根：`ERC7677_OBSERVE_MODE=stub` 时，仅对 EntryPoint v0.7 + Sepolia 的 `pm_getPaymasterStubData` 返回 `{ paymaster: 0x1207…68dC, paymasterData: abi.encode(validUntil = now+600, validAfter = 0) ‖ STUB_SIGNATURE, paymasterVerificationGasLimit: 0xea60, paymasterPostOpGasLimit: 0x0, isFinal: false, sponsor.name }`；`pm_getPaymasterData` 一律拒绝；不接任何真实签名密钥。自测：合格存根返回、最终／非 v0.7／非 Sepolia 均拒绝。
- 占位签名校验（`scripts/level3StubSignatureCheck.ts`，Sepolia 已部署 Paymaster，`eth_call` from EntryPoint，样本取自第 2 步日志）：`STUB_SIGNATURE` → 不 revert、`sigFailed`；随机密钥有效格式签名 → `sigFailed`；128 字节数据 → revert；`validUntil = 0` → revert。判定 `STUB_REJECTED_WITHOUT_REVERT`。现有 Foundry 测试只覆盖两种 revert，未覆盖签名失败分支。
- Paymaster 在 EntryPoint v0.7：存款约 0.0302 ETH，已质押 0.05 ETH，`unstakeDelaySec` 86400（满足 ERC-7562 读存储要求）。
- **本轮成功标准仅限：** 存根是否被接受；估算是否完成；是否进入最终代付请求（`pm_getPaymasterData`）；钱包显示的付费方式。确认次数只记录本轮实际出现的提示，不推算完整流程。
- **不作判据：** 最终请求是否带 `eip7702Auth`（ERC-7677 标准参数未要求）。即使不带，也不能据此断言首次升级不可代付，须另查 Ambire 如何向 Bundler 提交升级授权。
- **安全边界：** 最终拒绝只阻止使用项目这份代付，不能阻止钱包转为自付或其他代付；本轮任何升级、签名、授权、发送确认一律取消，不依赖余额为零。不为跨过估算阶段把存根换成有效 Paymaster 签名。
- **执行结果（2026-10-19T12:57:08Z–13:01:53Z）：** 观察页记录 `work/level3-ambire-7677/2026-10-19T12-57-08Z-observe-page.json`，端点日志 `work/level3-ambire-7677/2026-10-19T12-53-57-796Z.jsonl`。

  | 标准 | 结果 |
  |---|---|
  | 存根是否被接受 | **是**：10 次 `pm_getPaymasterStubData`（约每 30 s 一次，gas 字段全 0）均返回存根；未再出现第 2 步中被拒后紧随的“带估算值”重试 |
  | 估算是否完成 | **钱包界面显示已完成**：无估算错误，模拟显示“No token balance changes detected”，三调用逐条解码与请求一致，“Hold to sign”可用。Bundler 侧估算不经过本端点，端点无法独立证实 |
  | 是否进入最终代付请求 | **否**：约 304 s 内无 `pm_getPaymasterData`。推测 Ambire 在用户执行“Hold to sign”时才请求最终数据——按边界未执行，**未实测** |
  | 钱包显示的付费方式 | “SyncNode observation (stub only, never final) is sponsoring this transaction”（取自存根 `sponsor.name`） |
  | 本轮实际出现的提示 | 一个批处理确认（“Batch (3)”），无单独升级提示；用户拒绝，`4001 User rejected the transaction request.` |
  | `eip7702Auth` | 10 次均无（不作判据） |
  | 链上 | 拒绝后测试账户仍无代码、nonce 0、0 ETH |

  **判定：** 本轮四项标准中，存根接受与付费方式显示为“通过”，估算为“界面显示完成、端点不可独立证实”，最终请求“未进入（需签名动作触发，未执行）”。仍**未证明**：首次 7702 升级能否由项目代付、三调用实际执行、Policy 激活与失败回滚。不能把“一个批次”记为“首次使用只签一次”。
- 通过后的下一阶段（单独授权）：部署以测试 EOA 为 `Policy.owner` 的 PolicySpender，进行上链正反两组测试（成功回读两层 allowance 与 `Policy.owner`；最后一步失败时前序授权全部回滚；检查 `approve` 返回 `false` 的处理）。

**第 2 步工具：** `scripts/erc7677ObserveServe.ts`（`127.0.0.1:8766`，记录全部 `pm_*` 请求并一律拒绝，日志 `work/level3-ambire-7677/*.jsonl`；已自测预检与拒绝）、`scripts/ambire-7677-observe.html`（EIP-6963 选择；仅在钱包处于 Sepolia 时发送一次 `wallet_sendCalls`，`atomicRequired: true`，三调用为无害占位值）。

即使 Ambire 实测声明 `paymasterService`，项目侧仍须另行确认并开发：EntryPoint 版本是否为 v0.7（现有 Paymaster 绑定 v0.7）；Ambire 7702 委托实现的地址与 codehash；其 `callData` 编码能否被 SyncNode 解码核对三／四调用；ERC-7677 `pm_getPaymasterStubData`／`pm_getPaymasterData` 服务端点（目前不存在）。
