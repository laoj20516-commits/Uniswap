# sync-node-tron：SyncNode 的 TRON/TVM 移植（第三阶段进行中）

状态：**第一阶段（源码移植、TVM 编译、存储布局、单元测试、CREATE2 预测、TRON 拒绝路径）完成；
第二阶段 TRE 私链（java-tron 4.8.2 真实 TVM）端到端 PASS；第三阶段 Nile 进行中：权限更新、部署、
经 Timelock 的 `create`（Factory CREATE2）已在 Nile 用三钱包签名完成，合约多签已部署；V1→V2→V3、
治理权迁移到合约多签及迁移后的多签治理尚待执行。尚未上主网。**
不能称为 `PRODUCTION READY`；主网继续 **NOT APPROVED**。

准确表述：TRON/TVM 上可以落地 UUPS + Factory + TRC1967(ERC-1967) Proxy + Timelock，并实现原 SyncNode 的升级治理目标；
目前已在本地 TRE 私链的真实 TVM 上跑通 2/3 原生多签 → Timelock → Factory CREATE2 → V1→V2→V3 → 治理权迁移到合约多签 →
合约多签经 Timelock 再次 CREATE2；另有“合约多签优先”（msig-first）部署方式在 TRE 上跑通全程且零权限变更。
Nile 上完成到 Factory CREATE2，节点 1 已是 SyncEngineV2；SyncAccountFactory 已部署到 Nile（字节码与构建逐字节一致）。
Nile 浏览器真实 passkey 一轮已完成（create → fund → permit 三笔 SUCCESS）；外部钱包 A→S 两层 max 授权与两次 EXTERNAL_ALLOWANCE_TRANSFER 已在 Nile 实际广播通过；直接授权路线（A→`USDT.approve(S,max)` + 两次 `DIRECT_ALLOWANCE_TRANSFER`）亦已在 Nile 实际广播通过；TRONScan 验证材料已备好、待提交；Nile 其余治理步骤和主网评估尚未进行。
`SyncNodeMultisig` 是本项目新写的合约，**未经审计**。

基线：`packages/Data-Sync-Utils-`（EVM 版，未修改）。本包只读引用它的存储布局基线文件。

离线钱包能力审计（共用 Nile Orchestrator 钉死证据，不替代本包交易确认/签名校验）：`npm run wallet:capabilities`。见 `../sync-node-nile-orchestrator/docs/TRONLINK-CAPABILITY-INTEGRATION.zh-CN.md`。

## 架构

``
TRON 原生 2/3 权限账户 G（迁移前）  /  SyncNodeMultisig 合约多签 2/3（迁移后；msig-first 部署时从一开始就是它）
  → TimelockController（OpenZeppelin TRON，延迟按秒；自管理，角色变更也要排队）
    → SyncNodeFactory（ADMIN_ROLE / UPGRADER_ROLE）
      → CREATE2（TIP-26，0x41 前缀）→ TRC1967Proxy
        → DataNode(V1) → SyncEngineV2 → SyncEngineV3（UUPS，仅 Factory 可升级）

``

## 与 EVM 基线的差异（仅限 TRON 适配）

| 位置 | EVM 基线 | TRON 移植 | 原因 |
| --- | --- | --- | --- |
| 依赖 | `@openzeppelin/contracts(-upgradeable)` 5.6.1 | `@openzeppelin/tron-contracts(-upgradeable)` 5.6.0 | 官方 TRON 版（TRC1967Proxy、0x41 Create2、SafeTRC20） |
| Permit2 地址 | 传 0 时回退到以太坊 `0x000000000022D4…` | 必须传入已部署的 Permit2，否则 `InvalidContractAddress` | TRON 上没有该地址；Nile 为 SunSwap Permit2 `TCJjTt…`，主网另有地址 |
| 救援转账 | 汇编实现，要求返回 `true` | `SafeTRC20.safeTransferChecked`（按余额差判定） | TRON USDT 的 `transfer` 成功时返回 `false`，原实现会永远回滚 |
| 拉取转账 | 汇编实现，空返回视为成功（含无代码地址） | `SafeTRC20.safeTransferFrom` | 拒绝无代码地址；USDT 的 `transferFrom` 返回 `true`，不受影响 |
| 代理 | `ERC1967Proxy` | `TRC1967Proxy` | 实现槽相同（`0x3608…2bbc`） |
| CREATE2 | `Create2`（0xff），部署后不复核 | `Create2`（0x41），部署后要求实际地址 = 预测地址，否则 `SpenderAddressMismatch` 整笔回滚 | 前缀或 initcode 不一致时不把错误地址写入索引 |
| 预测函数 | 内联 | `_computeSpenderAddress` 为 virtual，仅测试替身覆盖为 0xff | Foundry 执行 EVM；生产部署使用 `SyncNodeFactory` 本身 |
| 版本串 | `… v2.4 …` 等 | 追加 `-TRON` | 链下脚本区分两条链的实现 |

未改变：存储布局、函数选择器与业务语义（`sync`/`batch`/`maintain`/`syncWithPermit`/V3 两个 AllowanceTransfer 函数）、
实现注册表（UUID + 版本 + 代码哈希）、`reinitializer(2/3)` 仅 Factory 可推进、`upgradeSpendersPage` 原子分页。
`rescueETH` 在 TRON 上转出 TRX（保留函数名以维持 ABI）。删除了基线中未使用的 `UnsupportedChainId`、`InvalidUUID` 错误。

## 验收链进度

| 步骤 | 状态 | 证据 |
| --- | --- | --- |
| 源码迁移 | PASS | `contracts/` |
| TVM Compile | PASS | `build-tvm/` 现跟 OpenZeppelin TRON 5.6.0 同源设置：tron-solc `0.8.26+commit.733b4d28`（SHA256 固定）、`evmVersion cancun`、`viaIR`、literal-content metadata。构建 ID 按内容寻址（见“构建 ID 与冻结快照”）；Nile 既有部署各自绑定冻结快照 `tv_0.8.25-paris/`（治理栈、多签）与 `tv_0.8.26-cancun-ir/`（SyncAccount v1），`npm run verify:frozen` 两份都能从各自输入复现 |
| Storage Layout | PASS | `scripts/check-storage-layout.cjs`：四个节点实现均为 `ops@0, maxBatchSize@1, factory@2, __gap[46]@3`，与 EVM 基线逐项一致；6 个 ERC-7201 命名空间（含 `syncnode.storage.SyncAccount`）槽与公式一致；TRC1967 实现槽 = EIP-1967；SyncAccount 的 `AccountStorage` 相对 Nile v1 快照只在末尾追加，`P256Key` / `SignerKind` 不变 |
| SyncAccount v1.1（WebAuthn origin 策略） | 本地 PASS；TRE / Nile 未执行 | Foundry 18 项（见“SyncAccount v1.1”）、Node 共享向量与地址预测对拍、TVM 编译、布局检查、冻结复现均已实际运行通过；`tre-account-rehearsal.mjs` 已加入策略与拒绝场景但**本轮没有运行**；Nile 未部署，TF2GGX 状态本轮未复核 |
| SyncAccount（加权 K1/P256 + createAndExecute） | 进行中 | 合约 + TVM 编译 + Foundry 11 项 PASS（原子 `approve(Permit2,max)`+`Permit2.approve`、校验失败整笔回滚、TIP-712 / TRON 消息 / P256 中继、反事实签名部署、TRC-1271、UUPS 自升级、V3 `pullWithAllowance`）；Node `buildId` 绑定与冻结复现 PASS；TRE 已经提案启用 Osaka，0x100 `P256VERIFY` 实测可用（`npm run tre:enable-osaka`）；TRE 账户彩排 PASS（`npm run tre:account-rehearsal`，原生 / Solidity 两条链各 123 项检查、29 笔交易，含 [9] 外部长期授权；P-256 验签 Energy 对比见下文）；Nile 已启用 Osaka（`getAllowTvmOsaka` = 1，P256VERIFY 探测 Energy 13,414，与 TRE 相同），SyncAccountFactory 已部署（`npm run nile:deploy-account`，Energy 4,170,109 与 TRE 相同）；Nile 浏览器真实 passkey 一轮 PASS（`npm run nile:passkey`：create → fund → permit 三笔 SUCCESS，见下文）；钱包签名人页面（`npm run nile:wallet-execute`，TIP-712 → `executeWithSignatures`）Nile 钱包签名人执行 PASS（`npm run nile:wallet-execute`：TronLink TIP-712 签名 → 中继 `executeWithSignatures` SUCCESS，Energy 81,933，上链后 5 项核对全部通过；Wallet #2 TIP-712 签名 → 中继工厂 `createAndExecuteWithSignatures` 一笔部署全新账户 `TXqAhH…` 并执行，SUCCESS，Energy 420,627，7 项核对全部通过，见下文）；MetaMask（Tron Snap）EOA 直接执行页（`npm run nile:metamask-account`，EOA 自己发送 `createAndExecute` / `execute`）未开广播冒烟 PASS，真实签名发送待做 |
| CREATE2 Address | PASS（离线） | Foundry：`predictSpenderAddress` = 0x41 公式且 ≠ 0xff；Node：0x41 实现复现 Nile 上 TVM 模拟 `create` 返回的 `T9yJW5…` |
| Proxy Delegatecall / UUPS V1→V2→V3 | PASS（EVM 单测 + TRE TVM） | 状态保留、实现槽（`eth_getStorageAt` 读取）、initialized version 1→2→3、`initializeV3` 不能重放 |
| Timelock Upgrade | PASS（EVM 单测 + TRE TVM） | 2/3 原生多签 `scheduleBatch`；未到 ETA 执行被拒（`TimelockUnexpectedOperationState`）；到期 `executeBatch` 成功 |
| Factory CREATE2 on TVM | PASS（TRE） | 链上 `predictSpenderAddress` = 本地 0x41 预测 = 实际部署地址 |
| TRE 私链 E2E | PASS | `npm run tre:e2e`：43 项检查、15 笔交易全部成功（见下文“TRE 结果”） |
| Nile E2E（2/3 原生权限 + Timelock + 升级） | 进行中 | 权限更新、7 笔部署、`create` 安排/执行 SUCCESS，节点在预测地址（见“Nile 实测”）；链上读取节点实现已是 SyncEngineV2（`SyncEngine v2.4-TRON with Permit2`）；`upgrade-v3` 待签 |
| 治理权迁移到合约多签 | TRE PASS；Nile 已部署多签，迁移待签 | TRE 彩排 126 项检查 PASS（含转账提案）；Nile `SyncNodeMultisig` `TTuz4t…`，Energy 与运行时哈希和 TRE 完全一致 |
| 合约多签优先部署（零权限变更） | TRE PASS；Nile 未部署 | `npm run tre:msig-first-rehearsal`：170 项检查 PASS；`create` → V2 → V3 → `create-node-2`、转账、Timelock 取消、更换签名人（C → D）全部由签名人单签合约调用完成，全链扫描无 AccountPermissionUpdate |
| 用户授权（approve / Permit2）与说明页 | TRE PASS；Nile 未实测 | `npm run tre:approve-rehearsal`：55 项检查 PASS（V3 节点上 approve → 任何人触发 `sync` → 到 ops、`maintain` 一次拉走余下额度、撤销、无限授权被全额拉走、Permit2 签名提交与各类拒绝）；Nile 节点 1 已是 SyncEngineV2（有 `syncWithPermit`） |
| TRONScan Verification | 材料已备好，待提交 | `npm run tronscan:bundle`：SyncAccountFactory / SyncAccount 的扁平化源码用同一设置（viaIR）本地重编，代码与 Nile 链上一致，仅元数据不同；TRONScan 表单没有 viaIR 选项，能否通过需提交后确认（见下文） |
| 原地址：原生权限多签 + Permit2 链上授权 | 单测 + Nile 未开广播冒烟 PASS；真实多签待签 | `npm run nile:native-account`：Node 7 项 PASS；已转换的 G 构建 `Permission_id 2` 步骤并模拟成功（Energy 22,688），默认权限地址构建权限更新（费用 100 TRX）内容与布局一致；局外人签名被链上 `PERMISSION_ERROR` 拒绝 |
| 外部钱包 A → S 长期额度（两层 max + 日常划转） | 本地 + TRE PASS；**Nile 实际广播 PASS** | 不改合约：复用 SyncAccount `executeWithSignatures`。新增 `external-allowance-core.mjs`（与有限 `finitePositiveUint160` 分流）、Foundry 7 项、Node 7 项；passkey 页第 6/7 步。TRE `tre:account-rehearsal` [9] 原生/Solidity 各 **123 项检查、29 笔交易 PASS**；Nile（2026-10-27）：A=`TVjvio…auRe`、S=`TF2GGX…3Bn`、B=`TKvQt…e6a9`；第一层 approve `ce3fd7fe…4a06` → max；Permit2.permit `867c6b67…ae27` → `(uint160.max,uint48.max)`；划转 1 USDT `536fd7cc…9e24`、2 USDT `59fb50b3…5f83`（链上 Transfer value 分别为 `1000000` / `2000000`，第二层仍无限；见下文） |
| 外部钱包 A → S 直接额度（无 Permit2 + 日常划转） | 本地 PASS；**Nile 实际广播 PASS** | 不改合约。新增 `direct-allowance-core.mjs`、Foundry 6 项、Node 8 项（含广播响应丢失→UNKNOWN）；passkey 页第 9 步。Nile（2026-10-27）：同 A/S/B；`USDT.approve(S,max)` `cfd6dd85…9fbe` → max；划转 1 USDT `9c856d69…f2af`、2 USDT `13ba03c3…71a9`（Transfer `A→B` 各 `1000000`/`2000000`；S nonce 5→7；S 持仓 0；额度仍 max；调用目标为 USDT，不经 Permit2；见下文） |
| Mainnet Release | NOT APPROVED | — |

## 测试

- Foundry 84 个（`test/`）：SyncAccount v1.1 WebAuthn 策略 18（见上节）、Factory 12、Engine 15（含真实 Permit2 EVM 构建，来自 tron-policy 复现）、Timelock 4、
  合约多签 11（构造参数、2/3 门槛、非签名人、重复确认/撤销、失败调用可重试、成员变更只能自调用、
  配置变更使未执行提案的确认失效、G → 多签迁移后经 Timelock 升级）、
  SyncAccount 11（`createAndExecute` 原子授权与校验回滚、非签名人 / 权重不足、K1 TIP-712 + TRON 消息中继、
  P256 中继与未排序拒绝、过期、仅自调用的签名人管理与 UUPS 升级、TRC-1271 + V3 `pullWithAllowance`、
  反事实 `createAndExecuteWithSignatures`、Wycheproof / Foundry P256 向量）、
  ExternalAllowance 7（两层 max、多次划转额度不减、篡改收款人/金额验签失败、撤销任一层后续失败、旧 PermitSingle 不可重放、校验失败回滚转账与 S nonce、门槛 K1 可操作）、
  DirectAllowance 6（`approve(S,max)` 后多次 `transferFrom`、false 返回被余额校验拦住、篡改收款人/金额验签失败、撤销后失败、签名后余额变动回滚、重放拒绝）。
- Node 124+ 个（`test-node/`；v1.1 新增：clientDataJSON 共享向量与合约一致、地址预测与工厂向量一致、非法策略本地拒绝、origin 格式校验、
  L3 clientDataJSON 构造、内容寻址构建 ID 与固定 ID 只解析到快照；外部长期授权 7：层一 skip/set/clear-then-set、PermitSingle 编码与恢复、transferFrom 编码、计划哈希与交易核对、有限路径仍拒绝 uint160.max）：原地址原生权限多签 7 个（布局规则：2–5 个不同签名人、任一单签权重低于门槛、门槛不超过总权重、原地址可作签名人；
  权限更新交易核对能识别 Permission_id / owner / 门槛 / 签名人 / 多个 active / 非 Trigger-only / 已签名 / 过期；getaccount 默认权限与已转换的区分；
  授权 / 撤销步骤顺序，`lockdown` 与 `approve` 选择器与 Permit2 产物一致，逐步预期状态；`planHash` 随任一条款变化、与签名人顺序和字符串 / bigint 无关、畸形计划被拒；
  步骤交易核对识别 Permission_id / owner / 目标 / 调用 / TRX / fee_limit 不符；本地签名计数：1/3 不够、2/3 够，重复 / 局外人 / 畸形签名被拒，加权 2,1,1 门槛 3）；
  MetaMask EOA 直接执行 6 个（现有额度为 0 / 无限 / 其他值时的调用序列、后置校验固定 uint256 max 与 Permit2 有限额度且拒绝无限 Permit2 额度、
  `createAndExecute` / `execute` 选择器与编译产物一致、`planHash` 随任一条款变化且拒绝未知路线 / 调用种类 / 非法配置、
  上链交易核对能识别发送方 / 目标 / TRX / 账户配置 / 调用 / 校验不符、钱包返回的交易必须与构建的逐字节相同且只有 EOA 一个签名）；
  钱包签名人执行 9 个（精确额度调用按现有额度分三种情况、无限 / 0 / 越界被拒、
  两项后置校验的结果哈希、`executeWithSignatures` / `createAndExecuteWithSignatures` ABI 与编译产物一致、
  `planHash` 对字符串 / bigint 条款相同且任一条款（含新账户的工厂 / 签名人 / 门槛 / salt）变化即变、非法新账户配置被拒、
  TronWeb Base58 TIP-712 签名可恢复且执行交易核对能识别发送方 / 目标 / TRX / 调用数 / 调用数据 / 校验 / nonce / 截止 / 签名人不符，
  新账户交易能识别目标不是工厂、方法不符、签名人 / salt 被替换或多加签名人）；
  imToken 账户探测 4 个（探测摘要与 `account-core` / 链上算法一致、Base58 双向转换与畸形拒绝、
  Execute 探测必须 nonce = 最大值且已过期、TronWeb `signTypedData`（Base58 / 0x，含嵌套数组）与 `signMessageV2(32 字节)` /
  `signString` 签名都能恢复出签名人，`signMessageV2(十六进制字符串)` 被拒）；passkey 4 个（浏览器 SPKI → P-256 公钥、严格 DER 签名解析与畸形拒绝、断言只接受本页 origin / rpId、
  摘要 challenge、UP+UV、BS 必须伴随 BE）；部署与验证核对 3 个（immutable 屏蔽与取值、tron-solc 元数据剥离与嵌入元数据屏蔽、
  扁平化依赖顺序与别名导入拒绝）；TRE Osaka 2 个（提案编号 95/96、P256VERIFY 探测 initcode 布局）；构建绑定 5 个（规范化输入哈希、内容寻址 ID 与固定 ID 条件、每个固定 ID 只解析到自己的快照、当前构建解析到 build-tvm、无 `buildId` 的 manifest 回落到冻结且跨构建 CREATE2 不同）；
  账户核心 10 个（TIP-712 chainId 掩码与 Execute/Message 摘要、tronweb Base58 同摘要、TRON 个人消息、
  0x41 CREATE2 跨构建不同、WebAuthn clientDataJSON、`Signature[]` 编码、P-256 low-s 归一与越界拒绝、
  K1 / P-256 signerId 与升序排序、WebAuthn authenticatorData / `WebAuthnAuth` 索引编码且 node:crypto 可验签）；授权核心 8 个（`approve` 精确 / 无限 / 撤销编码与越界拒绝；识别 TronLink 只改了额度的授权；Permit2 域分隔符与公式一致；
  签名只还原到签名人，换金额 / 节点 / 链即失效；TRON 地址形式的 TIP-712 摘要与 EVM 形式相同、tronweb 签名可验证；
  nonce 位图；`syncWithPermit` 去向固定为 ops 且请求金额等于签名金额；`canPull` 不把 DataNode 当成有拉取函数；
  用户交易逐项替换被拒）；多签核心 15 个（迁移批次的 6 个调用、`create-node-2` 以迁移为前置、
  msig-first 的四个操作依次以前一个为 Timelock 前置且调用与盐和 G 路线一致、create/升级提案只在 msig-first 下被识别、
  提案只按完全一致的 Timelock 调用识别、多签调用编码含 revoke、签名人交易逐项替换被拒；
  转账提案：Nile USDT 地址自洽、金额解析严格且可往返、TRX/代币提案的编码与拒绝条件、
  只识别标准转账——多一个字节、代币转账带 TRX、未列出的代币、转给多签自己、`approve`、0 TRX、TRX 带数据、`addOwner` 均不识别；
  取消提案：已知操作按名称标注、未知操作 ID 也可编码、零 / 过短 / 非十六进制 ID 被拒，只识别发给 Timelock 且不带 TRX 的标准 `cancel(id)`；
  更换签名人：`replaceOwner` 发给多签自身、新旧相同 / 零地址 / 部署合约被拒、成员集合检查，`addOwner` / `removeOwner` / `changeThreshold`、
  多一个字节、带 TRX、发给 Timelock 均不识别）；地址三种形式互转、畸形输入返回 `null`、EIP-1014 向量、Nile TVM 向量、Factory 预测、存储布局；
  TRE 纯逻辑 10 个（仅允许回环主机、创世块推 chainId、链参数缺失、账户 JSON 解析、2/3 权限请求体与校验、
  交易内容核对、`hashOperationBatch` 与 OZ 一致、回滚原因解码）；
  治理核心 8 个（仅 Trigger 的权限位图、三个治理操作的 id/盐/调用、治理交易逐项替换被拒、
  弱化的权限更新被拒、“只追加一个签名”判定、配置只收地址且四个治理账户互不相同、msig-first 配置不得含治理账户且三个签名人互不相同、
  `multisigOwners` 缺省等于 `signers`、必须是三个不同地址且不含治理账户）。
