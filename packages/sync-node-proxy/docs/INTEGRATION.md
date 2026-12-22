# SyncNode 冻结设计：Node Proxy + SyncEngineV2 集成说明

日期：2026-11-02（修订版）。本文覆盖旧 V3.3 规范中与本调用链冲突的归集设计。本文不代表已部署，也不代表已完成 TVM 编译或 Nile 验收；阶段 3 继续暂停，本文不授权任何广播。

## 1. 调用链与角色

`V 授权 NodeProxy → V 调用 Proxy.sync(token,amount) → delegatecall SyncEngineV2 → token.transferFrom(V, ops=C, amount)`

- V：资金来源，也是外层交易的 owner_address。V 承担这笔交易的能量和带宽费用；后台若要替 V 付费，须另行安排资源代理（delegate resource），这不改变签名要求。
- NodeProxy：V 的 allowance spender。它只转发精确的 `sync(address,uint256)` 调用（选择器 `0xef4fcafa`、calldata 恰好 68 字节）；其他选择器、多余数据、附带 TRX 一律回滚。它不保管资金。
- SyncEngineV2：逻辑通过 delegatecall 运行在 Proxy 上下文中，`msg.sender` 保持为 V；token 看到的调用方（即 spender）是 Proxy。token 和 ops 是构造时写死的不可变量。
- ops：固定收款地址，必须是多签金库 C 的最终部署地址，不是执行者。
- 后端：负责索引、规划、构造交易、提交已有效签名的交易和验收，无权替 V 授权。

## 2. 本说明对应的源码（务必区分同名合约）

本说明只对应本包：`packages/sync-node-proxy`（`contracts/NodeProxy.sol`、`contracts/SyncEngineV2.sol`）。

这套实现的特点：Proxy 和 Engine 都不可升级，Engine 参数不可变，没有管理员入口。它按所述语义独立编写，不是历史原始源码的还原。

另有两份同名为 `SyncEngineV2` 的源码，ABI 和权限语义都不同，**不能**用于本调用链：

| 位置 | 入口 | 谁的资金可被扣 |
| --- | --- | --- |
| 工作区 `packages/sync-node-tron/contracts/logic/SyncEngineV2.sol`（移植自 Data-Sync-Utils-，UUPS） | `sync(address,address,uint256)`（`0x90e2f8d6`）、`batch`、`maintain` | 任何人都可调用 `sync(token, sender, value)`，扣除任何已授权节点的 sender；`maintain`（仅 ops/owner）按最大可扣额度扫取 |
| `Codex/2026-10-26/.../work/sync-node-tron`（在上一行基础上修改） | 新增两参数入口；三参数入口要求 `sender == msg.sender` | 只扣调用者 |
| **本包** `packages/sync-node-proxy` | 只有 `sync(address,uint256)` | 只扣调用者 |

工作区里现有的 `build-tvm/SyncEngineV2.json` 及冻结构建产物都属于第一行的原版，不包含本调用链的约束。部署时必须核对字节码和 ABI 来自本说明对应的源码，不能凭合约名判断。

## 3. 配置和实施顺序

配置项分别是 `tokenAddress`、`vaultAddress`、`engineAddress`、`nodeProxyAddress`。Engine 构造参数为 `(tokenAddress, vaultAddress)`，Proxy 构造参数为 `(engineAddress)`。`ops` 必须等于 vaultAddress，不要把后台地址填进 ops。Engine 构造时只检查 ops 不是零地址，不会检查它是不是合约，所以 C 必须先部署并核验，再部署 Engine。

部署顺序（每一步都需要单独授权）：

1. 部署并核验 C。金库目前处于阶段 3 暂停，尚未部署。
2. 部署 `Engine(token, C)`。
3. 部署 `Proxy(Engine)`。
4. 核验固化回执、链上代码和不可变参数。
5. V 的所有者对 Proxy approve 有限额度。
6. V 小额调用 `Proxy.sync`。
7. 核验固化回执和两个事件（见第 5 节）。

V 授权 Engine 或 C，都不能替代授权 Proxy（已有测试覆盖：V 授权 Engine 后直接调用 Engine 会被 `ProxyRequired` 拒绝）。C 的 2/3 策略也不能替代 V 的 approve。本路径不调用 `C.collect`；C 上的 collect、operator 或 `setCollectionPolicy` 不属于本路径，集成时不要用它们替代冻结调用链。C 的批次结算仍受 2/3 多签控制。

## 4. 自动化的准确边界