- 变异检查：把救援改回 `safeTransfer`、去掉部署地址复核、多签确认不区分配置版本、提案识别不检查转账金额、
  转账识别去掉逐字节比较（只比目标地址）、msig-first 去掉前置链、取消识别去掉逐字节比较、更换签名人不拒绝部署合约、用户交易不核对发送方、Permit2 签名不核对还原地址、执行交易核对不比较调用数据，对应测试均失败（已恢复）。

TRON 相关拒绝路径（均有测试）：Permit2 为零地址/无代码、USDT 式 false-on-success 救援成功、真正未转账的 false 代币被拒、
无代码代币地址被拒、0x41 预测与实际部署不一致时整笔回滚、节点 owner 绕过 Factory 升级被拒、未审批/已撤销实现被拒。

## 复现

```powershell
cd packages/sync-node-tron
npm ci --ignore-scripts
npm run compile:tvm      # 生成 build-tvm/（0.8.26 / cancun / viaIR）
npm run check:layout
npm run verify:frozen    # 两份冻结快照各自用固定编译器复现
# npm run verify:frozen-nile  # 只读：另外核对 Nile 链上代码与快照一致
npm test                 # forge test（account-prediction 对拍要先有 out/，forge test 会生成）
npm run test:node
```

`scripts/tron-address.cjs`：`normalizeTronAddress`（`T…` / `41…` / `0x…` 20 字节 → 同一结果，畸形输入返回 `null`）、
`predictSpenderAddress({ factory, implementation, owner, nonce, proxyBytecode })`（`proxyBytecode` 必须来自该 Factory 部署时的构建；缺省读当前 `build-tvm`）。
Nile 既有 manifest / 状态文件若无 `buildId`，按 `0.8.25-paris` 冻结构建加载；新部署写入当前 `buildId`。

### 构建 ID 与冻结快照

- 构建 ID = `<版本>-<evm>[-ir]-<inputHash 前 12 位>`，`inputHash` 是标准 JSON 输入（全部依赖源码内联 + 全部编译设置）
  按键排序、无空白序列化后的 sha256。`compile-tvm.cjs` 先收集导入闭包，再按排序后的输入原样编译，`standard-input.json` 就是那份字节。
- 旧 ID 在 `chain.mjs` 的 `PINNED_BUILDS` 里显式映射到各自快照及其 `inputHash`：`0.8.25-paris` → `tv_0.8.25-paris`，
  `0.8.26-cancun-ir` → `tv_0.8.26-cancun-ir`。固定 ID 只解析到快照（先查 SHA256SUMS 和输入哈希），不再匹配当前 `build-tvm`。
- `npm run freeze:build -- --id <id> --manifest <file> --proxy <hex41>` 冻结前先证明当前产物就是链上部署：产物能从
  `standard-input.json` 复现、磁盘源码与输入逐字节相同、Nile 只读核对工厂 / 实现运行时（屏蔽 immutable）与 manifest 代码哈希、
  每个 `--proxy` 是工厂账户且运行本构建的 TRC1967Proxy。冻结只保存文件，链上对应关系靠这些核对，不靠冻结本身。
- `tv_0.8.26-cancun-ir` 冻结时核对了工厂 `TDQDJc…`、实现 `TVhRXu…` 和 TF2GGX 代理；`EmptyLogic` 未从该构建部署，
  且两个 `Initialized` 事件的 ABI 顺序取决于当时的源码编译顺序、无法从保存的输入复现，已带原因排除。
- 78 个源文件曾是 CRLF（会改变元数据哈希），已改回 LF；4 个 vendored Permit2 接口在部署输入里本来就是 CRLF，按输入逐字节保留。

## SyncAccount v1.1：WebAuthn origin / rpId 策略（本地完成，未上链）

*规则**

- 每个 P256 签名人可有一条策略：`rpIdHash = sha256(rpId)` + 1–4 个 `keccak256(origin)`。`originCount > 0` 即“有策略”。
  有策略 → 只接受 WebAuthn（scheme 4），裸 P-256（scheme 3）被拒；无策略 → 只接受裸 P-256，WebAuthn 被拒。
- clientDataJSON 按 WebAuthn L3 §5.8.1.2 有限验证，不解析 JSON。授权依据取自规定前缀
  `{"type":"webauthn.get","challenge":"<43 字符 base64url>","origin":"<origin>"`，后续字段不参与授权。前缀之后只允许两种接续：
  `,"crossOrigin":false` 后紧跟 `,` 或作为最后一个字节的 `}`；或兼容分支——origin 后直接是 `}` 且为最后一个字节。
  origin 扫描有界：最多 256 字节、必须有闭合引号、不得含 `\`、控制字符或非 ASCII；整个 clientDataJSON 最多 2048 字节。
- authenticatorData ≥ 37 字节，前 32 字节 = 策略 `rpIdHash`，UP 和 UV 必须置位，BS 必须伴随 BE；签名载荷是提交的原始字节
  `sha256(authenticatorData ‖ sha256(clientDataJSON))`。`executeWithSignatures` 与 TRC-1271 `isValidSignature` 走同一个 `_checkSignature`。
- 策略管理只能自调用：`setWebAuthnPolicies`（可重复，覆盖）、`clearWebAuthnPolicy`（门槛授权的模式切换，发 `WebAuthnPolicyCleared`；
  没有策略时回滚 `NoWebAuthnPolicy`）。`removeSigner` 同时删除策略；同一公钥重新加入不继承旧策略。
- 本地服务用同一前缀规则：`passkey-core.mjs` 的 `clientDataJSONProblems` 逐字节对应 `P256Native.checkClientData`，
  `test/fixtures/webauthn-client-data-vectors.json` 34 个向量两边结论必须一致。部署工具 `webAuthnOriginProblem` 只收客户端实际序列化的
  origin（小写主机、不带默认端口、无路径；http 仅限 localhost / 127.0.0.1；Android `android:apk-key-hash:<43 字符>`），并要求 web origin 的主机是 rpId 或其子域。
  原生应用格式单独测试：Android 带 `androidPackageName` 而没有 `crossOrigin` 的 clientDataJSON 在当前规则下**被拒**（向量 `android_package_name_without_cross_origin`）。

*初始化版本与迁移**

- 新账户两个入口 `initialize` / `initializeWithWebAuthn` 只接受初始化版本 0，`migrateWebAuthnPolicies` 只接受版本 1；
  版本检查修饰符排在 `reinitializer(2)` 之前，所以错误是 `UnexpectedInitializedVersion(expected, actual)` 而不是 `InvalidInitialization`。
  `reinitializer(2)` 本身也接受版本 0 和 1：没有这道检查，只升级未迁移的 v1 账户（版本 1）会被工厂重新初始化、替换签名人。
- v1 账户迁移：用 v1 规则签一笔 `upgradeToAndCall(new SyncAccount(旧工厂), migrateWebAuthnPolicies(policies))`，升级与写策略同一笔交易，
  策略无效则整笔回滚（仍是 v1 代码、版本 1、nonce 不变）。新旧工厂各绑定自己的实现：升级到绑定旧工厂的实现后，旧工厂 `createAndExecute`
  仍可驱动账户；绑定新工厂的实现会让旧工厂调用 `OnlyFactory` 失败。
- 工厂新增 `predictAccountWithWebAuthn` / `createAccountWithWebAuthn` / `createAndExecuteWithSignaturesAndWebAuthn`；策略进入 CREATE2 initcode，
  改 rpId、origin 或策略有无都会改变地址。旧函数 initdata 不变，旧地址不变。`account-core.mjs` 的 `predictAccountAddress({ webAuthnPolicies })`
  与工厂对拍（`test/fixtures/account-prediction-vectors.json`）。

*资源**

- P256VERIFY 只在调用成功、返回恰好 32 字节且值为 1 时视为通过；回滚、无预编译、空 / 短 / 长 / 其他值或用完 `NATIVE_GAS_LIMIT`（15,000，
  TIP-7951 标价 6,900，仅是调参起点）都转 `P256.verifySolidity`。回退路径不会接受无效签名，但资源不足时有效签名也可能失败（可用性问题）；
  `isValidSignature` 此时返回 `0xffffffff`，TRC-1271 验证消耗的是调用方交易的资源。实际失败表现需在 TRE / Nile 上测。

**测试（本地已运行）**：`test/SyncAccountWebAuthn.t.sol` 18 项——预编译各种异常返回 / 回滚 / 不存在 / 耗尽能量都回退且不放过无效签名，
r=0 / r=N / s=0 / high-s / 非法公钥在预编译“全接受”时仍被拒；共享向量；flags / rpId / authenticatorData 长度 / challenge；
passkey-only 首笔部署 + 执行；地址随策略变化且与本地向量一致；非法策略逐项回滚；方案互斥；执行入口与 TRC-1271 结论一致；
策略管理权限与事件；移除签名人清策略；初始化版本检查及其顺序；v1 迁移成功 / 回滚 / 不可重复；工厂身份。
变异检查：把迁移入口的版本检查挪到 `reinitializer` 之后、去掉 `initialize` 的版本 0 检查，5 项测试失败（已恢复）。
`npm run check:layout` 对 `AccountStorage` 调换 / 中间插入成员、改 `SignerKind` 都会报错。

**未执行**：TRE 彩排（脚本已加入策略写入、错误 origin / RP ID、cross-origin、有策略后裸 P-256 被拒等场景）、Nile 部署与迁移、TF2GGX 状态复核。
`nile-passkey-server.mjs`：manifest 构建有策略工厂接口时按策略部署，签名前读链上 `webAuthnPolicy`（部署前用 initcode 中的策略）；
当前 Nile 工厂是 v1，页面会说明“链上没有 origin 策略，只在本地核对”。

## TRE 私链端到端（第二阶段）

### 1. 安装 Docker（需管理员权限，可能需要重启，请手动完成）

本机已有 WSL2（Ubuntu）。安装 [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/)，
安装时选择 WSL 2 后端；完成后按提示注销或重启。脚本不会自动安装或重启任何东西。验证：

```powershell
docker version
```

### 2. 启动 TRE（只绑定本机回环）

```powershell
docker run --rm --name tron -p 127.0.0.1:9090:9090 `
  -e "preapprove=allowMultiSign:1,allowTvmConstantinople:1,allowTvmSolidity059:1,allowTvmIstanbul:1,allowTvmLondon:1" `
  tronbox/tre:2.0.0
```

`preapprove` 打开原生多签与 CREATE2 等 TVM 特性；看到 `/healthcheck` 返回 `OK` 后再继续。

每次 E2E 需要一个全新容器：上一次运行已把治理账户改成 2/3 权限，预检会以
“governance account has default permissions” 失败并停止。重跑前先 `docker stop tron`，再执行上面的 `docker run`。
容器日志会打印 TRE 一次性账户的私钥，不要转发或公开 `docker logs` 的输出。

### 3. 运行

```powershell
npm run compile:tvm
npm run tre:preflight          # 只读：健康检查、非公链 chainId、链参数、账户与余额；不发送任何交易
npm run tre:e2e                # 真实广播到本地 TRE（--execute）
node scripts/tre-e2e.mjs --execute --delay 120   # 自定义 Timelock 延迟（15..3600 秒，默认 60）
```

`--host` 只接受 `127.0.0.1` / `localhost` / `::1`，传入 Nile 或主网地址会直接拒绝。

E2E 依次执行，任何一步失败即停止：

1. 部署 Permit2（EVM 构建）、DataNode、SyncEngineV2、SyncEngineV3；核对运行时代码；实现合约不能被直接初始化。
2. 治理账户 `AccountPermissionUpdate`：A/B/C 2/3 的 Active 权限，只允许 `TriggerSmartContract`。
3. 部署 TimelockController（proposer/executor = 治理账户）与 Factory；部署者把管理员交给 Timelock 并放弃全部角色。
4. 签名权重探测（不广播）：只有 1 个签名时权重不足，治理账户原私钥已不能签名。
5. 经 Timelock（2/3 多签 `scheduleBatch` → 未到期执行被拒 → 到期 `executeBatch`）执行：
   `createSpender`（链上预测 = 本地 0x41 预测 = 实际部署地址；实现槽、initialized version、delegatecall 状态）→
   升级 V2（实现槽、版本 2）→ 升级 V3（版本 3、状态保留、`initializeV3` 不能重放）；节点 owner 绕过 Factory 升级被拒。

记录：`cache/tre-e2e-log.jsonl`（签名、广播、回执三个阶段的交易哈希）与 `cache/tre-e2e-report.json`（检查项、地址、步骤）。
广播后结果不明时脚本停止并提示先查链，不会重复发送。

TRE 账户是容器启动时生成的一次性本地账户：脚本从回环地址的 `/admin/accounts-json` 读取，只在内存中签名，
不打印、不写入日志或报告（已比对：报告与日志中不含任何 TRE 私钥）。

### TRE 适配说明（真实节点上发现）

- **出块方式**：TRE 2.0 只在有交易或调用 `tre_mine` 时出块，区块时间戳取当时的主机时间；没有交易时
  `block.timestamp` 不会前进，Timelock 永远到不了 ETA。脚本在等待延迟期间每 3 秒调用一次 `tre_mine`
  （与 Nile/主网 3 秒出块一致），直到最新区块时间 ≥ ETA。这是 TRE 专用扩展，Nile/主网上不需要也不存在。
- **fee_limit 上限**：链参数 `getMaxFeeLimit` = 1000 TRX（与主网一致）；脚本从链上读取，不写死。
  超出上限的交易会在验证阶段被拒（`CONTRACT_VALIDATE_ERROR`），不会上链。

### TRE 启用 Prague / Osaka（P256VERIFY）

TRE 2.0 的 FullNode.jar（java-tron 4.8.2）已实现提案 95 `ALLOW_TVM_PRAGUE` 与 96 `ALLOW_TVM_OSAKA`
（含 0x100 `P256VERIFY`），但配置解析不读取 `committee.allowTvmPrague` / `allowTvmOsaka`：写进 `preapprove`
会被静默忽略，两项参数仍为 0。做法与 Nile/主网相同，走链上提案：

```powershell
npm run tre:enable-osaka                                   # 默认 --host http://127.0.0.1:9091
node scripts/tre-enable-osaka.mjs --host http://127.0.0.1:9090
```

脚本只接受回环主机并拒绝主网/Nile/Shasta 的 chainId；要求 Shanghai 已启用；`listwitnesses` 必须只有一个见证人且为
TRE 镜像内置的公开开发见证人（`TMVQGm1qAQYVdetCeGRRkTWYYrLXuHK2HC`），否则停止。然后由该见证人发起
`ProposalCreate`（95=1, 96=1）并 `ProposalApprove`，每 3 秒 `tre_mine` 直到提案到期并在下一次维护期生效
（TRE 的提案有效期与维护间隔各 5 分钟），已有待定提案时复用而不重复创建；已启用时跳过提案只做探测。

启用后用模拟创建（`triggerconstantcontract`，无合约地址）探测 0x100——TRON 节点拒绝对预编译地址 `eth_call`——
输入为 OpenZeppelin `P256` 原生探测所用的 Wycheproof 向量：

| 实测（chainId 3360022319） | 结果 |
| --- | --- |
| 提案 #1（95=1, 96=1） | APPROVED；`getAllowTvmPrague` = 1，`getAllowTvmOsaka` = 1（约 3 分钟） |
| 有效签名 | 返回 `…01`（Energy 13,414，含 32 字节返回值作为运行时代码的存储费） |
| 篡改 `s` | 返回空（Energy 7,011） |
| 重跑 | 跳过提案，探测仍 PASS；非回环主机被拒 |

### TRE 账户彩排（SyncAccount，P256VERIFY 对比纯 Solidity 验签）

同一构建（`0.8.26-cancun-ir`）在两个一次性 TRE 上各跑一遍：9091 已按上节启用 Osaka（账户走 0x100 `P256VERIFY`），
9092 未启用（OpenZeppelin `P256` 回落到 `P256.verifySolidity`）。模式由链参数 `getAllowTvmOsaka` 自动判定，
报告写入 `cache/tre-account/report-native.json` / `report-solidity.json`，`--compare` 要求两份报告都 PASS 且 `buildId` 相同。

```powershell
docker run -d --rm --name tron-osaka --memory 5g -p 127.0.0.1:9091:9090 `
  -e "preapprove=allowMultiSign:1,allowTvmConstantinople:1,allowTvmSolidity059:1,allowTvmIstanbul:1,allowTvmLondon:1,allowTvmShangHai:1,allowTvmCancun:1" `
  tronbox/tre:2.0.0
docker run -d --rm --name tron-p256-solidity --memory 5g -p 127.0.0.1:9092:9090 `
  -e "preapprove=allowMultiSign:1,allowTvmConstantinople:1,allowTvmSolidity059:1,allowTvmIstanbul:1,allowTvmLondon:1,allowTvmShangHai:1,allowTvmCancun:1" `
  tronbox/tre:2.0.0