**冻结接口** `sync(token,amount)` 只扣 `msg.sender` 的资金。注意：**原版**（工作区 UUPS 版本）并非如此，原版的 `sync(token, sender, value)` 允许任何调用者指定 sender。冻结接口是有意收窄的版本。

后台用自己的 OP 地址调用时，只能扣 OP 自己已授权的余额，无法指定 V（已有测试覆盖）。普通充值不会触发任何合约回调。

保持该接口时，后台自动化必须另外具备两项，缺一不可：

1. V 真实所有者的明确同意，以及有效的账户签名权限：构造 owner_address=V、目标=Proxy、方法=`sync(token,amount)` 的独立交易，由 V 的有效权限签名者达到阈值。
2. V 对 Proxy 的 allowance。

账户签名权限不能代替 allowance，allowance 也不能代替签名权限。只有 allowance 时，无法实现后台自动执行。

未建立签名授权时，后台只能生成待 V 钱包签名的交易，不能宣称全自动。不得使用 tx.origin、伪造 msg.sender，或添加未经批准的 from 参数来绕过这条边界。若将来需要 OP 作为外层调用者，必须单独评审扩展接口，不得改变本接口语义。

Active Permission 的操作类别只能限制交易类型，不能在链上限制目标合约或金额。委托签名器必须独立核验 Proxy 地址、方法选择器、token、amount、fee_limit、有效期和业务预留。`sync` 没有业务 collectionId，也没有链上去重，因此必须沿用已持久化 txID 的恢复流程：查询超时，或单次查询“未找到且已过期”，都不能直接构造另一笔交易，须按缺失证明规则判定 WAIT / MANUAL_REVIEW。

## 5. 金额与事件验收

Engine 的检查项：

- token 固定，金额为正，调用者不能是 ops；
- token 调用必须成功，返回值只接受空返回或严格 32 字节的 1；false、非 1 值、非 32 字节返回都回滚；
- V 余额减少、C 余额增加都必须精确等于 amount，否则回滚（`BalanceMismatch`）；
- 有重入保护：token 在 `transferFrom` 中重入 Proxy 会被拒绝。

因此本实现只支持经核验的、无转账税、无 rebasing 的代币。

**实际 token 的 `transferFrom` 返回值必须单独核验。** 此前 Nile USDT 的证据只涉及 `transfer`（返回 32 字节 0），没有覆盖 `transferFrom`，不能据此推断它能否通过本 Engine。Nile 演练用的 TEST-USDT（`TLrEEZf1qREkHEBptrHrneb7RMRDGNzUFU`）只是测试币，不能作为真实 USDT 兼容性的证明。

delegatecall 下，`Synced` 事件由 Proxy 地址发出，不是 Engine（已有测试覆盖）。事件签名为 `Synced(address indexed source, address indexed token, address indexed ops, uint256 amount)`，topic0 为 `0x1666d9973b96e8c8130bf5d0440185579b435a8d147d235bee95d0054682a7d8`。归集验收须在同一笔已固化的成功交易中核对：

1. 原始交易 owner_address=V，目标=Proxy，调用数据为 `sync(token,amount)` 且参数与计划一致。
2. 配置的 token 发出 `Transfer(V, C, amount)`。
3. Proxy 发出 `Synced(V, token, C, amount)`。

充值索引只识别转入已登记 V 的事件；V→C 的转账不再计为客户充值。C 收款无需实现 TRC20 回调。客户账本、预留、outbox 和 2/3 结算的其他要求沿用原规范。

## 6. 验证状态

已在本地复核（Foundry 1.3.6，solc 0.8.24，EVM paris）：

- 原有 12 项测试：V 调用 Proxy 消耗 V→Proxy 的 allowance；OP 不能扣 V；OP 只能扣自己；直接调用 Engine 被拒；撤销授权后被拒；false 返回回滚；非 1 返回回滚；空返回且余额精确时接受；未知选择器被拒；授权给 Engine 不等于授权 Proxy；超额回滚；零金额和错误 token 被拒。
- 新增 9 项边界测试（`test/NodeProxyBoundary.t.sol`）：V 授权 Engine 后直接调用 Engine 仍被拒；转账税代币回滚；64 字节畸形返回回滚；C 不能对自己调用 sync；多余 calldata 被拒；三参数 `sync` 被 Proxy 拒绝；附带 TRX 被拒；重入被阻止；`Synced` 只由 Proxy 发出且字段正确。
- 合计 21/21 通过。
- 临时破坏验证：分别去掉余额精确检查、32 字节返回长度检查、重入保护、Proxy 的 68 字节长度检查、直接调用 Engine 的保护，每次都有对应测试失败；恢复后全部通过。去掉 `msg.sender == ops` 检查后测试仍通过，因为 C 给自己转账时余额不变，会被余额精确检查拦下，这是一条冗余防线。