npm run tre:enable-osaka                                              # 只对 9091
npm run tre:account-rehearsal                                         # 9091 → report-native.json
node scripts/tre-account-rehearsal.mjs --host http://127.0.0.1:9092   # 9092 → report-solidity.json
node scripts/tre-account-rehearsal.mjs --compare                      # → energy-compare.json
```

彩排内容（每步失败即停止；广播先记录 txID，结果不明时按 txID 查链，不重发）：

0. 链参数与 0x100 探测：原生模式返回 `…01`，Solidity 模式返回空。
1. 部署 Permit2（EVM 构建）、USDT 式代币（`transfer` 返回 false）、DataNode、SyncEngineV3、SyncNodeFactory；
   `createSpender(ops)` → 审批并设为模板 → `upgradeSpenderWithData` 升到 V3；部署 SyncAccountFactory，实现合约绑定工厂且不能直接初始化。
2. **createAndExecute**：账户 A（owner K1 权重 2、co K1 1、裸 P-256 1、passkey 2，门槛 2）。本地 TIP-26 预测 = `predictAccount`；
   带错误后置校验的一笔真实广播在链上 `FAILED`（`CheckFailed(0, …)`），**整笔回滚**：账户地址无代码、无 TRC20 授权；
   内部调用失败 → `CallFailed(1, …)`；非签名人 / 权重不足被拒；正确的一笔在一个交易里完成部署 + `approve(Permit2, max)` +
   `Permit2.approve(token, node, 60 USDT)` + 两项 staticcall 校验；实现槽、签名人与权重、重复调用复用已有账户。
3. **V3 `pullWithAllowance`**：非 ops、超出 Permit2 额度被拒；ops 拉走 40 USDT，Permit2 额度 60 → 20。
4. **裸 P-256 + K1 TRON 消息中继**（权重 1 + 1）：本地摘要 = `hashExecute`；`signMessageV2` 还原到 co；noble 链下验签；
   只有 P-256、签名未排序、换摘要、high-s、过期均被拒；中继成功后 nonce 0 → 1，重放 `InvalidNonce(1,0)`。
5. **WebAuthn passkey 中继**（软件认证器，UP|UV，low-s）：只有 UP、challenge 不符、high-s、未注册 passkey 均被拒；
   成功后 Permit2 额度设为 60，ops 再拉走 60，账户余额 0。
6. **反事实 passkey 账户**（passkey 或 K1 恢复键，门槛 1）：中继者无签名走直接路径被拒、他账户域的断言被拒；
   `createAndExecuteWithSignatures` 一笔完成部署 + 授权；部署前签的摘要 = 部署后的 `hashExecute`。
7. **TRC-1271**：`hashMessage` 一致；`isValidSignature` 对正确断言返回 `0x1626ba7e`，换 hash / 畸形字节 / 未注册 passkey 返回
   `0xffffffff`（不 revert）；Permit2 拒绝未注册 passkey（`InvalidContractSignature`）、去向非 ops 被拒；
   `syncWithPermit` 经 Permit2 SignatureTransfer 把 30 USDT 从 passkey 账户转给 ops，重放被拒。
8. `signatureWeight` 常量调用测各方案单次验签 Energy。
9. **外部钱包长期授权**：A 对 USDT→Permit2 走 clear-then-set 至 `uint256.max`；A 签 `PermitSingle(uint160.max,uint48.max,spender=S)`，中继提交 `permit` 后核对额度与 nonce+1，重放被拒；S 经 passkey（及 K1 对照）执行 `Permit2.transferFrom(A,B,amount,USDT)` 两次，第二层额度仍为 max 且 nonce 不变；篡改收款人验签失败；A 撤销第二层后划转被拒。

**TRE 2.0 的调试轨迹限制与测量方法**：TRE 镜像的 java-tron 在每笔广播交易执行时逐操作码记录轨迹
（`VM.play` → `StructLogger.captureState`，`VMActuator.execute` 无条件写入 `DebugTraceStore`；`--debug` 不控制它，
只有常量调用跳过）。`P256.verifySolidity` 有数十万步，广播时 JVM 堆溢出（默认堆与 4 GB 堆都溢出，5 GB 内存上限时容器被 OOM 终止）。
主线 java-tron（Nile / 主网）没有这段代码。常量调用与执行使用同一套计费（Energy 在检查之前扣除），因此：

- 每一步 P-256 调用都配一份“同一调用、改用 K1 签名授权”的对照组，两种模式都模拟；
- 原生模式：P-256 调用真实广播，并断言回执 Energy = 模拟 Energy（4 步全部相等）；
- Solidity 模式：P-256 调用只模拟取 Energy，状态由 K1 对照组真实广播推进（同样断言回执 = 模拟），后续步骤的链上状态与原生模式一致；
- 两条链上对照组与所有非 P-256 交易的 Energy 逐项相同，差值只来自 P-256 验签。

实测（chainId 3360022319，两份报告均 123 项 PASS、29 笔交易；含 [9] 外部长期授权）：

| Energy | P256VERIFY | 纯 Solidity | 节省 | K1 对照 |
| --- | ---: | ---: | ---: | ---: |
| 中继：裸 P-256 + K1 TRON 消息 | 62,673 | 426,318 | 363,645 | 58,051 |
| 中继：WebAuthn passkey | 85,499 | 451,349 | 365,850 | 37,570 |
| 中继：反事实 passkey 账户创建 + 执行 | 649,042 | 1,014,889 | 365,847 | 601,023 |
| 中继：`syncWithPermit`（TRC-1271 passkey） | 113,451 | 480,349 | 366,898 | 65,137 |
| 中继：EXTERNAL_ALLOWANCE_TRANSFER（首次 / 第二次） | 114,305 / 99,305 | 473,616 / 464,076 | 359,311 / 364,771 | 66,372 / 51,372 |
| 单次验签：K1 typed / 裸 P-256 / WebAuthn | 7,263 / 11,889 / 55,179 | 7,263 / 373,299 / 417,709 | 0 / 361,410 / 362,530 | — |
| createAndExecute（部署 + 2 授权 + 2 校验） | 748,398 | 相同 | 0 | — |
| V3 `pullWithAllowance`（首次 / 额度清零） | 67,469 / 37,469 | 相同 | 0 | — |
| 中继：`Permit2.permit(A→S, max)`（非 P-256） | 28,464 | 相同 | 0 | — |

结论：启用 Osaka 后每个 P-256 签名约省 35.9–36.7 万 Energy；P-256 中继比 K1 对照只多约 0.45–4.8 万 Energy，
纯 Solidity 验签的中继则约为 K1 对照的 6.7–11 倍。Nile / 主网是否已启用提案 96 以链上 `getAllowTvmOsaka` 为准，未启用时账户仍可用，但按 Solidity 列计费。

### TRE 结果（java-tron 4.8.2，chainId 3360022319，Timelock 延迟 60 秒）

43 项检查全部 PASS，15 笔交易全部 `SUCCESS`。各步骤 Energy（可作为主网资源估算的起点；主网另需按实时能量价格与带宽核算）：

| 步骤 | Energy |
| --- | ---: |
| 部署 Permit2 / DataNode / SyncEngineV2 / SyncEngineV3 | 1,840,789 / 1,262,253 / 2,375,682 / 2,703,910 |
| AccountPermissionUpdate 2/3（系统合约，消耗 TRX 手续费而非 Energy） | 0 |
| 部署 TimelockController / SyncNodeFactory | 1,594,483 / 3,213,566 |
| Factory 授予 Timelock 管理员 / 部署者放弃 | 23,408 / 8,008 |
| create：scheduleBatch / executeBatch（含 TVM CREATE2 部署代理） | 29,421 / 483,317 |
| 升级 V2：scheduleBatch / executeBatch | 40,649 / 120,219 |
| 升级 V3：scheduleBatch / executeBatch | 40,649 / 120,092 |
| 合计 | 13,856,446 |

签名权重探测：1/3 签名权重 1/2 不足；治理账户原私钥 `PERMISSION_ERROR`。拒绝路径（均为链上模拟）：
实现合约直接初始化、部署者直接 `createSpender`、未到 ETA 执行、节点 owner 绕过 Factory 升级、`initializeV3` 重放。

## 第三阶段：Nile 三钱包 2/3 → Timelock → Factory → V1→V2→V3 → 合约多签

### 角色（全部是你自己控制的 Nile 账户，配置文件只写地址）

| 角色 | 作用 | 资金 |
| --- | --- | --- |
| 治理账户 G | 新账户；权限更新后 Owner 与 Active 都是 A/B/C 2/3，Active 只允许 TriggerSmartContract。Timelock 的提议/执行/取消者 | 约 300 Nile TRX（权限更新 100 TRX 手续费 + 6 笔治理交易的 Energy/带宽） |
| 签名人 A / B / C | 三个不同钱包里的账户，各持一票；迁移后也是合约多签的 owner | 迁移前少量即可；迁移后各自支付自己交易的 Energy（提交约 36–39 TRX、确认约 2.3 TRX、执行约 5.7–45 TRX） |
| nodeOwner | 节点 owner（`createSpender` 的参数），不能等于 G | 不需要 |
| 部署者 | tron-policy `.env` 中的 Nile 测试密钥；部署后在 Factory/Timelock 上没有任何角色 | 约 1306 TRX（按 TRE 实测 Energy ×1.15 × 100 sun；可质押 Energy 抵扣） |

### 流程

```powershell
cd packages/sync-node-tron
copy nile-sync-config.example.json nile-sync-config.local.json   # 只填地址；timelockDelaySeconds 60..172800
node scripts/nile-gov-server.mjs --enable-broadcast              # http://127.0.0.1:8780/
# PowerShell 会吞掉 `npm run … -- --flag` 里的 `--`，开关传不到脚本；带参数时直接用 node 调用。
# 启动日志必须显示 "broadcast ENABLED"。
```

1. 页面第 1 步：用 **G** 连接 TronLink，生成并签名 AccountPermissionUpdate（不可逆，签名前逐项核对 A/B/C 与 2/3），广播并等待 SUCCESS。
2. `node scripts/nile-deploy.mjs`（只读预检）→ `node scripts/nile-deploy.mjs --execute`：部署 DataNode / V2 / V3 / Timelock / Factory，
   Factory 角色交给 Timelock，部署者放弃管理员。中断后重跑只按链上状态续做，已记录的交易不会重发。
3. 刷新签名页（服务每次请求都会读取清单，无需重启），第 3 步依次执行 `create` → `upgrade-v2` → `upgrade-v3`，每个操作 `schedule` 与 `execute`
   （ETA 之后）各需 A/B/C 中任意两人在各自钱包里用 permission id 2 联署；第二个签名达到门槛后由页面广播。

4. `node scripts/nile-deploy-multisig.mjs`（只读预检）→ `--execute`：部署 `SyncNodeMultisig([A, B, C], 2)`，
   写入 `nile-msig-manifest.local.json`。部署者在多签上没有任何权限，增删成员与改门槛只能由多签提案自调用。
5. 签名页第 3 步选 `migrate-multisig`（必须在 `upgrade-v3` 完成之后）：G 最后一次经 2/3 原生多签安排并执行一个 Timelock 批次，
   把 PROPOSER / EXECUTOR / CANCELLER 授予多签、再从 G 收回。执行后 G 在 Timelock 上没有任何角色。
6. 打开 `http://127.0.0.1:8780/msig`：之后的治理全部通过合约多签。每个签名人用**自己的账户**发普通合约调用
   （owner 权限、单签名），钱包显示“触发智能合约”，**不涉及任何账户权限变更**：
   提交提案（提交即第 1 个确认）→ 另一人确认 → 任一人执行（多签调用 Timelock `scheduleBatch`）→ 等待延迟 →
   再以同样方式提交、确认、执行 `executeBatch`。迁移后的验收操作 `create-node-2`：经 Factory 为 nodeOwner 创建第 2 个节点
   （CREATE2，nonce 1，模板为 V3，地址可预先计算），其 Timelock 前置操作是迁移本身。

服务端每一步都会重新核对：交易体、txID、过期时间（30 分钟签名窗口）、`Permission_id`、调用数据与链上 `hashOperationBatch`、
签名人在 A/B/C 内、`getsignweight` 权重；任何不符都拒绝并停止。广播默认关闭，需 `--enable-broadcast`；
已广播的交易只查链不重发；同一时间只允许一笔待签交易。合约多签模式下另有：只为 A/B/C 构建交易，签名必须来自构建时的那个钱包；
确认 / 执行前，提案内容必须与本地编码的 Timelock 调用逐字节一致（服务端与页面各查一次，页面经钱包自己的节点读取提案），
不认识的提案一律拒绝；同一内容已有未执行提案时拒绝重复提交；提交前先模拟“多签调用 Timelock”是否会被接受。

### 转账提案：用合约多签管理 Nile 测试资金

转账提案**不依赖迁移**，多签部署后即可使用。资金在多签合约地址上，转出必须 2/3：

- **充值**：从任意 Nile 钱包直接向多签地址转 TRX 或 Nile USDT（`TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf`，6 位小数）。
  `/msig` 状态区的 `funds` 显示充值地址与余额。这一步是普通转账，与多签无关。
- **转出**：在 `/msig` 的“转账提案”选资产、填收款地址与金额 → 签名人 X 提交（即第 1 个确认）→ 另一人确认 → 任一人执行。
  三步都是签名人用自己账户发的普通合约调用（TronLink 显示“触发智能合约”，调用的是多签合约，不是 USDT 合约）。
- **撤销**：已确认、尚未执行的提案，确认者可以撤销自己的确认；确认数回到门槛以下就不能执行。

提案内容的固定格式（服务端与页面都只认这两种，按字节比较）：

| 资产 | 提案 `target` | `value` | `data` |
| --- | --- | --- | --- |
| TRX | 收款地址 | 金额（sun） | 空 |
| 列出的代币（Nile 只有 USDT） | 代币合约 | 0 | `transfer(收款地址, 金额)` 的标准 ABI 编码，不多不少 |

核对规则：

- 页面把你输入的资产 / 收款地址 / 金额锁定，服务端构建的交易必须编码出完全相同的转账才允许签名；
- 确认 / 执行 / 撤销前，页面经钱包自己的节点读取链上提案，解码后重新编码，与链上字节逐字节一致才算识别；
  多一个字节、代币转账附带 TRX、未列出的代币、`approve` 等其他调用、转给多签自己或代币合约、金额为 0，一律视为未识别，
  服务与页面都拒绝确认或执行（撤销自己的确认不受此限）；
- 提交时金额不得超过多签当前余额，同一资产 / 收款人 / 金额已有未执行提案时拒绝重复提交；
- 执行前再查一次余额：TRON USDT 的 `transfer` 返回 `false`（多签不检查返回值），余额不足的代币若不回滚，
  执行会“成功”却没转出；因此余额不足时服务拒绝构建执行交易。

提案编号与 `create-node-2` 的提案共用同一序列，按页面显示的编号操作。

TRE 彩排第 [7] 步覆盖：USDT 行为夹具（`transfer` 返回 `false`）、铸币与 TRX 普通转账充值、超余额 / 转给自己 / 未列出资产 /
0 金额 / 小数位过多 / 非签名人被拒；12.5 TRX 经 A 提交、B 确认、C 执行，收款方余额精确 +12.5；
250 USDT 经 B 确认后撤销 → 1/2 不能执行 → C 确认 → A 执行，收款方得 250、多签剩 750；
两个各 600 的提案都已确认，执行第一个后第二个因余额不足被拒；直接上链的“多一个字节”的转账被列为未识别、确认被拒；
未列出 USDT 的服务实例把同一 USDT 提案视为未识别。

### Timelock 取消提案与更换签名人提案

两种提案与转账提案一样走“提交 → 确认 → 执行”，都是签名人自己账户的单签合约调用，服务与页面都按字节识别：

| 提案 | `target` | `value` | `data` | 前提 |
| --- | --- | --- | --- | --- |
| 取消 | Timelock | 0 | `cancel(操作 ID)` 的标准编码 | 多签持有 CANCELLER_ROLE（msig-first 从部署起；G 路线在 `migrate-multisig` 之后）；操作处于 Waiting / Ready |
| 更换签名人 | 多签自身 | 0 | `replaceOwner(旧, 新)` 的标准编码 | 旧地址是当前成员；新地址不是成员、不是合约 |

取消：

- `/msig` 下拉框列出本部署已知、正在排队的操作；也可直接填操作 ID，取消本部署不认识的排队操作
  （例如有人绕过服务排进 Timelock 的调用），这类提案显示为“本部署未知的操作”。取消只删除排队，不执行任何调用。
- 提交前检查操作状态、同一 ID 是否已有未执行的取消提案，并模拟“多签调用 Timelock 的 `cancel`”；执行前再查一次状态。
- 取消后操作回到 Unset，可以重新排队（操作 ID 不变）；针对它的未执行 execute 提案会在链上失败，确认者可撤销自己的确认。

更换签名人：

- 门限保持 2/3，一次只换一个成员。新签名人不能是本部署的任何合约（Timelock、Factory、实现、节点、多签本身），
  服务另查该地址链上没有合约代码；页面经钱包自己的节点读取当前成员再核对一次。被换下的地址在执行后立即失去全部多签权限。
- 执行即进入新纪元：所有未执行提案已有的确认作废，需由新的成员组合重新确认。构建时若有其他带确认的未执行提案，
  服务在待签交易的 `warnings` 里列出编号，页面同时提示。
- 执行后链上成员与配置不一致，服务停止构建任何多签交易（状态区 `configOk: false`，并列出链上成员）。
  核对链上成员后，由你把配置里的 `multisigOwners` 改成链上的三个地址并重启服务；`signers` 保持部署时的 A/B/C 不变
  （部署清单与 G 的原生权限按它核对）。页面按 `multisigOwners` 接受连接，部署时的成员仍显示为 A/B/C，新成员显示为“新签名人”。
- G 路线里更换合约多签成员不会改变 G 的原生权限（仍是 A/B/C 2/3）。更换后不要重跑部署脚本：部署核对按部署时的 `signers` 进行。

### 用户授权页 `/approve`：授权给谁、额度多少、钱去哪里

同一个本地服务提供 `http://127.0.0.1:8780/approve`，给普通用户（任意 Nile 地址）使用。资金去向保持现状：
**ops = 节点所有者 nodeOwner（单个私钥账户），代币直接进入这个地址，不经过多签。** 页面不隐藏这一点，而是在授权前逐条写明：

| 项目 | 页面显示（经用户钱包自己的节点读取） |
| --- | --- |
| 授权给谁 | 节点合约地址（TRC-20 `approve` 的 spender）与当前逻辑版本；方式二另给 Permit2 合约额度 |
| 钱会去哪里 | 当前 `ops()` 地址、是否等于配置的 nodeOwner、该账户是单签还是多签 |
| 谁能转走 | 额度内任何人可调用 `sync` / `batch`（代币去 ops，不给调用者）；ops 或所有者可调用 `maintain`，一次转走“额度与余额中较小者”；V3 另有 ops 专用的 Permit2 AllowanceTransfer 拉取（本页从不请求 PermitSingle 签名） |
| 去向能否改变 | 能：所有者可改 ops（`config` / `setOps`），ops 可自行移交（`transferOps`）；页面每次构建前重读 ops，变化即清除确认勾选 |
| 能否升级 | 能：经 Timelock（延迟秒数、当前持有提议 / 执行权的是 G 还是合约多签，取自本地服务）；升级后规则可能变，已有授权继续有效 |
| 你的状态 | USDT 余额、给节点的额度、给 Permit2 的额度、Permit2 内给节点的额度、是否暂停 |
| 怎么撤销 | 额度改为 0（页面按钮或 TronScan / TronLink 授权管理）；已转走的不退回 |

两种方式：