本包内已补充（仍不等于 Nile 验收）：

- `npm run compile:tvm`：tron-solc 0.8.26（cancun / viaIR）独立产物写入 `build-tvm/`（`SyncEngineV2` 约 1484 字节，`NodeProxy` 约 302 字节）；确认 `entered` 在存储槽 0。勿与 `packages/sync-node-tron/build-tvm` 混用。
- `npm run nile:preflight`：只读。已核对 Nile 创世块与 checkpoint、TEST 代币有代码、Engine 创建模拟成功。`ops` 在 C 部署前仅为占位；未填 `engineAddress` 时不模拟 Proxy 创建（构造函数要求 implementation 已有代码）。脚本拒绝 `--execute`，不广播。

Nile 链上演练（2026-11-02，仅 TEST-USDT，证据见 `docs/evidence/`）：

- 现网（2026-11-02 重绑，ops=新金库 C）：C `TD8UGAfL4q4fUn3WJmHELTHFqtLX48E9Vs`、Engine `TJxTBgN6rpzFGa1Dr662nYMEydwdp2GBHt`（ops=C）、Proxy `TNFqzuzG48Fk2muzP86Hd3JedFiZ9UDiMY`（implementation=Engine）。证据：`docs/evidence/nile-*-ops-TD8UG*`。旧栈（ops=`TTbg…` / Engine `TGmUr…` / Proxy `TPDW…`）已归档为 `*-ops-TTbg-superseded*`。
- 现网 sync 演练（ops=`TD8UG…`）：同一 V `approve(Proxy, 1000000)` → `Proxy.sync` 固化成功（approve `e91daa15…7026`，sync `125f1b9e…2903`）：V −1000000，C +1000000，allowance→0；证据 `docs/evidence/nile-sync-rehearsal-2026-11-02-ops-TD8UG.json`。旧栈（ops=`TTbg…`）演练已归档为 `*-ops-TTbg-superseded*`。
- 这验证的是**本包冻结接口**的调用者语义（只扣 `msg.sender`），不是工作区 UUPS 原版 `sync(token, sender, value)` 的语义。

主网 USDT 只读兼容核验（2026-11-02，`scripts/mainnet-usdt-readonly.mjs`，证据 `docs/evidence/mainnet-usdt-readonly-2026-11-02.json`；不读密钥、不签名、不广播）：

- `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t` 为 `TetherToken`，decimals 6，未暂停、未废弃、当前手续费为 0；Transfer／Approval 事件签名与 TEST-USDT 相同。
- 以真实 (owner, spender) 授权模拟 `transferFrom(owner, x, 1)`：返回 32 字节 `1`，只发一条 `Transfer`，满足 Engine 的严格返回值与精确余额差校验。**Proxy → Engine 归集路径在模拟中兼容。**
- `transfer` 成功执行但返回 `0`（false），已由固化链上真实交易的 `contractResult` 交叉确认。`SyncNodeMultiSigVault._push` 用 `transfer` 且严格拒绝非 1 返回值，`executeBatch` 是其唯一出金路径。**按现有金库 C 设计，真实 USDT 进入 C 后无法支付出去——这是主网阻断项。** Engine 本身不调用 `transfer`，不受影响。
- 非零 allowance 直接改为另一非零值不会回滚（TRON 版无该限制）。
- 风险：USDT owner 可开启手续费、暂停或拉黑；任一情况下 `sync` 都会整体回滚（BalanceMismatch／TokenCallFailed），不会静默少到账，但会停止归集。
- 本地 `test/TronUsdtCompat.t.sol` 用仿 TRON USDT 代币锁定上述行为（6 项，经变异验证）。

尚未完成：

- OP 自动触发（V 的签名权限路径）未验证；自动监听到账未实现。
- 真实 USDT 未发生任何实际转账；主网 Proxy.sync 能耗未测。
- 金库 C 对真实 USDT 的出金不兼容，需要单独评审后的新金库版本（不在冻结 Proxy／Engine 范围内）。
- 金库 2/3 批次结算未在本路径上演练。

本地 Foundry 只验证 EVM 语义；TVM 编译与只读预检仍不能替代授权后的部署与固化验收。