- **普通授权**：默认填具体额度；“无限额度”需要再勾一条“ops 可随时转走我全部 USDT（含以后转入的）”才能构建。
  另有撤销按钮（`approve(节点, 0)`）。TronLink 签名时可以修改授权额度（无限授权会被默认改成当前余额），
  这会重新编码交易；页面不发送这种交易，并提示 TronLink 把额度从多少改成了多少，要用新额度就按它重新构建。
- **Permit2 一次性签名**：第 1 步给 Permit2 额度（Permit2 只凭签名转账）；第 2 步页面先经钱包节点读取 Permit2 的
  `DOMAIN_SEPARATOR` 与本地计算比对、随机 nonce 并确认未用、以链上时间设 30 分钟截止，再把要签的内容（TRON 地址形式）
  完整显示后调用 TronLink `trx._signTypedData`（TIP-712）。签名必须还原为当前地址，并模拟 `syncWithPermit` 成功，
  才允许用户**自己的地址**发送 `syncWithPermit`（去向固定为当时读取的 ops，金额等于签名金额）。签名只在页面内存，
  不上传服务、不导出；关闭页面或点“丢弃签名”即清除。页面写明“任何拿到签名的人都能在截止前提交”。
- 节点仍是 DataNode V1 时（Nile 现状），页面显示“现在授权不会被使用，但升级后会”的提示，并禁用 Permit2 签名。

交易由钱包节点构建（`triggerSmartContract` + 本地编码的 `rawParameter`），页面按 `checkUserCallTx` 核对：单个
TriggerSmartContract、owner 权限、发送方是当前地址、合约与 calldata 与本地编码逐字节一致、不带 TRX / TRC-10、
fee_limit 100 TRX、未签名、txID = sha256(raw_data_hex)、仍有 5 秒以上有效期且不超过 10 分钟。TronLink 签名后
再核对“只多了一个签名”，经钱包节点发送一次并轮询结果；结果不明时提示去 TronScan 查，不重发。广播仍受
`--enable-broadcast` 控制；没开时页面只读演示。页面没有批量拉取或运营方工具。

TRE 彩排 `npm run tre:approve-rehearsal`（在已有治理部署的 TRE 上运行，默认读取 `cache/tre-gov/manifest.json`，
节点 1 为 V3）：55 项检查全部 PASS。新 TRE 账户作为用户，铸造 1000 个 USDT 式代币（`transfer` 返回 false）：

- 页面读取路径：版本、ops = owner = nodeOwner、未暂停、节点 Permit2 = 清单 Permit2、链上 `DOMAIN_SEPARATOR` = 本地计算；
  页面的 `triggerConstantContract` 读法与构建法（签名文本 + `rawParameter`）得到与本地编码相同的调用。
- 普通授权：授权 100 → 无关账户触发 `sync(60)`，60 到 ops、调用者 0；超出剩余额度被拒（`SyncFailed`）；
  非 ops 调 `maintain` 被拒（`OnlyOps`）；ops 调 `maintain` 一次拉走剩余 40；授权 30 后撤销，`sync` 被拒。
- Permit2：给 Permit2 授权 200 → tronweb TIP-712 签名（TRON 地址形式）还原为用户 → 用户提交 `syncWithPermit(70)`，
  70 到 ops、Permit2 额度 200 → 130、nonce 已用；去向不是 ops（`InvalidTargetAddress`）、请求金额不同（`InvalidParams`）、
  他人签名（`InvalidSigner`）、过期（`SignatureExpired`）、超出 Permit2 额度、重放（`InvalidNonce`）、撤销 Permit2 后的新签名均被拒；
  无关账户持有签名也能提交（模拟成功，所以页面不导出签名）。
- 无限授权：ops 一次 `maintain` 拉走用户全部余额（830），随后撤销。
- Energy：`approve` 20,518（撤销 5,518）、`sync` 68,251、`maintain` 46,435、`syncWithPermit` 59,808。

尚未验证：TronLink 真机上的 TIP-712 签名展示与 `_signTypedData` 返回格式（TRE 用的是 tronweb 本地签名，摘要算法相同）；
Nile 上的完整流程要等节点 1 升级到 V2 / V3。

### 为什么从原生权限多签改为合约多签

TRON 原生多签依赖 AccountPermissionUpdate。TronLink 对这类交易的风险提示无法关闭（官方行为，也无法展示权限详情），
每次给新治理账户设置权限都会出现。合约多签只用普通的 TriggerSmartContract，签名人的账户权限保持默认，
因此不会出现该提示。代价是：`SyncNodeMultisig` 是新合约，未经第三方审计；每个签名人要为自己的交易支付 Energy；
提案、确认和执行各是一笔链上交易（原生多签是一笔交易附多个签名）。主网如采用，只用合约多签，不再对任何账户做权限变更。

**官方路径实测（Nile，TronLink 插件内置“账户权限管理”）**：用新建测试账户 D `TTzmDqP1fHu4PcuNDxjRH5e1TvxvWz2cev`
在钱包自带的编辑器里设置与 G 相同的配置（Owner 与 Active 均为 A/B/C 各 1、门槛 2，Active 只开“触发智能合约”）。
交易 `ae2ae77a708ac1693e7cd242692e7d174af4581723ae2425519729e9238c30ea` SUCCESS，100 TRX，带宽在免费额度内；
链上核对 Owner/Active 与预期一致，Active 位图 `0000008000…` 只含 31（TriggerSmartContract），D 自己的 key 已移除。
钱包依次出现四层提示：① 五条多签配置建议（可勾“下次不再提示”）② “保存修改”说明会修改权限并扣 100 TRX
③ 签名页红字“授权更改账户权限存在风险，请谨慎!”（不显示权限细节）④ 倒计时二次确认“可能导致账户被他人控制，甚至资金丢失”。
结论：③④ 对所有 AccountPermissionUpdate 都会出现，内置编辑器也一样，无法去掉；内置编辑器的优势在于签名前表单里能看到完整配置，
并有官方配置建议与费用确认。因此需要原生权限时，推荐用 TronLink 内置编辑器、一次性写入最终配置，并先在 Nile 用测试账户演练。

### 合约多签优先（msig-first）：全程没有权限变更

AccountPermissionUpdate（类型 46）的风险提示去不掉；TRC20 转账、多签提交 / 确认 / 执行都是 TriggerSmartContract（类型 31），
钱包只显示“触发智能合约”。Nile 现有 G 路线里唯一的类型 46 是 G 那一次权限更新。msig-first 把它从流程里拿掉：
部署者先部署 `SyncNodeMultisig([A, B, C], 2)`，再部署 `TimelockController(delay, [多签], [多签], 0)`，
多签从部署起就是唯一的提议 / 执行 / 取消者，不存在治理账户 G，也没有迁移步骤。主网或任何新网络如采用，用这个模式。

```powershell
# 配置只写地址；没有 governance 字段（写了会被拒绝），文件名须以 config.json / config.local.json 结尾
# {"mode":"msig-first","network":"nile","signers":["T…A","T…B","T…C"],"threshold":2,"nodeOwner":"T…","timelockDelaySeconds":600}
copy nile-msig-first-sync-config.example.json nile-msig-first-sync-config.local.json
node scripts/nile-deploy.mjs --config nile-msig-first-sync-config.local.json             # 只读预检
node scripts/nile-deploy.mjs --execute --config nile-msig-first-sync-config.local.json   # 部署 6 个合约 + 2 笔角色调用
node scripts/nile-gov-server.mjs --config nile-msig-first-sync-config.local.json --port 8781 --enable-broadcast   # / 跳转到 /msig
```

- `/msig` 的提案下拉框按清单给出 `create` → `upgrade-v2` → `upgrade-v3` → `create-node-2`；每个操作都是
  提交 → 确认 → 执行 `scheduleBatch`，等待延迟后再提交 → 确认 → 执行 `executeBatch`，全部是签名人自己账户的单签合约调用。
- 链上顺序保证：每个操作的 Timelock 前置操作（predecessor）是上一个操作，即使有人绕过服务提前安排了后一步，
  Timelock 在前一步执行之前也会以 `TimelockUnexecutedPredecessor` 拒绝执行。`create` / 升级批次的调用与盐与 G 路线相同，
  只是前置不同；服务和页面只在 msig-first 清单下才把它们识别为多签提案。
- 服务拒绝构建权限更新和治理账户交易；`nile-deploy-multisig.mjs` 拒绝运行（多签已在主部署里）；
  待签记录与日志另存为 `cache/nile-msig-first-*`、部署状态为 `cache/nile-msig-first-deploy-state.json`，与 G 路线互不影响。
- 部署检查另加：Timelock 只由自己管理角色、A/B/C 本人在 Timelock 上没有任何角色、多签成员与门槛、部署者不是成员、
  多签运行时哈希 = 构建产物、不经提案不能改成员。转账提案与 G 路线完全相同。

TRE 彩排 `npm run tre:msig-first-rehearsal`（需新启动的 TRE）：170 项检查全部 PASS。覆盖：七个账户开始时为默认权限；
带治理账户的 msig-first 配置、权限更新、治理账户交易、单独部署多签均被拒；部署与重跑不重发；多签从部署起独占三个角色；
A 与部署者不能直接调用 Timelock；`create` 的提交 / 确认 / 执行（含非签名人、替别人签名、重复提案、确认不足、ETA 前执行等拒绝路径）；
**绕过服务直接提交并安排 `upgrade-v2`，两者都到期后链上模拟执行 `upgrade-v2` 返回 `TimelockUnexecutedPredecessor`**，
服务也拒绝提前提交；随后按序完成 V1→V2→V3（initialized 1→2→3）和 `create-node-2`（V3，initialized 1，节点 1 不变）；
**取消**：已完成 / 未排队的操作、格式错误的 ID 被拒；`upgrade-v3` 排队后经 A 提交、B 确认、C 执行取消 → 回到 Unset、节点仍是 V2，
重复取消被拒 → 以同一操作 ID 重新排队后按期完成升级；绕过服务直接提交并执行一个未识别的 `schedule(updateDelay(3600))`，
服务列为未识别并拒绝确认，随后按操作 ID 取消（显示为“本部署未知的操作”），排队被删除、延迟不变；
多签收 20 TRX 后经转账提案转出 5 TRX；**更换签名人**：替换非成员 / 换成已有成员 / 换成部署合约 / 换成其他合约（Permit2）/
新旧相同均被拒；先留一个只有 A 确认的 1 TRX 转账提案，A 提交 C → D 时警告列出该提案，重复提交被拒；B 确认、C 执行后
链上成员 A/B/D、门限 2、纪元 +1；旧配置下服务拒绝构建；以 `multisigOwners = A/B/D` 重启服务后，原转账提案确认数为 0，
C 被服务和链上（`NotOwner`）拒绝，D 确认后 1/2 不能执行，A 重新确认、B 执行，收款方 +1 TRX；
最后扫描第 1–111 个区块：创建合约 7、触发合约 48、普通转账 1，**AccountPermissionUpdate 0**，七个账户结束时仍为默认权限。

| msig-first 交易（TRE 实测 Energy） | Energy |
| --- | --- |
| 部署（DataNode / V2 / V3 / 多签 / Timelock / Factory + 2 笔角色调用） | 12,556,559 |
| 提交 `create` schedule / execute 提案 | 392,660 / 357,309 |
| 提交升级 schedule / execute 提案（3 个调用，calldata 更长） | 628,284 / 607,932 |
| 确认 | 22,883 |
| 执行 schedule：`create` / 升级 | 56,938 / 70,104 |
| 执行 execute：`create` / `upgrade-v2` / `upgrade-v3` / `create-node-2` | 510,713 / 149,844 / 149,717 / 452,986 |
| 提交 / 执行取消提案 | 122,743 / 33,038 |
| 提交 / 执行更换签名人提案 | 143,094 / 101,885 |
| 新纪元里重新确认（同一成员此前确认过） | 7,883 |

代价：四个操作合计约 566 万 Energy（Nile 按 100 sun 约 566 TRX，分摊在 A/B/C 各自的交易上），高于原生多签
（G 路线 `create` 两笔共约 51 万 Energy，另加每笔 1 TRX 多签费和一次 100 TRX 权限更新费）。主要成本是提交时把完整 calldata 存进合约；
可用质押或租赁 Energy 抵扣。换来的是：任何账户都不需要权限变更，钱包全程不出现权限警告，签名人账户保持默认权限。

### TRE 彩排（同一套服务与部署代码）

`npm run tre:gov-rehearsal`（需新启动的 TRE 容器）：126 项检查全部 PASS（第 [7] 步转账提案见上节）。覆盖权限更新、部署与重跑续做，
三个操作各自 A+B 安排、C+A 执行；拒绝路径包括：签名人以外的账户签名、篡改过的已签副本、1/3 权重广播、
同一签名人签两次（节点返回 “has signed twice!”）、ETA 之前执行、跳过顺序、未开启广播、重复广播、已完成的操作重建。
之后部署多签（重跑不重发）、迁移前多签被拒、G 经 Timelock 完成迁移、迁移后 G 不能再安排、迁移操作不能重放，
再由 A/B/C 以普通合约调用完成 `create-node-2` 的提交 / 确认 / 执行两轮；拒绝路径包括：非签名人、
替别人的交易签名（链上 `PERMISSION_ERROR`）、重复提案、确认不足时执行、重复确认、ETA 之前提交执行、未识别的提案。
第 2 个节点在预测地址，实现 = SyncEngineV3、initialized 1、owner/ops = nodeOwner、factory = Factory；第 1 个节点不变（V3，initialized 3）。

| 合约多签交易（TRE 实测 Energy） | Energy |
| --- | --- |
| 部署 SyncNodeMultisig | 1,375,249 |
| G 执行 `migrate-multisig`（6 个角色调用） | 134,713 |
| 提交 schedule 提案 / 提交 execute 提案（提案保存完整 calldata） | 392,660 / 357,309 |
| 确认 | 22,883 |
| 执行 schedule 提案 / 执行 execute 提案（含 CREATE2 部署代理） | 56,938 / 452,986 |
| 提交 TRX 转账提案 / 提交 USDT 转账提案 | 82,018 / 171,312 |
| 确认转账提案（TRX / USDT） | 22,883 / 27,343 |
| 撤销确认 | 9,247 |
| 执行 TRX 转账 / 执行 USDT 转账（收款方首次持有 / 已持有） | 32,229 / 62,041 / 44,041 |

TRE 适配：TRE 构建的交易默认 12 小时过期，服务端统一改写为“当前时间 + 签名窗口”；`getsignweight` 在权重足够时
省略 `result.code`（枚举 0），按缺省为 ENOUGH 处理并交叉核对权重。

### Nile 实测（chainId 3448148188，Timelock 延迟 600 秒）

| 步骤 | 结果 | txID |
| --- | --- | --- |
| G 权限更新为 A/B/C 2/3（G 自己签名，100 TRX） | SUCCESS | `f8263be86924bc4b13a072a6431620464f0be7b1d5e85ec272b3ad0b83b5cfcb` |
| 部署 DataNode / V2 / V3 / Timelock / Factory + 移交与放弃角色（7 笔，Energy 与 TRE 相同，9 项检查 PASS） | SUCCESS | 见 `nile-sync-manifest.local.json` 的 `deployments` |
| `create` scheduleBatch（A + B，Energy 29,421，费用 4.7751 TRX，含 1 TRX 多签费） | SUCCESS | `8606329490d2809ed42d1785ca5b86cff36e460d1beb42c1ed8383137618cbeb` |
| `create` executeBatch（B + A，Energy 483,317） | SUCCESS | `23ea19135f38682809f89e2eb1ea29b37ecf473c863a7dfcf97e4c9308d1d7f5` |
| 部署 SyncNodeMultisig `TTuz4tBdWUhssgaQZHdLcq4k15V4YjbXHu`（Energy 1,375,249，5 项检查 PASS） | SUCCESS | `5e34c3bf8acc13e4fb348ba7abde748645d89411e718f90bb235a52861a034e3` |
| 充值：A 向多签普通转账 100 TRX、100 USDT | SUCCESS | （TronLink 直接转账） |
| 转账提案 #0 提交：5 TRX → nodeOwner（A，Energy 97,018，10.1138 TRX） | SUCCESS | `4e7bfee64d3cacf97ad55c64f2df55d7835c91a3e72d7c62a5e2fe36c0a3bef3` |
| 转账提案 #0 确认（C，Energy 22,883，2.2883 TRX） | SUCCESS | `12205f2d86f1f2bdbd7fd1de6ba0c0a39ddefed6145a0bd0d7b4fcfd1c1273be` |
| 转账提案 #0 执行（C，Energy 32,229，3.5369 TRX；内部转账 5,000,000 sun 多签 → nodeOwner） | SUCCESS | `8e8aca2e72a4e6a4f05e1211e9072d58f12c82dc2b86d3359137c36e29334856` |

`create` 之后链上核对：操作 Done；节点 `TLvWgmb7yNj2MbgYZyctvuab24EotuSQtF` 在预测地址且有代码，实现 = DataNode，
initialized 1，owner/ops = nodeOwner，factory = Factory。这是 Factory CREATE2 在 Nile 上的首次通过。
转账提案 #0 执行后链上核对：多签 100 → 95 TRX，nodeOwner 余额 5 TRX（此前为 0），#0 executed，确认人 A + C；
确认与执行的 Energy 与 TRE 完全一致（提交在 Nile 上为 97,018，TRE 为 82,018）。
待执行：`upgrade-v2`、`upgrade-v3`、`migrate-multisig`（G 原生多签），然后 `/msig` 上的 `create-node-2`（合约多签）。

## Nile：SyncAccountFactory、真实 passkey、TRONScan

### 只读确认 P-256 路径

Nile 链参数 `getAllowTvmShangHai` / `Cancun` / `Prague` / `Osaka` 均为 1；对 0x100 的模拟创建探测（与 TRE 同一 Wycheproof 向量）
返回 `…01`，Energy 13,414，与 TRE 完全相同。因此 Nile 上 SyncAccount 走原生 `P256VERIFY`，资源按上文对比表的 **P256VERIFY 列** 估算
（`getEnergyFee` = 100 sun）。

### 部署 SyncAccountFactory

```powershell
npm run nile:deploy-account                         # 预检：Nile chainId、Osaka + P256VERIFY 探测、当前构建、部署者资源；不发送
node scripts/nile-deploy-account.mjs --execute      # 广播一笔部署（部署者 = tron-policy/.env 中的 Nile 专用密钥，不打印）
```

广播前先把 txID 写入 `cache/nile-account-deploy-state.json`；结果不明时按 txID 查链，不重发；重跑时从状态文件续查。
部署后核对：工厂与实现的运行时代码与 `build-tvm` 逐字节一致（immutable 位置屏蔽后比较，再单独核对取值：
工厂 `accountImplementation` = 实现地址，实现的 `factory` / UUPS `__self` = 工厂 / 自身）、`implementation.factory()` = 工厂、实现不能直接初始化。
结果写入 `nile-account-manifest.local.json`。

| Nile 实测（chainId 3448148188） | 结果 |
| --- | --- |
| SyncAccountFactory | `TDQDJcQw1zNwGqakUkbmGx83zeS3hYj8Zv` |
| SyncAccount 实现（工厂构造时部署） | `TVhRXuU22VWdbx9kVc2hys6an7T9GuFeZP` |
| 部署交易 | `1eaf3198a4452545185b4748afa7b1d8aaa8ca76f5a39745612b82eab50e6b31`，区块 72127150，SUCCESS |
| Energy / 费用 | 4,170,109（与 TRE 相同）/ 439.4069 TRX（含带宽） |
| 运行时代码 | 工厂、实现均与 `build-tvm` 一致；实现直接 `initialize` → `InvalidInitialization()` |

### 浏览器真实 passkey 一轮

```powershell
npm run nile:passkey                                          # 只做签名校验与 Nile 模拟，不发送
node scripts/nile-passkey-server.mjs --enable-broadcast       # 允许由中继账户发送（仍需在页面逐步点击）
```

用 `http://localhost:8792/` 打开（WebAuthn 的 rpId 不能是 IP，用 `127.0.0.1` 打开会被拒绝）。页面不需要钱包：

1. 浏览器 `navigator.credentials.create` 创建 ES256 passkey（要求用户验证），页面只把公钥（SPKI）和凭据 ID 交给本地服务；
   服务推导反事实账户（passkey 权重 1，可选一个 K1 恢复地址权重 1，门槛 1），本地 TIP-26 预测必须等于链上 `predictAccount`。
   账户已部署后，页面第 5 步可重复：passkey 签 Execute → 中继 `executeWithSignatures`（精确额度路径与 `nile:wallet-execute` 相同；每份计划最多一次）。
   第 6 步是签名人管理：`addSigner`（K1）/ `removeSigner` / `setThreshold` 都是 `onlySelf`，计划只有一条“账户 → 账户”调用，
   后置校验签名人权重与门槛（`scripts/signer-admin-core.mjs`）；新增的 K1 权重 ≥ 门槛时可在 `nile:wallet-execute` 页单独签名操作账户。
   Nile 实测：passkey 单签为 `TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bn` 添加 K1 `TVjvioXR6XKuBKbNYvCbf3SZQz86zqauRe`（权重 1），
   tx `edc015ea8a738fd6a3540c38a7bdfcf25d0e4cef75fb5a533a9f0ccbb9a77f0d` SUCCESS，Energy 138,411；nonce 2 → 3，门槛 1，
   总权重 3（passkey / TC9FRA… / TVjvio… 各 1），6 项上链后校验全部通过。
2. **create**：服务构建 Execute 摘要（`approve(Permit2, 无限)` + 后置校验 allowance = 无限，nonce 0，15 分钟截止），页面列出签名内容后
   `navigator.credentials.get` 签名；服务核对断言（type、challenge = 摘要、origin = `http://localhost:8792`、rpIdHash、UP+UV、BE/BS、
   用注册公钥验签、s 归一为 low-s），再在 Nile 模拟 `createAndExecuteWithSignatures`；点“中继广播”才发送。
3. **fund**：中继账户给账户转 1 USDT（普通 TRC-20 转账）。
4. **permit（TRC-1271）**：Permit2 `PermitTransferFrom`（1 USDT，spender = 节点，去向 ops）的摘要包进账户的 `SyncAccountMessage`，
   用 passkey 签名；服务先核对 `account.hashMessage` 与本地一致、`isValidSignature` 返回 `0x1626ba7e`，再模拟并中继 `syncWithPermit`。

每笔发送前先把 txID 写入 `cache/nile-passkey-state.json`；结果不明时页面“查链”按 txID 读取，不重发；同一步已有未失败的交易时拒绝再发。
状态文件只含公钥、地址和 txID。已用软件认证器（Node）对 Nile 做过不发送的冒烟：只有 UP / 签错摘要被拒，正确断言模拟
`createAndExecuteWithSignatures` 成功（Energy 436,934），未开广播时中继被拒，用 IP 访问返回 421。

页面加载时显示 `isUserVerifyingPlatformAuthenticatorAvailable()` 与 `getClientCapabilities().hybridTransport`，
WebAuthn 报错（`NotAllowedError` / `InvalidStateError` / `SecurityError` / `NotSupportedError`）按原因给出中文说明。

| Nile 真实 passkey 一轮（2026-10-25） | 结果 |
| --- | --- |
| 签名人 | 浏览器 passkey（P-256，权重 1）+ K1 恢复地址 `TC9FRAgg9Mwq48pxFfZ5d3bsEfi1vH1Cc4`（权重 1），门槛 1；断言 flags `0x05`（UP + UV，BE = BS = 0，设备绑定凭据） |
| 账户 | `TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bn`（部署地址 = 注册时的反事实预测） |
| create：`createAndExecuteWithSignatures` | `1ea25bd84525f4826b3b9bf11a2c5dbdc413e3f83663b302b05ee7845a5b617c`，区块 72127946，SUCCESS；Energy 531,930，费用 55.364 TRX（中继支付）；检查：已部署、`factory.isAccount` = true、`allowance(account → Permit2)` = 无限、nonce = 1 |
| fund：中继转入 1 USDT | `49a2bb4e573b68d6184f12bc8b2814ca3e5e3a11b9a7b354628d30378321b3a1`，区块 72127989，SUCCESS；Energy 29,650 |
| permit：TRC-1271 + `syncWithPermit` | `3a54dc6e53ab2a1021ecde96ac832250d219a26e28ea650c2f6eb5df62e8e0e1`，区块 72128007，SUCCESS；Energy 104,055，费用 11.8405 TRX；`isValidSignature` = `0x1626ba7e`；账户 1.0 → 0.0 USDT，ops +1.0 USDT |

三笔的模拟 Energy 与上链实际值完全相同。create 比冒烟测试多 94,996 Energy：冒烟只登记了 passkey 一个签名人，
本轮多一个 K1 恢复签名人，创建时多写一份签名人存储。

### Nile：外部钱包 A → S 两层 max + 日常划转（2026-10-27）

`http://localhost:8792/` 第 6/7 步，broadcast ENABLED。第一层由 A 的 TronLink 签名（本地 Nile 节点构建未签名交易后广播）；第二层 A 签 PermitSingle，中继提交 `Permit2.permit`；日常划转由 passkey 签 `EXTERNAL_ALLOWANCE_TRANSFER`，中继 `executeWithSignatures`。

| 步骤 | 结果 |
| --- | --- |
| A / S / B | A=`TVjvioXR6XKuBKbNYvCbf3SZQz86zqauRe`；S=`TF2GGX9SSCqmgpYyR8PSsRAKhraZQSy3Bn`；B=`TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD` |
| 第一层 `USDT.approve(Permit2, uint256.max)` | `ce3fd7fe83d1a35ffdf20e33ecbc69a8ab4f9be90b211f3daea42446aefb4a06`，区块 72172744，SUCCESS；链上 `externalLayer1=max` |
| 第二层 `Permit2.permit`（spender=S） | `867c6b679af300e1e80aa21de2c61a2d6fa9a65586140f198582771853b3ae27`，区块 72172802，SUCCESS；Energy 28,464；checks：amount=`uint160.max`、expiration=`uint48.max`、nonce 0→1 |
| 划转 1 USDT（`1000000`） | `536fd7cccd79260c7f415702c699001837a6f5bf8f55c7b8e97e29294ba69e24`，区块 72172892，SUCCESS；Energy 60,009；S nonce 3→4；Transfer `A→B value=1000000`；第二层仍无限 |
| 划转 2 USDT（`2000000`） | `59fb50b33076f45a68084ffd8859109fd1dcb01bae190018b525a368b9775f83`，区块 72172961，SUCCESS；Energy 60,009；S nonce 4→5；Transfer `A→B value=2000000`；第二层仍无限；B 余额展示从约 `1000.000001` → `1002.000001` USDT（绝对余额，非单笔增量） |

说明：证据里曾把 B 的**绝对余额**写成 “received the planned amount”，易与单笔金额混淆；链上 Transfer 事件已核对为 `1000000` / `2000000`。后续核对改为以 Transfer 事件金额为准。撤销第二层未在本轮 Nile 广播（TRE [9] 已覆盖）。主网仍 **NOT APPROVED**。

### Nile：外部钱包 A → S 直接额度（无 Permit2）+ 日常划转（2026-10-27）

`http://localhost:8792/` 第 9 步，broadcast ENABLED。A 经 TronLink 签署 `USDT.approve(S, uint256.max)`（本地 Nile 节点构建，TronLink 只签名）；日常由 passkey 签 `DIRECT_ALLOWANCE_TRANSFER`，中继 `executeWithSignatures` 调用 **USDT.**`transferFrom(A,B,amount)`（不经 Permit2）。后置校验按 1:1：`balanceOf(A)=前−amount`、`balanceOf(B)=前+amount`；执行后核对 Transfer 事件与 `Executed` 事件中的计划 nonce（不以事后 live nonce 作为旧交易成败判据）。

**首次授权资源赞助（Stake 2.0）**：不改 SyncAccount，也不移植 ERC-4337 / Paymaster / EIP-7702。R（默认与中继同址）先一次性 `freezeBalanceV2` 建池（`npm run tron:resource-sponsor-init` 预览，`--execute` 才质押；每笔 FREEZE 先写入 SQLite 再广播，未确认前禁止再质押）。开通时页面带稳定 `requestId`；**先 `getaccount(A)`**（TRX=0 仍可能已激活），未激活则 R 发 `AccountCreateContract`（账本类型 `ACTIVATE_ACCOUNT`，先落库再广播；UNKNOWN 按原 txID 恢复、不重复激活；失败则不进入委托）。激活后再按 `estimateenergy` + protobuf 估算缺口，用 R 的网络 Total\* 定价（A 的空 `getaccountresource` 不单独定价），原子预留并 `delegateResource`。默认 `bandwidthMode=STAKED_POOL_ONLY`（环境变量 `NILE_SPONSOR_BANDWIDTH_MODE`）：只认 A 的质押／委托带宽池（`NetLimit−NetUsed`），免费带宽不参与充足判断；不足由 R 另质押并委托 `BANDWIDTH`（ENERGY 质押不能当带宽）；签名后按已签交易实际体积复核，不足不回退免费池、不广播。结算单独记录 `freeBandwidthUnused`（对比广播前后 `NetUsed`／`freeNetUsed` 与回执；仅有 `net_fee=0` 不足以证明未用免费带宽）。A 只签 approve；过期标 EXPIRED 并复用委托。授权与资源回收状态分开。恢复定时器串行处理未决交易／回收／结算。页面：检查账户 → 服务方激活 → 检查资源 → 补充资源 → 钱包签名 → 授权确认 → 已开通（另标「资源回收中」）；R 可委托份额不足时停在「等待服务方补充资源」（`resourceState=WAITING_CAPACITY`、`resourcesSufficient=false`，`READY` 只表示最近一次检查资源足额）；没有在途 approve 的任务自最近一次更新起保留 30 分钟（`holdExpiresAt`），期间 R 补足后点同一按钮继续本任务，超时由恢复定时器取消并收回已委托份额，再点会新建任务（`getaccount(A)` 已存在则不重复激活）。关闭赞助：`NILE_RESOURCE_SPONSOR=0`。核心：`resource-sponsor-store.mjs` / `service` / `evidence` / `recovery` / `core`。

| 步骤 | 结果 |
| --- | --- |
| A / S / B | 同上（A=`TVjvio…auRe`；S=`TF2GGX…3Bn`；B=`TKvQt…e6a9`） |
| `USDT.approve(S, uint256.max)` | `cfd6dd85216ed86667b0776281885605a34fb5e307a8298c147b0649a3f89fbe`，区块 72174252，SUCCESS；Energy 22,688；`directAllowance=max` |
| 划转 1 USDT（`1000000`） | `9c856d69e6c6b9f6ae22eb22da8a89458b1853c7b7d838a8afc6feb104a3f2af`，区块 72174339，SUCCESS；Energy 59,034；S nonce 5→6；Transfer `A→B value=1000000`；额度仍 max；S 持仓 0 |
| 划转 2 USDT（`2000000`） | `13ba03c3f4632961f56f4382592506bcebe03d529c206ca74363bd9c74fc71a9`，区块 72174369，SUCCESS；Energy 59,034；S nonce 6→7；Transfer `A→B value=2000000`；额度仍 max；A 余额展示 997→994 USDT |

Permit2 两层授权路线保留可用；本路线与之并行。8794 K1 页尚未接入 `DIRECT_ALLOWANCE_TRANSFER`（不影响合约侧 K1 权限）。主网仍 **NOT APPROVED**。

### Nile：TronLink 钱包转账（`/native` = `/wallet-transfer`，同一 8792 服务）

用户用 TronLink 官方的通行密钥（或密码）解锁钱包，由自己钱包 A 的原有私钥（K1 签名）在 TronLink 中确认转账；服务端 R 只核对并提交 A 已签好的交易，不附加签名。不需要新增密钥 K、`business` 权限或权限更新费，也不经过 SyncAccount S、Permit2 或 `P256Native.sol`（这些代码保留，但本入口不调用）。页面不调用 `navigator.credentials`。

- **业务类型**：`WALLET_USDT_TRANSFER`（沿用 sponsor 账本，操作类型 `WALLET_TRANSFER`；旧库启动时重建 CHECK 约束并保留数据）。任务记录 requestId、网络 / chainId、A、B、USDT 合约、整数金额、状态、已准备交易与 txID、过期时间。纯逻辑在 `native-permission-core.mjs`（`plainWalletProblems`、`checkNativeTransferTx` 的 `ownerSigned`），页面判断在 `wallet-transfer-page-core.mjs`，编排在 `native-permission-service.mjs`。
- **连接**：页面请求 TronLink 连接（`tron_requestAccounts`：拒绝 / 已有请求排队 / 锁定分别提示；锁定时请在 TronLink 弹窗中用通行密钥解锁）→ 读取 TronLink 当前选中的账户作为 A（只读）→ 用创世块确认 Nile → 服务端用自己的节点再核对网络 → 读余额。监听 TronLink 的账户 / 节点 / 锁定消息：一旦变化，清除待签计划并重新读取，变化前准备的交易不会被签名或提交。
- **服务端检查**：A / B 地址（B ≠ A）、金额 > 0 且精确换算（`1.25` → `1250000`，最多 6 位小数，不接受科学计数法等）、链上 `decimals()` 与配置一致、A 的 USDT 余额足够。A 必须是普通单签钱包：owner 权限只有 A 自己的密钥且单独达到门槛；原生多签或 owner 已更换的账户直接拒绝，不当作单签处理。
- **交易**：TriggerSmartContract，owner A、USDT `transfer(B, amount)`、call_value 0、默认 owner 权限（不带 `Permission_id`）。签名前页面经 TronLink 自己的节点重新读取 A，在本地重新核对交易、确认 A 仍被选中、网络未变、剩余有效期足够，并显示 from / to / 代币 / 金额，然后由 TronLink 签名。
- **签名后（服务端）**：txID、`raw_data_hex` 与 `raw_data` 必须与准备的交易完全一致（键顺序无关）且只追加一个签名；签名恢复为 A；`getsignweight` 通过；A 的 owner 权限复核；过期窗口足够；余额与资源复核。任何替换都拒绝，不保存、不广播。
- **提交与确认**：先落库 → 标记 → 广播一次 → 保存结果 → 查询；R 不附加签名。超时 / 结果不明只按原 txID 查链（必要时重发同一份字节），不生成第二笔；只有在确认未上链且已过期后才重新准备。确认要求回执 SUCCESS、owner A、该笔 USDT 转账、恰好一个 `Transfer(A, B, amount)` 事件；保存费用与资源用量。
- **资源**：沿用现有 sponsor 服务。当前带宽模式为 `FREE_OR_STAKED`：A 的免费带宽足够时会使用 A 的免费带宽，不足时由 R 委托；能量不足部分由 R 委托。交易完成后回收委托；结算分列业务、固定费（本入口为 `WALLET_TRANSFER`，无权限更新费，单签无多签附加费）、资源用量与委托 / 回收。回收失败不改变已成功的转账，也不会重发转账。
  - **能量预算**：先按 `estimateenergy` 加余量得到本次调用总能量，再估算其中由 A 承担的份额，只为该份额检查 / 补委托。部署方（`getcontract` 的 `origin_address`）可承担的部分取三者最小值：总能量 ×（100 − `consume_user_resource_percent`）/ 100、`origin_energy_limit`、部署方当时实际可用能量（`getaccountresource` 的 `EnergyLimit − EnergyUsed`，再按 `originEnergyMarginBps` 留余量，默认 10000 即只计一半，因为这份能量由所有调用者共享）；其余由 A 承担。A 就是部署方时全部由 A 承担。只看分担比例不会跳过委托：部署方配置了分担，执行时未必还有足够能量。准备交易时估算一次，签名后、广播前按最新读数再复核，A 的份额变大就先补委托再广播；`getcontract` 或部署方资源读不到、或返回的不是该合约时，按保守预算处理（全部由 A 承担），并记录 `energy-budget-conservative`。估算结果记在操作的 `energySplit` 里，广播接口也会返回。
  - **实测记录（Nile，txID `319fe8c8…`）**：A 无 TRX 燃烧、使用免费带宽、能量全部由合约部署方承担；R 为未实际使用的能量委托支付了 0.281 TRX 回收成本。（当时尚无能量预算，按全部能量委托 359 TRX 份额。）
- **页面状态**：等待钱包签名 / 已提交，等待确认 / 转账成功 / 执行失败 / 结果待核对 / 已过期（另有已取消）。同一 A + B + 金额使用同一个 requestId（存于 sessionStorage），刷新页面后会按记录恢复并查询原任务；提交后按顺序轮询状态，离开页面即停止。
- **不产生第二笔转账**：由几条条件共同保证，requestId 只是其中之一。① 同一 requestId 只续原任务；② 已广播或结果不明的交易只按原 txID 查链（必要时重发同一份字节），不构建新交易；③ 已签名但未广播的副本在「过期 + 宽限」之前、链上仍可能出现时，不构建新交易（若链上已出现则直接采纳该 txID）；④ 只有原交易确认未上链且已过期后才重建，新交易须重新签名。钱包拒签时任务保留，可再次点击继续或取消。
- **恢复**：续原任务时可复用已有委托，但会重新读取 A 当前实际可用的能量 / 带宽（不足只补差额，R 份额不足则等待），并要求原交易剩余有效期 ≥ 30 秒，否则作废后重建；签名后、广播前还会按已签交易的实际体积再核对一次资源与有效期。
- **取消与回收**：取消只在没有可能上链的已签副本时进行；之后按任务实际委托的份额 undelegate。`reclaimStatus` 只有在回收交易已在链上确认（或链上已无该委托）时才是 `RECLAIMED`，否则为 `PENDING`，页面会继续按回收交易的 txID 查询，不会把「已取消」当作「已回收」。
- **路由**：`POST /wallet-transfer/status | prepare | broadcast | task-status | cancel`，`GET /wallet-transfer/config.json`；页面 `http://localhost:8792/native`（仅本页 CSP `connect-src *`，供 TronLink 注入的 tronWeb 访问其节点）。原 `business` 权限设置 / K 签名入口已从本服务移除。
- **限制**：Nile 真实一轮（回执 + Transfer 事件）需用户在页面上操作后记录。主网 **NOT APPROVED**。

### Nile：本机通行密钥 + 服务端签名（`/local-wallet`，同一 8792 服务）

第一版限定：Nile、一个本地管理用户、一个配置中的 A、配置中的 Nile USDT、`USDT.transfer`。日常不弹 TronLink，不需要 K、`business`、权限更新费、SyncAccount S 或 Permit2；`P256Native.sol` 不参与。

**passkey 登录，登录会话确认转账**：通行密钥只用于登录；登录后每次点击「确认转账」，即授权服务端用 A 的私钥完成**这一笔**（这个 B、这个金额）转账。每笔转账不再调用 WebAuthn，也不弹 TronLink。登录本身不等于批准：没有点击就没有计划，也没有签名。服务端已经掌握 A 的 K1 签名能力，所以每笔签名前仍完整复核授权、暂停、租约、配置版本与交易字节。

- **两阶段流程**（不需要 K、`business`、权限更新、S、Permit2 或 `P256Native.sol`）：
  1. **首次初始化**：`setup-web` 开启本机设置窗 → 网页导入 A → 确认地址 → 保存配置 → **重启 8792** → 用用户初始化凭证注册 passkey。
  2. **日常使用**：passkey 登录 → 填 B 与金额 → 点击「确认转账」（同一请求内原子写入计划与会话授权）→ 后台准备资源 → 服务端用 A 的私钥签名 → 广播 → 查链及回收；页面轮询进度。日常页面与业务接口**不接收私钥**。
- **本机网页设置（首选）**：本包不在根 workspace 内时，在 `packages/sync-node-tron` 运行 `node scripts/local-wallet-admin.mjs <命令>`：
  - `setup-web`：启动临时 HTTP，地址为 **`http://localhost:<随机空闲端口>`**（只监听本机回环 `127.0.0.1`，不对局域网开放；不依赖 8792 是否在跑）。Host 只接受 `localhost` / `127.0.0.1` 加本端口。localhost 上 Cookie 不按端口隔离、不同端口同属一个站点，所以取消／完成同样要求会话与 CSRF，结束时清除设置 Cookie。取得与业务服务共用的身份租约并续期；若服务或其他 setup 正持有租约则退出并提示先停止／暂停（**不自动终止未知进程**）。生成约 10 分钟有效的一次性设置凭证，打开 `http://localhost:<端口>/setup#token=…`；页面从 URL fragment 读取后立刻从地址栏移除，再经 POST 换取 HttpOnly、`SameSite=Strict` 设置会话；后续修改请求校验 Host、Origin、CSRF 与会话有效期。凭证只存摘要，不进查询参数、访问日志或进度记录。页面不加载第三方脚本／字体／统计。
  - 启动前拒绝：配置已完整、密钥来源已配仅缺 OWNER（走终端恢复）、有未决服务端签名交易、租约被占用。更换 A 不能通过此页绕过（须第二阶段迁移）。
  - 页面先说明「私钥将保存到本机服务使用的密钥文件…不会自动转账、激活或广播」，再提供两次密码式私钥输入 → `POST /setup/import/validate`（规范化、secp256k1、两次比较、推导 A、比对用户关联；**不查节点、不写正式密钥／.env**；私钥只暂存在设置进程内存并绑当前会话）→ 显示完整 A → 用户确认（请求只带导入标识）→ `POST /setup/import/confirm` 再查 Nile／Owner／租约／未决 → 写入密钥文件与最小 `.env`（`NILE_LOCAL_WALLET_OWNER`、`NILE_LOCAL_WALLET_OWNER_KEY_FILE`）。取消、超时或租约丢失作废导入状态。确认接口幂等；完成后消费设置会话、清空输入、关闭临时服务并释放租约。
  - 进度记录无秘密：`KEY_WRITING`／`KEY_WRITTEN`／`CONFIG_WRITTEN`／`DONE`（含地址、路径、阶段、时间）。密钥已保存而 `.env` 失败时提示「密钥已保存、配置未完成」；再次 `setup-web` 进入续跑：核对文件与 ACL、展示对应 A、确认后继续，不覆盖正式密钥。
  - 密钥文件默认 `%LOCALAPPDATA%\SyncNodeTron\local-wallet\local-wallet-owner.key`（受 ACL 保护的原始私钥文件，不是加密文件）。`.env` 写入前及每次替换重试前比对摘要；外部修改则 `ENV_CHANGED`，不覆盖。
  - **两种凭证**：设置凭证（仅首次导入 A）≠ 用户初始化凭证（为已配置的 A 注册首个管理用户，见 `cache/local-wallet-init-token.txt`）。
  - `setup`：终端备用／补 OWNER；首选仍是 `setup-web`。
  - `check`：只读（不创建数据库、不迁移、不写文件），输出网络、钱包（地址遮掩）、密钥来源、读取、文件权限、地址、Owner、用户初始化、账户关联、签名暂停、未决任务、初始化凭证文件、身份租约，「广播：未执行」。
  - `resume-signing` 先跑 check。更换资产账户（`change-owner`）与迁移密钥位置（`relocate-key`）属第二阶段。
- **加密金库来源（VAULT，接入中）**：`.env` 配 `NILE_LOCAL_WALLET_VAULT_FILE`（信封绝对路径）与 `NILE_LOCAL_WALLET_VAULT_ID`（可信金库标识，不从信封读取）。
  - 与 `NILE_LOCAL_WALLET_OWNER_KEY`／`NILE_LOCAL_WALLET_OWNER_KEY_FILE` **严格互斥**：任意两个同时定义（**包括值为空的定义**）或重复定义，都不选择任何来源、不回退，只停用 `/local-wallet` 并说明原因。已配置金库时 `setup`／`setup-web` 不再导入原始私钥。
  - 启动只读取并严格校验密文与可信配置（大小、格式、版本、vaultId、rpId、A、凭据归属），**不解密、不创建签名器、不取身份租约**；状态区分「信封可读取」「可信绑定」与「钱包已解锁」，启动时始终未解锁。信封缺失、畸形、版本不符或绑定不符时保持锁定，并给出明确原因。
  - 凭据归属以服务端账户记录（`lw_credentials` + `lw_users`）为准。信封里的 `allowedCredentialIds` 只是元数据，不是授权名单：每个可解锁的凭据都要有自己包装的 DEK，单纯增加 ID 不会获得解密能力。
  - 浏览器实现中，DEK 在生成、包装和解开时会短暂以原始字节存在，随后导入为不可导出的 CryptoKey，并清理可控的原始缓冲区（尽力而为；JavaScript 无法保证运行时内部副本被彻底擦除）。
  - 创建金库：`node scripts/local-wallet-admin.mjs setup-vault [--instance <名称>]`，打开一次性 `http://localhost:<端口>/setup#token=…`（主机名必须是 localhost，通行密钥绑定 rpId `localhost`）。需要支持 PRF 的通行密钥；不支持时直接停止，不改用其它数据代替。只用于首次设置：已配置原始私钥来源、已有管理用户、密钥目录有残留时都拒绝，不覆盖旧 A 的密钥、用户关联或数据库。
    - 顺序：取得设置租约 → 一次性会话 → 浏览器内输入私钥并显示推导地址、确认（服务端只收地址，做 Nile 只读检查）→ 注册通行密钥（服务端验证）→ PRF 断言（服务端验证）→ 浏览器建信封 → 用信封里保存的 prfInput 重新求 PRF 并解锁 → 显示恢复密钥、重新输入并解锁 → 确认离线备份 → 可恢复提交。
    - 设置服务只接收：A 的地址、去掉扩展结果的 WebAuthn 响应、信封（密文与公开元数据，必须是规范 v1 结构且绑定本次的 vaultId／rpId／凭据／A）、以及浏览器用解开的私钥对服务端一次性证明消息的签名（服务端恢复签名者并与 A 比对）。请求中带 PRF 结果或任何多余字段一律拒绝；不接收私钥、PRF、DEK、KEK 或恢复密钥。
    - 设置过程**无交易签名、无广播**，但会产生两类签名：WebAuthn 断言，以及证明 A 私钥归属的一次性消息签名。证明消息逐行固定格式，绑定设置会话标识、来源、A、vaultId、凭据、信封摘要、证明类型、随机 nonce 与过期时间（5 分钟），并写明「不是交易、不可用于任何转账」；使用 TRON 签名消息前缀，与交易签名做域分离（不宣称两类摘要在数学上不可能碰撞）。页面签名前先解析消息，格式、类型、来源、A（与解开的私钥推导地址比对）或有效期任一不符即拒绝签名——这只在页面代码可信时有效：页面脚本同样由设置服务提供，服务被攻破时可连同检查一起替换。服务端每条消息只接受一次，过期即作废。
    - 提交在全部验证和备份确认之后才开始，每步可重跑：暂存文件（仅密文与公开信息，位于私有密钥目录）→ 一次数据库事务写入管理用户、凭据与 A 绑定并关闭初始化 → 写入金库文件 → 最后原子写入 `.env`（OWNER + VAULT_FILE + VAULT_ID），再按启动检查复核后删除暂存文件。中途失败时 `.env` 不含金库来源（服务视为未配置），再次运行 `setup-vault` 会续跑保存，不需要再输入私钥或恢复密钥。保存前取消或失败：不启用 VAULT 配置（`.env` 不变）、不提交或暂存信封、不写入管理用户与凭据，也不留下含秘密的临时文件；可能留下的只有设置进度等非秘密记录。已在设备上创建的通行密钥需在系统设置中自行删除。
    - 完成后（以及服务重启后）`check` 应显示：金库信封可读取、可信绑定通过、钱包未解锁、签名器不可用、就绪：否。登录解锁入口接入前，`check --require-ready` 不会通过，这是预期状态。
    - 「再次解锁」分两种：设置阶段用信封保存的同一 `prfInput` 重新调用 `get()` 求 PRF 并成功解密，属于设置流程本身，现在即可验收；服务重启后的登录解锁依赖尚未接入的 `/unlock`，目前无法验收。
    - 真实认证器验收记录：2026-10-29 在测试实例 `vault-prf-test` 上，当前浏览器／凭据提供方组合在注册时明确返回 `prf.enabled: false`（`PRF_UNSUPPORTED`），流程停止；实例中无 `.env`、密钥目录为空、数据库无用户。不能据此认定整台电脑不支持 PRF；需换用其他凭据提供方或支持 PRF 的安全密钥再实际验证。**真实 PRF 仍待验收。** 不支持时继续停止，不改用 `userHandle` 等公开信息派生密钥。
  - 登录解锁入口（`POST /local-wallet/unlock`）尚未接入：目前 VAULT 配置下 `/local-wallet` 显示「已锁定」且整个入口停用（临时状态）。接入时锁定状态仍须允许登录和获取受保护的解锁挑战，只阻止签名与执行。
- **独立测试实例（`--instance <名称>`）**：用另一个 A 测试，不动正式环境的 A。管理命令与服务都接受 `--instance`，服务还必须另给端口（不能是 8792）：
  - `node scripts/local-wallet-admin.mjs setup-web --instance wallet5` → `check --instance wallet5` → `node scripts/nile-passkey-server.mjs --instance wallet5 --port 8793`，打开 `http://localhost:8793/local-wallet`。
  - 实例的 A 配置（`local-wallet.env`）、密钥目录（`keys/`）、数据库、passkey 状态、日志、用户初始化凭证与设置进度都在 `%LOCALAPPDATA%\SyncNodeTron\instances\<名称>\`（仓库外）；不读写正式环境的 A 配置、密钥目录或数据库。`../tron-policy/.env` 只读取共享的 Nile 节点与 R 设置。
  - 实例只接受位于自身 `keys/` 下的密钥文件或位于实例目录内的金库文件（不接受正式密钥目录或 `NILE_LOCAL_WALLET_OWNER_KEY`，空值定义也不接受），否则仅停用该实例的 `/local-wallet`；会话 Cookie 名按实例区分（localhost 的 Cookie 不按端口隔离）。
  - **同一 R 同一时间只允许一个广播进程**：带 `--enable-broadcast` 启动时（默认实例与测试实例都一样）在 `%LOCALAPPDATA%\SyncNodeTron\relayer-broadcast\<R>.lock` 取得独占锁，持有者每 10 秒刷新一次文件时间作为心跳。只有「PID 存活且心跳在 30 秒内」才算被占用、拒绝启动；进程已不存在或心跳超时的锁会被接管（Windows 会很快复用 PID，只看 PID 会把新进程误认成旧持有者）。持有中发现锁被删除或被接管，服务立即退出（R 的交易都先落库再广播，下次启动按 txID 恢复）。原因是各实例各有一份 R 的资源账本，同时广播可能重复委托同一份质押。
- **身份租约**：setup-web／setup 与 8792 共用数据库身份租约（服务 30 秒，每 10 秒续期；setup 15 分钟，每分钟续期）。是否允许写入／签名以租约为准。服务失去租约后立即停止本地签名，并不再重发已保存的服务端签名交易，直到重启。
- **启动检查**：服务启动时与 check 相同：配置损坏**只停用 `/local-wallet`**；网络暂不可用或 Owner 变更只令签名「未就绪」。密钥已加载但用户未初始化时不允许业务签名。
- **用户初始化凭证**：尚无用户时服务生成一次性凭证写入 `cache/local-wallet-init-token.txt`。打开 `http://localhost:8792/local-wallet` → 输入凭证与账户名 → 创建通行密钥 → 原子保存用户、A 关联及配置版本并消费凭证。
- **模块**：
  - WebAuthn（`local-wallet-auth.mjs`，`@simplewebauthn/server`）：只做注册 / 登录（及管理：添加 / 删除密钥、恢复）；challenge 单次使用且按用途绑定；会话 HttpOnly Cookie + `X-CSRF-Token`；origin `http://localhost:8792`，RP ID `localhost`。`signingBlockers(plan, {phase})` 汇总签名 / 首次广播的全部阻断条件。
  - 路由闸门（`local-wallet-routes.mjs`）：除登录（与无用户时的首次注册）外，所有 POST 都要有效会话 + 匹配的 CSRF；未列出的路由一律拒绝。
  - 计划与授权（`local-wallet-service.mjs` + store）：不可变字段（planId、requestId、userId、网络、A、USDT、B、最小单位金额、有效期、版本）；摘要按固定字段顺序 SHA-256，不依赖 JSON 键序。`createSessionAuthorizedPlan` 在一个事务里：查 requestId → 查 A 无未完成业务 → 创建计划（直接为 `APPROVED`）→ 写会话授权：`authorizationMethod=SESSION`、`authorizedUserId`、`authorizedSessionId`（内部会话 id，不是 Cookie 值）、`authorizedAt`、`authorizationExpiresAt`（点击后 10 分钟与会话到期取较早者）、`authorizedPlanHash`（= 计划摘要）。不伪造 WebAuthn 记录；日志写「用户通过已登录会话确认了本次转账」。
  - 签名（`local-wallet-signer.mjs` + `local-wallet-tx.mjs`）：只接受 planId（没有「签这笔交易」接口），也没有「跳过批准检查」的开关。签名前实时读 A 的 owner，再在一个数据库事务内重读计划、操作与任务并原子认领：授权方式为 SESSION、重算摘要 = 计划摘要 = 授权绑定摘要、授权用户即计划用户且关联 A、授权未过期未撤销、授权所在会话未退出未过期、未暂停、配置版本一致、持有身份租约、任务属于该计划、该操作尚无已签副本（签名后落库前崩溃可重新认领，确定性签名得到同一 txID）；待签字节经 protobuf 编解码核对：`raw_data` 与 `raw_data_hex` 是同一笔交易、txID = sha256、恰好一个 `TriggerSmartContract`、owner 权限（Permission_id 0）、owner = A、合约 = 配置的 USDT、调用数据 = `transfer(B, 计划金额)`、不附带 TRX / TRC-10、`fee_limit` 不超出服务预算、无备注 / auths / scripts / 未知字段、有效期在签名窗口内。
  - 执行：复用 sponsor 账本，业务类型 `SERVER_OWNER_USDT_TRANSFER` / 操作 `SERVER_TRANSFER`；资源、广播、查链、回收与钱包转账同一套规则（含能量预算）。
- **用户流程**：通行密钥登录 → 填收款人与金额（可先只读估算）→ 按钮旁显示完整的从 A / 到 B / 金额 / Nile → 点击「确认转账」（按钮立即禁用，显示「正在准备转账」）→ 接口返回 `{planId, requestId, status: "PREPARING"}`，后台继续 → 页面轮询：正在准备 / 等待服务方资源 / 正在签名 / 已提交，等待确认 / 转账成功 / 转账失败 / 结果待核对 / 资源回收中。刷新页面后按保存的 planId 恢复显示。
- **`POST /local-wallet/transfers`**：请求体只能是 `{requestId, recipient, amount}`（其他字段拒绝），并带 `X-CSRF-Token`。A、私钥、代币、Permission_id、calldata、授权方式、计划状态都由服务端决定。检查顺序：会话与 CSRF → 用户关联 A → 未暂停且持有租约 → 已启用广播 → 收款人与金额（精确最小单位，不用浮点）→ Nile → A 为普通单签 owner → 余额足够。未启用广播时在任何资源动作与签名之前明确报错；估算与登录不受影响。
- **幂等**：同 requestId 同参数 → 返回原计划（成功的返回原成功；已提交 / 结果不明的继续查原 txID；中断的继续同一笔）；同 requestId 不同参数 → 请求冲突，不执行。永不对同一笔签第二次；同一 A 串行，已有未完成转账时如实返回冲突，不悄悄排队。页面重试（含网络失败后重点）复用 requestId；只有改了 B / 金额、点「开始下一笔」、或原计划以 FAILED / CANCELLED 结束**之后用户再次点击**时才生成新的。一次点击只发一次请求：点击若只碰到已结束的原计划，页面显示原因并解锁按钮，不在同一次点击里换 requestId 重发。
- **退出、过期与取消**：
  - 未签名时退出登录、取消（即撤销本次授权）或授权过期 → 不签名，计划取消并回收资源。
  - 等资源超时、授权已过期 → 用原 requestId 点击时，服务端取消未签名的原计划并返回 `reconfirm: "AUTHORIZATION_EXPIRED"`（不建新计划）；页面显示「本次授权已过期，请重新确认」，原 requestId 作废。用户**再点一次**「确认转账」才生成新 requestId，作为新的一笔授权，不需要 passkey。其他原因结束的（`AUTHORIZATION_ENDED` / 页面判定 `PLAN_ENDED`）同样先提示、等下一次点击。
  - 已签名未广播时授权被撤销 / 退出 → 不首次广播，保留签名记录（可取消，取消后该副本永不发送）；单纯过期不影响已签副本的提交。
  - 已提交 / 结果不明 → 继续按原 txID 查询，取消不会显示成「已撤销」。
  - 已成功 → 始终 SUCCESS；之后回收失败只影响资源状态。
  - 计划 ← 资源任务同步沿用 `nextPlanStateFromTask`。
- **资源**：点击前可只读估算；真实委托在点击之后。A = R 时只检查自身资源，不向自己委托。带宽说明：当前模式可能使用 A 的免费带宽。转账的带宽需求 = 节点构建的待签交易精确体积（protobuf + 1 个签名 + 64）+ 3 点（`NILE_RESOURCE_TRANSFER_BANDWIDTH_MARGIN_POINTS`）。不再加 10%：同一笔转账两次构建只差引用块与时间戳，编码宽度固定。签名后仍按已签交易的实际体积复核，不够就不广播。Nile 实测 1 USDT 转账估算 345 点 = 链上实扣 345 点，签名前需求由 380 降为 348。权限更新等其他路径仍用 `NILE_RESOURCE_BANDWIDTH_MARGIN_BPS`。
- **签名与广播**：锁定计划 → 私钥本地签名 → 重算 / 核对 txID → 恢复签名地址 → `getsignweight`（沿用 Nile `result: {}` 兼容）→ **先原子保存已签交易** → 再广播。保存失败不广播。只生成 A 的一份签名，R 不附加。同一 A 串行。
- **两组状态**：业务（PREPARED / WAITING_APPROVAL / APPROVED / WAITING_CAPACITY / SIGNED / SUBMITTED / UNKNOWN / SUCCESS / FAILED / CANCELLED / EXPIRED）与资源账本分开。例如业务 SUCCESS + 资源 RECLAIMING → 页面「转账成功，资源回收中」。回收失败不改已成功转账，也不重做业务。
- **恢复**：已保存签名优先处理原交易。广播超时 → UNKNOWN，按原 txID 查（状态查询会原样重发同一份已签字节，不重签）。未解决前禁止替代转账。已签副本被证明过期后若需重建，须有仍有效的会话授权，否则重新确认转账。
- **计划 ← 资源任务同步**（`nextPlanStateFromTask` / `syncOpenPlans`）：幂等，复用于状态查询、取消、生成计划前闸门、启动与 recovery `afterRun`。未签名／未提交时资源任务取消 → 计划 `CANCELLED`、释放活动占位；已提交／结果未知 → 保持 `SUBMITTED`／`UNKNOWN`，继续查原 txID，不放行替代转账；业务已 `SUCCESS` → 保持成功，只更新回收与结算展示。
- **管理**：登录后可添加第二把通行密钥；`yarn tron:local-wallet-admin status|pause-signing|resume-signing` 做本机暂停 / 恢复。恢复流程：暂停签名 → 注册新密钥 → 撤销旧凭证与会话 → 恢复签名。密钥来源审计：`provenance --instance <名称> --txid <交易 ID>` 只读查询某笔交易的本机签名记录（服务进程、解锁、密文与配置版本；本机审计，不是链上证明）；审计功能加入前创建的测试实例数据库，可在服务停止并备份后用 `migrate --instance <名称>` 补建审计表（只补表和列，不写记录；默认实例拒绝），详见 `TronLink-解锁实现流程与验证.zh-CN.md` §8.9。
- **路由**：`POST /auth/register|login/...`、`GET /auth/session`、`POST /auth/logout`；`POST /local-wallet/estimate|transfers|status|cancel|new-request-id`。旧的 `/local-wallet/plan`、`/local-wallet/approve/*`、`/local-wallet/execute` 已删除。页面 `http://localhost:8792/local-wallet`。
- **测试**：`local-wallet-core|auth|service|routes|config|keyfile|setup|setup-web|signing|instance|page-core`、`relayer-broadcast-lock` 与既有 native / sponsor 套件（`instance` 含子进程运行 `status --instance`，确认只读实例数据库、不创建文件）；全量 `node --test "test-node/*.test.mjs"`。只用专门的测试密钥和临时目录；泄露检查分开：日志、错误、进度记录、`.env`、设置页响应不得含密钥；设置入口只绑定本机、无凭证／错误 Origin／CSRF 拒绝；未确认不查节点、不写正式密钥／.env；导入标识不可跨会话／复用／过期；完成后临时入口关闭。主网 **NOT APPROVED**；未获你明确授权前不在此入口广播。

**Nile 链上验收（2026-10-29，「passkey 登录，登录会话确认转账」，与上面的测试记录分开）**：结论：**达到目标**。passkey 只在登录时用一次；之后点击「确认转账」，由服务端用 A′ 的私钥签名并广播，转账过程中没有 WebAuthn 调用（无新 challenge、无 `/auth/*` 请求），也没有弹 TronLink。测试实例 `wallet5`，8793 端口，验收时带 `--enable-broadcast`（经你明确授权，仅限这一笔）。A′ = `TXV32sBLxTsVAyAcsJrpdFdrFxGvonZiW9` → B = `TSkZdkY7VSkMGto9gisVnxhKFgiGcJzbF7`，金额 1 USDT。

| 项目 | 结果 |
| --- | --- |
| 授权方式 | `SESSION`：登录会话批准本次转账。计划 `8ba19bdc…c54c` 的 `authorizationMethod=SESSION`，没有 passkey 批准记录 |
| 链上签名 | A′ 的 K1 签名（服务端本地签名），Owner 权限（Permission_id 0）；1 个签名，恢复地址 = A′，R 未附加签名；只有 1 条签名认领 |
| 交易 | `2ae7fddc5cda022b404a54780641dd35281165afb856bd600a91054ee8645715`，区块 72223658，`contractRet` = SUCCESS；公共节点独立核对：txID = sha256(raw_data_hex)，1 个 `TriggerSmartContract`，owner = A′，合约 = Nile USDT，`transfer(B, 1000000)`，`call_value` 0，无备注，`fee_limit` 100 TRX |
| 业务结果 | 1 USDT 转账成功：唯一一条日志 `Transfer(A′ → B, 1000000)`；之后 A′ 198 USDT、B 1002 USDT |
| 费用来源 | 带宽：A′ 的免费带宽（签名前需求 348 = 精确 345 + 3，A′ 免费带宽 376；链上实扣 `net_usage` 345，`net_fee` 0）。能量：合计 14,650 点，全部由 USDT 合约创建者承担（`origin_energy_usage`），A′ 能量 0。手续费：`energy_fee` 0、`fee` 0 |
| 资源委托 | 本笔没有委托，R 的委托费与回收费都是 0，无需回收 |
| 当前服务 | 验收后 8793 已恢复禁广播（启动日志 `broadcast disabled`）。页面与状态查询仍可展示上面这笔历史成功结果，与禁广播不矛盾：禁广播只拒绝 `POST /local-wallet/transfers`，不影响登录、估算和状态查询 |
| 授权过期路径（验收时的旧页面行为） | 00:42 的一笔因带宽不足（旧估算要 380 点）停在等待服务方资源，授权过期后：未签名，计划取消（「本次转账的授权已过期，请重新确认转账」），无委托所以无需回收。00:55 用户点击时，当时的页面在同一次点击里自动换了新 requestId 并重新提交——没有 passkey，也没有重复转账，但这是隐式产生新授权。**此后已收紧**：同一次点击只显示「本次授权已过期，请重新确认」，用户再点一次才创建新请求；网络重试沿用原 requestId（见上「退出、过期与取消」，由 `local-wallet-page-core` / `service` 测试锁定）。收紧后的行为尚未在 Nile 上重做 |

**待排查**：全量测试中 `local-wallet-setup` 的「should refuse owner repair and resume while a transfer is unsettled…」曾偶发失败一次；之后单文件 3 次、全量 3 次均未复现，相关代码本轮未改动。**未找到原因，不视为已修复**。

### 钱包签名人执行（TIP-712 → `executeWithSignatures`）

账户的 K1 签名人在 TronLink / imToken 里签一份 TIP-712 Execute，中继账户提交 `executeWithSignatures` 并支付能量。
做法沿用 SyncNode R2 Level 2 `ACCOUNT_BATCH`（`src/sponsored/plan.ts`、`callsEquality.ts`、`executionEvidence.ts`）：
控制人只签名、账户执行；计划由服务端按链上状态生成，所有条款固定在 `planHash` 下；每份计划最多中继一次；
上链后从交易本身核对执行的就是计划里的调用。

```powershell
npm run nile:wallet-execute                              # 只模拟；默认 127.0.0.1:8794
npm run nile:wallet-execute -- --enable-broadcast        # 允许中继真实发送（Nile 部署者私钥，仅 Nile）
npm run nile:wallet-execute -- --host 192.168.x.x        # 手机 imToken 同一 Wi-Fi 访问；拒绝 0.0.0.0
npm run nile:wallet-execute -- --new-account-for T…      # 全新账户：唯一签名人为该 K1 地址（权重 1，门槛 1）
```

账户默认读 `cache/nile-passkey-state.json`（`--account T…` 可指定），启动时确认是工厂部署的 SyncAccount。
`--new-account-for T…` 改用全新账户：首次启动生成随机 salt，签名人配置与预测地址存入 `cache/nile-wallet-account.<签名人>.json`
（之后重启沿用），启动时要求本地预测与链上 `factory.predictAccount` 一致；执行记录存入 `cache/nile-wallet-execute-state.<账户>.json`。
账户未部署时，计划带部署配置（工厂、签名人、门槛、salt，一并计入 `planHash`），签名针对预测地址的 TIP-712 域、nonce 0；
签名后服务端按配置核对签名人权重，并模拟工厂 `createAndExecuteWithSignatures`（由新部署的账户按自身摘要验签）；
中继发往工厂，一笔交易里部署账户并执行。账户部署后，后续计划与普通账户相同。
一份计划是账户对 USDT 的精确额度批量调用（与 R2 `buildSponsoredCalls` 相同的规则）：

1. 账户给 Permit2 的现有额度既不是 0 也不是目标值时，先 `USDT.approve(Permit2, 0)`；
2. 不等于目标值时 `USDT.approve(Permit2, 1 USDT)`；
3. `Permit2.approve(USDT, 节点, 1 USDT, 24 小时后到期)`。

后置校验：`allowance(账户, Permit2)` = 1 USDT，`Permit2.allowance(账户, USDT, 节点)` = (1 USDT, 到期, nonce 不变)，任一项不符整笔回滚。
不含 `transfer`、不带 TRX；Nile 节点 1 是 SyncEngine v2.4，没有按 Permit2 额度拉取的函数，这份额度不会被使用。
无限额度（uint160 最大值）、0 和越界到期时间一律拒绝。

流程与拒绝条件：

- 申请计划：钱包地址必须是账户签名人且权重达到门槛；本地 TIP-712 摘要必须等于链上 `hashExecute`；
  有未确定结果（BROADCASTING / UNKNOWN / PENDING）的执行时拒绝新计划。计划 15 分钟有效。
- 钱包签名：页面确认钱包在 Nile、当前地址就是计划签名人，再调用 `trx.signTypedData`（或 `_signTypedData`），数据用 Base58 地址；
  服务端要求签名恢复出计划签名人、链上 `signatureWeight` 达到门槛，再用中继地址在 Nile 模拟 `executeWithSignatures`。
- 中继广播：要求服务带 `--enable-broadcast` 启动；重新核对 `planHash`、截止时间、账户 nonce 未变，再模拟一次；
  交易按 `checkUserCallTx` 逐项核对后先写入 `cache/nile-wallet-execute-state.json`，再发送一次；
  结果不明记为 UNKNOWN，只能“查链”，不重发。
- 成功后核对：交易由中继发往账户，调用 `executeWithSignatures`，调用 / 校验 / nonce / 截止 / 签名人与计划逐字节一致
  （`compareExecutedTransaction`）；`planHash` 由存储的条款重算一致；账户 nonce + 1；两项额度等于计划值。

本地服务只接受 Host 与 Origin 都等于启动地址的请求（错误 Host 返回 421，错误 Origin 返回 403）。
Nile 冒烟（未开广播，2026-10-25）：`TC9FRA…` 生成三调用计划，链上 `hashExecute` 与本地一致；
非签名人地址、伪造签名、未开广播时中继均被拒。TronLink 实签（Chrome 扩展，`TC9FRA…`，同日）：钱包逐字段显示
`Execute` / `Call[]` / `Check[]`，签名恢复为 `TC9FRA…`，链上 `signatureWeight` = 1 ≥ 门槛 1，Nile 模拟
`executeWithSignatures` 成功（Energy 81,933）。

| Nile 钱包签名人执行（2026-10-25） | 结果 |
| --- | --- |
| 签名人 | TronLink（Chrome 扩展）`TC9FRAgg9Mwq48pxFfZ5d3bsEfi1vH1Cc4`，K1 权重 1，门槛 1；`K1_TYPED`（TIP-712，Base58 地址） |
| 计划 | `planHash` `0x61ceebaded9361ebd2e1e08eb4c9e4a6994ef0ce1afc334978b49e6c4c77cc8a`；nonce 1；三个调用：`approve(Permit2, 0)` → `approve(Permit2, 1 USDT)` → `Permit2.approve(USDT, 节点, 1 USDT, 到期 1793017983)` |
| `executeWithSignatures`（中继 `TKvQtJ…` 提交） | `7499a1a95c1c00163fe6a5bd5414ae9d92d598fd52c6f8a21693c16d47e292ef`，区块 72132326，SUCCESS；Energy 81,933（与模拟相同），费用 10.3643 TRX（中继支付）；账户发出 `Executed`（nonce 1，权重 1） |
| 上链后核对（全部通过） | 交易由中继发往账户，调用 / 校验 / nonce / 截止 / 签名人与计划逐字节一致；`planHash` 重算一致；账户 nonce = 2；`allowance(账户, Permit2)` 由无限变为 1 USDT；`Permit2.allowance(账户, USDT, 节点)` = (1 USDT, 1793017983) |

过程中修正的两处页面问题：广播模式重启服务后，已打开的页面仍按旧配置把“中继广播”置灰（现在连接钱包和签名成功后重新读取配置）；
启动检查读取 `isAccount` 遇到 TLS 重置会直接退出（现在与链 ID 确认同在重试循环内，最多 5 次，只限启动时的只读检查）。

| Nile 钱包签名人创建新账户（2026-10-25） | 结果 |
| --- | --- |
| 签名人 | TronLink（Chrome 扩展）Wallet #2 `TNdmpxGmgtJbGMkoc8Ssb3J3LK3cV6cLFX`，新账户唯一签名人，K1 权重 1，门槛 1 |
| 新账户 | `TXqAhH9fM12KtkCeoMm5pninMmfEF8E8eG`（salt `0xac58a8fd…77aa1b`），本地预测、`factory.predictAccount` 与实际部署地址三者一致 |
| 签名前演练 | 只读模拟：一次性随机 K1 密钥对反事实地址签名，`createAndExecuteWithSignatures` 成功（Energy 420,627）；同一签名改截止时间被拒 |
| 计划 | `planHash` `0x45dac3f1852613994becfd0aa5ccaa414d950f41f9715a7adce4b2a3909387c6`；nonce 0；两个调用：`approve(Permit2, 1 USDT)` → `Permit2.approve(USDT, 节点, 1 USDT, 到期 1793022393)` |
| `createAndExecuteWithSignatures`（中继 `TKvQtJ…` 发往工厂） | `8505fa4c40d6a704a8eeb90ce569b4cf97473ecfe318c6dc383980215e5958d6`，区块 72133789，SUCCESS；Energy 420,627（与模拟相同），费用 44.2657 TRX（中继支付）；回执事件：账户 `Upgraded`（实现 = 清单里的 SyncAccount 实现）/ `SignerAdded`（`TNdmpx…`，K1，权重 1）/ `ThresholdChanged`（0 → 1）/ `Initialized`，工厂 `AccountCreated`（salt 同上），USDT 与 Permit2 的 `Approval`，账户 `Executed`（nonce 0，权重 1，提交者为工厂） |
| 上链后核对（7 项全部通过） | 交易由中继发往工厂，签名人 / 门槛 / salt 与调用 / 校验 / nonce / 截止 / 签名人与计划逐字节一致；`planHash` 重算一致；账户部署在预测地址且 `factory.isAccount`；`signerWeight(TNdmpx…)` = 1、门槛 = 1；账户 nonce = 1；`allowance(账户, Permit2)` = 1 USDT；`Permit2.allowance(账户, USDT, 节点)` = (1 USDT, 1793022393) |

### MetaMask（Tron Snap）EOA 直接执行（只用 TRON 原生能力，无 7702 / 4337）

TRON 没有 EIP-7702（SetCode）和 ERC-4337，也没有对应的链参数，EOA 不能在自己的地址上运行代码。
TRON 上可用的是：TIP-26 CREATE2（0x41 前缀）、TIP-7951 `P256VERIFY`（Nile 与主网 `getAllowTvmOsaka` = 1，2026-10-26 只读确认）、
SyncAccount 的加权多签（K1 / P-256 签名人 + 门槛）和按操作授权（`calls` + 后置 `checks`，任一项不符整笔回滚）。
MetaMask 的 Tron Snap 不能签 TIP-712，只能签普通交易，所以这条路径由 EOA 自己发送交易：

- EOA 是自己那个 SyncAccount 的唯一 K1 签名人（权重 1，门槛 1）；**执行地址是 SyncAccount，不是 MetaMask 地址**，额度记在 SyncAccount 上。
- 账户未部署：EOA 调用工厂 `createAndExecute(signers, threshold, salt, calls, checks)`，一笔交易部署账户并执行
  （工厂把 `msg.sender` 作为授权人，`AccountCreated` 的 creator = EOA）；账户已部署：EOA 直接调用账户 `execute(calls, checks)`。
- 调用（max 策略）：现有额度既不是 0 也不是无限时先 `USDT.approve(Permit2, 0)`；不是无限时 `USDT.approve(Permit2, uint256 max)`；
  再 `Permit2.approve(USDT, 节点, 1 USDT, 24 小时后到期)`。TRC-20 层对 Permit2 无限，节点能用的只是 Permit2 里的有限额度和到期时间。
- 后置校验：`allowance(账户, Permit2)` = uint256 max，`Permit2.allowance(账户, USDT, 节点)` = (1 USDT, 到期, nonce 不变)。
  不含 `transfer`、不带 TRX。
- 费用：EOA 自付 Energy / 带宽，服务端不持有任何私钥，也不代付。

```powershell
npm run build:metamask-adapter                                   # 一次：把 tronwallet-adapter-metamask-tron 打包到 cache/vendor
npm run nile:metamask-account                                    # 只模拟；默认 127.0.0.1:8795
node scripts/nile-metamask-account-server.mjs --enable-broadcast # 允许发送钱包签好的交易（PowerShell 下带参数直接用 node）
```

流程（沿用 SyncNode R2 的计划 / 证据做法）：

1. 申请计划：页面经 MetaMask 适配器连接并切到 Nile（`0xcd8690dc`），把地址交给服务端。首次为该地址生成随机 salt，
   签名人配置与预测地址存入 `cache/nile-metamask-account.<EOA>.json`（之后沿用），要求链上 `factory.predictAccount` 与之相同；
   地址有代码时必须 `factory.isAccount`。服务端按链上状态生成调用与校验，所有条款（路线、EOA、账户、代币、Permit2、节点、金额、
   到期、工厂 / salt / 门槛 / 签名人、调用、校验）固定在 `planHash` 下；从 EOA 在 Nile 模拟，EOA 余额须覆盖
   Energy × `getEnergyFee` + 2 TRX 带宽预留，`fee_limit` 150 TRX；构建的 TriggerSmartContract 交易签名窗口 5 分钟。
2. 钱包签名：页面让 MetaMask `signTransaction` 签这笔构建好的交易；服务端要求返回的 txID / `raw_data` / `raw_data_hex` 与构建的逐字节一致、
   txID = sha256(`raw_data_hex`)、只有一个签名且恢复为该 EOA。
3. 发送：需 `--enable-broadcast`；重新核对 `planHash` 与账户部署状态、再模拟一次，先把 txID 写入 `cache/nile-metamask-account-state.json`
   再发送一次；结果不明记为 UNKNOWN，只能“查链”，不重发；每份计划最多发送一次。
4. 上链后核对：交易就是计划（EOA → 工厂 `createAndExecute` 且签名人 / 门槛 / salt 一致，或 EOA → 账户 `execute`；调用 / 校验一致；不带 TRX）；
   唯一签名恢复为 EOA；`planHash` 重算一致；账户 `Executed` 一次（create 路线提交者为工厂，execute 路线为 EOA）；
   create 路线工厂 `AccountCreated` 的 creator = EOA、账户部署在预测地址且 `factory.isAccount`；`signerWeight(EOA)` / 门槛与配置一致；
   两项额度等于计划值。

本地服务只接受 Host 与 Origin 都等于启动地址的请求（错误 Host 返回 421，错误 Origin 返回 403）。
Nile 冒烟（未开广播，2026-10-26，以 `TNdmpx…` 作为 EOA 地址只读演练，配置文件演练后已删除）：生成 create 路线两调用计划
（`approve(Permit2, max)` → `Permit2.approve(USDT, 节点, 1 USDT, 24h)`），从 EOA 模拟成功，Energy 384,677，预计约 40.47 TRX；
伪造签名、未开广播时发送、非法地址、错误 Origin / Host 均被拒。真实 MetaMask 签名与发送待做。

主网：SUN.io 官方 Permit2 `TTJxU3P8rHycAyFY4kVtGNfmnMH4ezcuM9`（运行时代码哈希与签名域核对见 `packages/tron-policy/README.zh-CN.md`），
主网 USDT `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t`；SyncAccountFactory 未在主网部署，本页只连 Nile，主网保持 NOT APPROVED。

### 原地址：TRON 原生权限多签 + Permit2 链上授权（地址不变，不部署合约）

已有地址要保留原地址时，TRON 上可用的只有两样：原生账户权限（AccountPermissionUpdate，只支持 K1 地址，按操作类型粗粒度授权）
和 Permit2 的有限额度授权（AllowanceTransfer）。这条路径把两者组合起来：

- 权限布局：owner（id 0）与 active（id 2）都是同一组 N 选 K（2–5 个不同地址，任一单签权重低于门槛，门槛不超过总权重）；
  active 只开 TriggerSmartContract（`operations` = `0000008000…`）。转换后原地址的私钥单独不能再发任何交易，原地址可以是签名人之一。
- 授权只用链上 `Permit2.approve`，由多签共同签名。**不用 Permit2 签名（`permit` / PermitSingle）**：Permit2 用 `ecrecover` 对地址验签，
  原地址私钥单独签的 permit 不受原生多签约束，会绕过门槛。上游 Uniswap `usePermitAllowance`（TRC-20 无限 + PermitSingle）因此不用。
- TRC-20 层用精确额度（沿用 R2 `buildExactAllowanceCalls`）：授权 = [现有额度既不是 0 也不是目标值时 `USDT.approve(Permit2, 0)`] →
  `USDT.approve(Permit2, 1 USDT)` → `Permit2.approve(USDT, 节点, 1 USDT, 24 小时后到期)`；
  撤销 = [额度不为 0 时 `USDT.approve(Permit2, 0)`] → [Permit2 额度不为 0 时 `Permit2.lockdown([(USDT, 节点)])`]。
- TRON 一笔交易只能有一个合约调用，所以每步是一笔独立交易，**不是原子的**：中途停下时链上停在某一步之后的状态，
  下一步构建前要求链上状态等于计划在该步之前的预期状态，否则拒绝（需要放弃计划重新生成）。
- 费用（Nile 2026-10-26 读取）：权限更新 `getUpdateAccountPermissionFee` = 100 TRX（原地址付），每步多签交易另加 `getMultiSignFee` = 1 TRX，
  Energy 按 `getEnergyFee`（100 sun）由原地址付。

```powershell
Copy-Item nile-native-account.example.json nile-native-account.local.json   # 只写 network / account / keys（地址 + 权重）/ threshold
npm run nile:native-account                                                  # 只模拟；127.0.0.1:8796
node scripts/nile-native-account-server.mjs --enable-broadcast               # 允许发送已签齐的交易
```

模块：`scripts/native-account-core.mjs`（纯逻辑，浏览器与服务端共用：布局、权限更新 / 步骤交易核对、步骤序列与逐步预期状态、`planHash`、签名计数），
`scripts/nile-native-account-server.mjs`（本地服务，不持有任何私钥），`scripts/nile-native-account.html` / `.mjs`（TronLink 页面）。

流程：

1. 权限更新：原地址在 TronLink 连接 Nile，页面构建 AccountPermissionUpdate（要求链上仍是默认权限、余额覆盖 100 TRX + 2 TRX 带宽预留）；
   页面本地再核对一次交易内容等于布局后，由原地址 `trx.sign`（Permission_id 0）签名；服务端用 `getsignweight` 确认只有原地址签名且权重足够。
   发送后核对：同一 `raw_data_hex`、唯一签名恢复为原地址、`getaccount` 的 owner / active 等于布局。
2. 计划：选择授权或撤销；服务端读链上 TRC-20 / Permit2 额度生成步骤，所有条款（动作、账户、代币、Permit2、节点、金额、到期、
   权限 id、门槛、签名人、初始状态、步骤）固定在 `planHash` 下（`SyncNode.TronNativeAccountPlan` v1）。同一时间只允许一份未完成计划。
3. 每步：构建前核对链上状态等于预期并从原地址模拟（Permission_id 2，`fee_limit` 100 TRX，签名窗口 30 分钟）；
   签名人在各自的 TronLink 里 `trx.multiSign(tx, undefined, 2)` 依次签名。页面在签名前本地重算 `planHash`、核对布局 / 地址与配置一致、
   交易正是计划中的下一步；服务端每收一个签名都要求只追加一个签名，并用 `getsignweight` 与本地计数对照（局外人签名链上返回 `PERMISSION_ERROR`，直接拒绝）。
4. 发送：需 `--enable-broadcast`；再核对一次链上状态并重新模拟，先把 txID 写入 `cache/nile-native-account-state.<地址>.json` 再发送一次；
   结果不明只“查链”，不重发；节点拒绝时计划记为 STOPPED。
5. 每步上链后核对：同一 `raw_data_hex`、`checkStepTx` 通过、签名计数达到门槛且**仅第一个签名时链上为 `NOT_ENOUGH_PERMISSION`**、
   `planHash` 重算一致、链上额度等于该步之后的预期状态、权限仍是布局。全部步骤完成计划记为 DONE。

本地服务只接受 Host 与 Origin 都等于启动地址的请求（错误 Host 421，错误 Origin 403），同一时间只处理一个请求（409）。

Nile 冒烟（未开广播，2026-10-26，配置文件演练后已删除）：

| 账户 | 结果 |
| --- | --- |
| 已转换的治理账户 G `TAWYo3…`（A/B/C 2/3，Trigger-only） | 权限显示已转换，再次构建权限更新被拒；无额度时撤销被拒（无可撤销）；授权计划 2 步（`approve(Permit2, 1 USDT)` → `Permit2.approve(…, 24h)`），第二份计划被拒；第 1 步 Permission_id 2、模拟 Energy 22,688、预计约 5.27 TRX；换交易的签名、畸形签名（链上 `COMPUTE_ADDRESS_ERROR`）、局外人有效签名（链上 `PERMISSION_ERROR`）、待签时再构建、未开广播时发送均被拒；放弃计划为 ABANDONED；Permit2 `lockdown` 从 G 模拟成功（Energy 7,884） |
| 默认权限地址 `TNdmpx…` | 未转换时生成计划被拒；权限更新构建成功：费用 100 TRX、Permission_id 0、owner 与 active 门槛 2 / 3 个签名人、active 只开 TriggerSmartContract；畸形签名被拒，未开广播不发送 |

真实 TronLink 多签发送待做。主网：权限更新与 Permit2（SUN.io `TTJxU3P8rHycAyFY4kVtGNfmnMH4ezcuM9`）路径相同，但本页只连 Nile，主网保持 NOT APPROVED。

### TRONScan 源码验证

```powershell
npm run tronscan:bundle     # 只读；写 cache/tronscan/nile/SyncAccountFactory.flat.sol 与 verification.json
```

TRONScan 只收单个扁平化 `.sol`（不支持子目录），表单字段为编译器版本、优化、runs、VM 版本，**没有 viaIR**，提交需要浏览器里的 reCAPTCHA。
脚本把 `build-tvm/standard-input.json` 中 SyncAccountFactory 依赖的 31 个源文件按依赖顺序合并，用固定的 tron-solc 0.8.26 本地重编并与 Nile 链上代码比较：

| 合约 | build-tvm 产物 | 扁平文件 + viaIR | 扁平文件，不开 viaIR |
| --- | --- | --- | --- |
| SyncAccountFactory `TDQDJc…` | 完全一致 | 代码一致，末尾元数据与嵌入的 TRC1967Proxy 创建码元数据不同 | 代码不同 |
| SyncAccount `TVhRXu…` | 完全一致 | 代码一致，末尾元数据不同 | 代码不同 |

元数据哈希包含源文件路径，扁平化必然改变它；工厂的 `type(TRC1967Proxy).creationCode` 自带一份元数据，所以工厂多一处差异。
表单填写（Nile，`https://nile.tronscan.org/#/contracts/verify`）：Main Contract `SyncAccountFactory`（实现地址填 `SyncAccount`），
Compiler `0.8.26`，License MIT，Optimization Yes，Runs 200，VM version `cancun`，文件 `SyncAccountFactory.flat.sol`。
能否通过取决于 TRONScan 后台是否以 viaIR 编译、是否容忍元数据差异，需提交后确认；若不通过，可选方案是用扁平文件重新编译部署一套工厂（新地址），
使链上代码与 TRONScan 的编译输入完全一致。

## imToken 兼容性对照（SyncAccount / 合约多签）

依据：imToken 官方帮助中心与 tronwallet-adapter 的 imToken 适配说明（2026-10 查阅），本地 TronWeb 6.5.1 实测，
以及同一探测页在 Chrome TronLink 扩展（Nile）上的对照实测（2026-10-25）：非签名人 `TNdmpx…` 与账户恢复签名人 `TC9FRA…`
（权重 1）各跑一轮。`TC9FRA…` 的 TIP-712 签名再交给 Nile 上的账户只读核对：`isValidSignature` 返回 `0x1626ba7e`，
`signatureWeight(executeDigest, …)` 返回 1；`TNdmpx…` 的签名、以及把 Execute 签名当消息签名用，都返回 `0xffffffff`。
“待真机”的项只有在 imToken 里运行探测页后才能下结论。

| 项目 | 结论 | 依据 |
| --- | --- | --- |
| 账户本身在 imToken 中显示 / 管理 | 不支持 | SyncAccount 是合约地址，没有私钥可导入；imToken 只支持 ETH 系观察钱包，不支持 TRON 观察钱包。余额请看 TRONScan 或本地页面 |
| imToken 自带 AA 钱包（imToken Web） | 不可复用 | 只支持 Arbitrum；其 passkey 绑定 `web.token.im` 域名，不能给 SyncAccount 签名 |
| 用 imToken 向账户转 TRX / USDT | 支持（普通转账） | 合约有 `receive() payable`；TRC-20 转账对收款地址类型无要求。imToken 2.21 的转账地址检查可能提示收款方是合约 |
| TRON 原生多签（`multiSign`、AccountPermissionUpdate 多签名） | 不支持 | 适配说明：imToken 不支持 `multiSign()`。因此 Nile “2/3 原生权限”治理路线不能用 imToken 共同签名；合约多签（`SyncNodeMultisig`）只需普通合约调用，不受影响 |
| 签名人直接调用 `execute` / 工厂 `createAndExecute` | 预期支持，待真机 | 普通 TriggerSmartContract，签名人自付 Energy；imToken 对嵌套结构体参数的展示待确认 |
| `K1_TYPED`：TIP-712 `Execute`（`Call[]` / `Check[]` 嵌套数组） | 本地 PASS，TronLink PASS（合约核对），待真机 | imToken 2.20.0 起支持 TRON TIP-712；TronWeb `signTypedData` 用 Base58 或 0x 地址签出的结果都等于合约摘要。TronLink 两种地址格式签出的签名逐字节相同，恢复出签名地址 |
| `K1_TYPED`：TIP-712 `SyncAccountMessage`（TRC-1271） | 本地 PASS，TronLink PASS（合约核对），待真机 | 链上 `hashMessage` 与本地摘要一致（Nile 只读调用核对）；TronLink “交易元数据”页显示的十六进制即该摘要 |
| `K1_TRON_MESSAGE`：`signMessageV2` | TronLink 拦截，待真机 | TronWeb 本地：必须传 32 字节字节数组，传十六进制字符串会被当作 66 个字符的文本。TronLink 对 32 字节数组弹出“已阻止本次签名”（`Transaction integrity check failed`），不允许无法显示为文字的原始字节签名 |
| 旧版 `signMessage`（十六进制） | TronLink 不可用，待真机 | TronLink 注入的 `signMessage` 不接受十六进制字符串（`t.replace is not a function`）；适配说明：imToken Android 2.16 不支持 |

| imToken 连 Nile | 待真机 | 适配器能识别 Nile 网络类型；节点设置在「我 → 设置 → Ethereum & TRON 节点」，能否选 Nile 待确认。签名测试不依赖网络，链上核对需要 Nile |

钱包端结论：签名人在钱包里签名一律用 TIP-712（`K1_TYPED`），钱包可逐字段展示内容；`K1_TRON_MESSAGE` 只留给脚本 / 硬件签名，
不作为钱包路径。TronLink 签一笔真实 Execute 已在 Nile 上链（见“钱包签名人执行”，`7499a1a9…`）。

### 真机探测页（只签名、不发交易）

```powershell
node scripts/imtoken-account-probe-server.mjs --host 192.168.x.x   # 局域网地址；默认只绑 127.0.0.1，拒绝 0.0.0.0
```

手机与电脑连同一 Wi-Fi，在 imToken 的 TRON 钱包「浏览」里打开 `http://192.168.x.x:8793/`。探测账户默认读
`cache/nile-passkey-state.json` 中的账户（`--account T…` 可指定）。页面：

1. 只读检查：记录 imToken 版本、平台、注入的方法（含 `multiSign` / `sendRawTransaction` 是否存在）、当前地址与网络；
   若在 Nile，再读账户 `hashMessage` 与本地比对，并读当前地址在账户上的 `signerWeight`。
2. 五个签名按钮：TIP-712 Message、TIP-712 Execute（Base58 / 0x）、`signMessageV2(32 字节)`、旧版 `signMessage(十六进制)`。
   每个签名在本地恢复地址并判断 SyncAccount 是否会按对应方案接受；同时请记下 imToken 怎样展示签名内容。
3. “复制报告”把结果发回，用于填写上表的“待真机”项。

签名内容都无法上链使用：Execute 的 nonce 为最大值（`InvalidNonce`）且截止时间为 1970 年（`SignatureExpired`），签名前页面会再检查一次；
消息签名的是固定探测文字的哈希。页面不调用 `trx.sign`、`sendRawTransaction` 或 `contract().send()`。

## B 模式新增：TronLink 风格密码 / Passkey 双入口

按用户最新要求，TRONLINK 密文来源新增 `密码 → K` 与 `Passkey → userHandle → W → passkey_vault → K` 两条入口，后续共用同一 keyring 解密、原地址 A 验证与内存签名器。此入口不依赖 PRF；上文 PRF Vault 的进度属于保留的另一条实现，不代表本入口的进度。

首次先用密码解锁，再在 `/local-wallet` 点击“启用通行密钥解锁”，注册 SyncNode 自己的可发现 ES256 凭据；验证注册和一次真实 UV 断言后封装 K。重启始终锁定，再次 Passkey 断言成功后才能恢复签名器。转账仍须单独确认。密码来源、原快照及旧实例不自动迁移或改写。

详见 [B 模式实现与验收边界](./B模式_TronLink机制实现.zh-CN.md)。新格式明确定义 W 的字节编码；**未证明能直接读取 TronLink 自身 passkey_vault 或复用其凭据**。真实认证器和 Nile 全闭环仍待验收；主网 NOT APPROVED。

## 下一阶段

1. Nile 剩余步骤：`upgrade-v3` → `migrate-multisig`（G），再在 `/msig` 完成 `create-node-2`（合约多签）。
   Nile 转账提案：TRX 已完成一轮；USDT 待走一轮提交 → 确认 → 执行。
   取消与更换签名人提案只在 TRE 跑过；Nile 上取消要等 `migrate-multisig` 之后（多签才有取消角色），更换签名人现在即可演练
   （需第 4 个测试账户；演练后按上文更新 `multisigOwners` 并重启服务）。
   可选：在 Nile 用 msig-first 再部署一套（部署者约需 1460 TRX 的 Energy，可质押抵扣），验证零权限变更路线；主网如采用只用这个模式。
   用户授权页 `/approve`：节点 1 已是 SyncEngineV2，可用一个测试用户地址在 TronLink 真机走一轮 Permit2 签名 → `syncWithPermit`，确认 TIP-712 签名展示。
2. SyncAccount：Nile 真实 passkey 一轮、TronLink 钱包签名人执行一轮、钱包签名人创建全新账户一轮均已完成（见上文）；钱包签名人执行待在 imToken 真机重复
   （`--host <局域网 IP>`）；可选再用手机 passkey（hybrid）或同步型 passkey（BE/BS = 1）各走一轮。
   MetaMask（Tron Snap）EOA 直接执行：未开广播冒烟已完成，待用 MetaMask 在 Nile 实签并发送一轮（create 路线），再走一轮 execute 路线。
   原地址原生权限多签：未开广播冒烟已完成，待在 Nile 用 TronLink 走一轮权限更新 → 授权（2 或 3 步）→ 撤销（2 步），各步 2/3 共同签名。
3. TRONScan：提交 SyncAccountFactory / SyncAccount 的扁平文件并记录结果；SyncNodeMultisig 等冻结构建（0.8.25-paris，非 viaIR）另行准备。
   主网资源（Energy/Bandwidth）估算；主网保持 NOT APPROVED。
4. imToken 兼容性：资料与本地 TronWeb 部分已完成（见“imToken 兼容性对照”）；在真机上运行 `npm run imtoken:account-probe -- --host <局域网 IP>`
   填写“待真机”各项；合约多签的普通合约调用签名与展示一并确认。

## TronLink 4.11.2 原封装互操作核验

已读取安装版本的公共程序，确认原 W 使用 userHandleHex 与 saltHex 的 UTF-8 文本拼接（不是原始字节拼接）。原版模块在纯内存、合成账户上的双向交叉验证已通过；新增格式适配器与原版代码 oracle，详见 `B模式_TronLink机制实现.zh-CN.md` 末节。此前“编码尚待确认”的记录属于历史阶段，原有 SyncNode 独立格式未被覆盖。

原凭据的 RP ID/来源绑定仍在。当前网页扩展 API 没有可用授权桥接，状态 BLOCKED；这次没有调用真实原 Passkey，没有读取真实 keyring，也没有向真实扩展写入或广播。格式兼容不等于原凭据和生产整体验收完成。

## 已有 TronLink 凭据：Windows 原生授权通道（2026-11-01）

新增独立原生客户端，通过 Windows WebAuthNAuthenticatorGetAssertion 请求原 RP/credential，实际客户端来源为 SyncNode 原生来源，不伪装扩展。原版封装由本人显式导入并绑定现有 keyring，页面按钮打开本机确认窗口后再要求系统 UV。成功后解原 passkey_vault/K/keyring，仍使用原 EOA。

组件、预览/确认导入命令、禁广播设备验收步骤和状态边界见 `B模式_TronLink机制实现.zh-CN.md` 最后一节。`node scripts/local-wallet-original-native-probe.mjs` 只做能力探测，不访问凭据。当前已有本机编译/能力探测及合成断言测试，真实原凭据认证仍待本人完成，不宣称整体 VERIFIED；网页直调限制仍在，主网 NOT APPROVED。
