# SyncEngine V3 与 Permit2 两种授权模式

> 本文档说明 `SyncEngineV2` / `SyncEngineV3` 如何通过 Permit2 从fork本地钱包转移代币,两种 Permit2
> 模式(SignatureTransfer vs AllowanceTransfer)的区别
---

## 1. 资金流总览

```
fork本地钱包 ──(ERC20.approve)──▶ Permit2 ──(permit/transferFrom)──▶ SyncEngine 节点 ──▶ ops 地址
           Layer A: ERC20 授权            Layer B: Permit2 授权         拉币目标
```

转移一笔币需要**两层授权同时有效**:

- **Layer A — ERC20 → Permit2**:fork本地钱包对某代币执行一次 `ERC20.approve(PERMIT2, 额度)`。通常授权为
  `MaxUint256`(Permit2 的标准用法)。这一层决定 Permit2 最多能从fork本地钱包动用多少该代币。
- **Layer B — Permit2 → 节点(spender)**:fork本地钱包在 Permit2 内把额度授权给**具体的 spender**(这里是
  SyncEngine 节点地址)。这一层决定「哪个节点、能拉多少、拉到什么时候」。

只要fork本地钱包撤销其中任何一层(ERC20 approve 置 0,或 Permit2 lockdown/approve(0)),拉币即失败。

---

## 2. Permit2 两种模式对比

| 维度 | SignatureTransfer(V2 `syncWithPermit`) | AllowanceTransfer(V3 `syncWithAllowancePermit` + `pullWithAllowance`) |
| --- | --- | --- |
| Permit2 接口 | `permitTransferFrom(permit, details, owner, sig)` | `permit(owner, permitSingle, sig)` + `transferFrom(from, to, amount, token)` |
| 签名数据结构 | `PermitTransferFrom`(token, amount, nonce, deadline) | `PermitSingle`(token, amount, expiration, nonce, spender, sigDeadline) |
| 每笔是否要签名 | **要**。每一次转账都需fork本地钱包新签一个一次性签名 | **不要**。一次签名登记额度后,`pullWithAllowance` 在额度/有效期内可反复拉,无需再签 |
| nonce 语义 | 一次性 nonce,用过即废(无序 nonce 位图) | 顺序 nonce,每次 `permit` 递增一次 |
| 有效期 | 单签名的 `deadline` | 登记的额度带 `expiration`;签名本身另有 `sigDeadline` |
| 额度消耗 | 每笔独立签名,无"剩余额度"概念 | 非无限额度(< `type(uint160).max`)会逐笔扣减;等于 max 时不扣减(等效无限) |
| 风险画像 | 相对可控:每笔都要fork本地钱包确认 | **高**:一次无限额度签名后,节点可在有效期内静默反复拉币,直到fork本地钱包主动撤销 |

### 2.1 V2 `sync(token, sender, value)`(无签名,纯 ERC20 授权)

- **不是 `onlyOps`,任何人可调用**。
- 依赖fork本地钱包此前直接对**节点合约**执行过 `ERC20.approve(节点, 额度)`(不经 Permit2)。
- 从 `sender` 转 `value` 到 `ops`。先用 `ERC20Helper.hasEnoughAllowanceAndBalance` 预检查,不足则 `revert SyncFailed`。

### 2.2 V2 `syncWithPermit(from, permit, details, signature)`(SignatureTransfer)

- **不是 `onlyOps`,任何人可调用**(真正的门槛是 `from` 的有效一次性签名)。
- `details.to` 必须等于 `ops`,否则 `revert InvalidTargetAddress`。
- 调 `Permit2.permitTransferFrom`,一次性签名用后作废;下一笔必须fork本地钱包重新签名。

### 2.3 V3 `syncWithAllowancePermit(from, permitSingle, signature, requestedAmount)`(登记 + 首拉)

- **`onlyOps`**(ops 或 owner)、`nonReentrant`、`whenNotPaused`。
- `permitSingle.spender` 必须等于本节点地址,否则 `revert AllowancePermitSpenderMismatch`
  (否则额度会登记给别人,后续 `transferFrom` 因 `msg.sender != spender` 失败)。
- 步骤:① `Permit2.permit(from, permitSingle, signature)` 登记额度 → ② `Permit2.transferFrom(from, ops, requestedAmount, token)` 首次拉币。
- `from` 须事先 `ERC20.approve(PERMIT2)`。

### 2.4 V3 `pullWithAllowance(from, token, amount)`(免二次签名复拉)

- **`onlyOps`**、`nonReentrant`、`whenNotPaused`。
- 前置:此前已通过 `syncWithAllowancePermit` 或fork本地钱包直接 `Permit2.approve` 给本节点登记过额度。
- **这不是「无限随时拉」。** 以下任一情况都会使本次调用失败:
  1. fork本地钱包通过 `Permit2.lockdown` / `approve(0)` 撤销了对本节点的额度;
  2. 剩余额度不足本次 `amount`(非无限额度逐笔扣减)→ Permit2 `InsufficientAllowance`;
  3. 额度已过 `expiration` → Permit2 `AllowanceExpired`;
  4. fork本地钱包对该代币的 `ERC20.approve(PERMIT2)` 已不足(Layer A 失效)。

---

## 3. 额度与有效期的精确边界(经 fork 测试验证)

以下行为均由 `test/canonical-permit2-allowance.test.ts` 针对 **canonical Permit2 运行时字节码**
(`0x000000000022D473030F116dDEE9F6B43aC78BA3`)+ **真实 EIP-712 签名** 验证。字节码是主网 `eth_getCode` 快照
(`test/fixtures/canonical-permit2.mainnet.json`),测试时用 `hardhat_setCode` 放到 canonical 地址;Permit2 在
`chainid != 1` 时按当前链重算 EIP-712 domain,所以本地链(31337)上签名校验是真实的,不需要 fork RPC,
随普通 `hardhat test` / coverage 运行。主网 fork 套件会核对快照与链上代码一致。

- **无限额度(`uint160` 最大值)**:登记后 nonce 由 0 → 1;之后 `pullWithAllowance` 可反复拉、不扣减额度。
- **有限额度**:逐笔扣减;累计拉到恰好等于额度后,再拉 1 wei 也会 `InsufficientAllowance`。
- **过期**:`expiration` 过后,`pullWithAllowance` → `AllowanceExpired`。
- **sigDeadline 过期**:签名的 `sigDeadline` 过后,`syncWithAllowancePermit` → `SignatureExpired`,额度未登记。
- **nonce 重放**:同一签名(nonce 已消耗)再次提交 → `InvalidNonce`;用低于当前 nonce 的陈旧 nonce 签名同样 `InvalidNonce`。
- **错误签名人**:`PermitSingle` 由非代币持有人签名 → Permit2 `InvalidSigner`,余额不动。
- **撤销**:fork本地钱包 `Permit2.approve(token, 节点, 0, 0)` 后,节点拉币立即 revert。
- **多 token / 多节点**:额度按 `(owner, token, spender)` 三元组各自独立,互不影响。

---

## 4. 调用方式(前端与脚本)

### 4.1 前端(`fork本地/apps/web`)

核心文件 `apps/web/src/utils/dataSyncAllowancePermit.ts`,职责分为「fork本地钱包」与「ops 发交易」两侧:

- `buildAndSignSepoliaAllowancePermit({ walletClient, publicClient, account, token })` —— **fork本地钱包侧**。
  读取 `(token, 节点)` 的当前 Permit2 nonce,构造 `PermitSingle`(spender = 节点、无限额度、
  expiration 取 `PERMIT2_ALLOWANCE_EXPIRATION_SECONDS`),再用fork本地钱包做 EIP-712 签名。**不发送任何交易**。
- `encodeSyncWithAllowancePermit({ from, permitSingle, signature, requestedAmount })` —— **ops 侧** calldata,对应链上「登记 + 首拉」。
- `encodePullWithAllowance({ from, token, amount })` —— **ops 侧** calldata,对应链上「免二次签名复拉」。
- spender / 节点地址:`getPermit2AllowanceSpenderAddress(chainId)` 在 Sepolia 返回 `SEPOLIA_DATA_SYNC_NODE`
  (见 `constants/permit2.ts` 与 `constants/dataSyncSepolia.ts`),**绝不会是 Permit2 合约自身**。

> 职责边界:`syncWithAllowancePermit` / `pullWithAllowance` 是 `onlyOps` 函数,必须由节点 ops/owner 钱包发出;
> 前端只负责产出fork本地钱包签名与 calldata。

**签名被抢跑时的链下回退。** `Permit2.permit()` 任何人都能调:拿到签名的人可以先提交它、消耗 nonce,
之后 `syncWithAllowancePermit` 会以 `InvalidNonce` 回滚——但额度此时已登记给本节点,资金没有风险。
ops 端用 `resolveSepoliaAllowancePermitSync`(`apps/web/src/utils/dataSyncAllowancePermit.ts`)选择要发的调用,
发送前调用一次,`syncWithAllowancePermit` 失败后再调用一次:

| Permit2 `allowance(customer, token, 节点)` 的状态 | 发送 |
| --- | --- |
| `nonce == 签名里的 nonce`(签名未被使用) | `syncWithAllowancePermit` |
| `nonce > 签名 nonce`,未过期,额度为无限或 ≥ 本次金额 | `pullWithAllowance` |
| `nonce > 签名 nonce`,已过期或剩余额度不足 / `nonce < 签名 nonce` | 抛 `AllowancePermitUnusableError`,需客户重新签名 |

### 4.2 本地 / fork 脚本

- `scripts/demo-permit2-allowance-pull.ts` —— 无限额度全流程(approve → 签名 → 登记首拉 → 复拉 → 撤销)。
- `scripts/demo-permit2-allowance-finite.ts` —— 有限额度逐笔扣减演示。

两脚本都需要链上真实 canonical Permit2,因此必须在 fork 上运行:

```
cd packages/Data-Sync-Utils-
$env:FORK_RPC_URL='https://sepolia.gateway.tenderly.co'; $env:FORK_CHAIN_ID='11155111'
npx hardhat run scripts/demo-permit2-allowance-pull.ts --config hardhat.fork.config.ts
```

## 5. 从 V2 / DataNode 升级到 V3

- **零新增存储**:V3 不新增任何状态变量,继承 V2 的 `ops / maxBatchSize / factory / __gap[46]` 布局。
  作为 UUPS 升级目标,与 V2 / DataNode / EmptyLogic **完全存储兼容**。
- **升级流程(经工厂)**:`approveImplementation(implV3, 3)` → `setImplementationTemplate(implV3)` → `upgradeSpenderWithData(proxy, initializeV3)`。
- **`initializeV3()` 仅工厂可调,生产路径强制执行**:`reinitializer(3)`,V3 无存储需初始化,它把 Initializable 的
  initialized version 推进到 3,作为“节点已完成 V3 迁移”的链上标记。函数体检查 `msg.sender == factory`(否则 `Unauthorized`);
  升级只能由工厂经 `upgradeToAndCall` 发起,delegatecall 时 `msg.sender` 就是工厂。`SyncEngineV2.initializeV2()` 同样仅工厂可调。
  合约本身不强制(空 data 升级时 V3 功能和 `version()` 不受影响),强制点在链下全部生产升级入口,由
  `scripts/ops/node-initializer.ts` 统一规划和校验:

  | 入口 | 行为 |
  | --- | --- |
  | `yarn update`(`scripts/upgrade.ts`) | `DEPLOY=true` 时按 `UPGRADE_IMPLEMENTATION`(默认 `SyncEngineV3`,可选 `SyncEngineV2`)部署,审批版本按实现推导(V2=2、V3=3);读取每个节点的 initialized version(OZ v5 ERC-7201 槽 `0xf0c5…6a00` 低 64 位),只对低于目标版本的节点携带 `initializeV2/V3`,按所需 data 分批 `batchUpgradeSpenders`;升级后同时校验实现地址和 initialized version。已在目标实现但 initializer 未执行的节点视为“需要升级”,自动补执行 |
  | `yarn canary:upgrade`(`scripts/canary-upgrade.ts`) | 同样按节点状态选择 `upgradeSpender` 或 `upgradeSpenderWithData(node, initializeV2/V3)`,升级后校验;`status` 输出 `initializedVersion` |
  | 治理 `canary-upgrade` | `--initializer initializeV2\|initializeV3` → `upgradeSpenderWithData`;不带则为 `upgradeSpender` |
  | 治理 `upgrade-page`(新增) | `--cursor --page-size [--initializer]` → `upgradeSpendersPage`,整页原子;页内节点必须需要同一个 data |
  | 治理 `batch-upgrade-all` | 不带 data;只适用于没有待执行 initializer 的节点 |
  | `safe:prepare` / `governance:execute` 探测 | 按节点 initialized version 规划所需 data,与调用实际携带的 data 逐节点比对:漏掉待执行的 initializer(会留下未迁移节点)或重复已执行的 initializer(会 `InvalidInitialization` 回滚)都拒绝;前置操作未执行时只警告;`set-template` / `canary-set` 会提示执行后下一次升级必须携带的 initializer |

  实现识别以数字接口 `reinitializerVersion() returns (uint64)` 为准:V2 返回 2 → `initializeV2`,V3 返回 3 → `initializeV3`。
  合约里同一个 private 常量同时用于 `reinitializer(N)` 修饰器和这个 getter,两者不会写成不同的数。
  脚本先看实现字节码里有没有该函数的选择器(`PUSH4 0x8011424d`),有就调用、调用失败即报错;没有(DataNode、EmptyLogic
  以及加该函数之前部署的 V2/V3 实现,例如 Sepolia 上现有的实现)才退回 `version()` 前缀:`SyncEngine v2.*` / `v3.*` →
  对应 initializer,`DataNode v1.*` / `EmptyLogic v1.*` → 无。两者都存在时必须一致:`version()` 写 `SyncEngine v4.*` 却
  返回 3(V4 忘了 override getter)会被拒绝。未映射的编号或实现(如将来的 V4)一律拒绝,新一代实现上线前必须先在
  `node-initializer.ts` 登记。
  `reinitializer(3)` 只要求当前版本低于 3,DataNode(v1)可直接升到 V3,不必先走 V2。
- **`version()` 和 `reinitializerVersion()` 都是 `virtual`**:后续 `SyncEngineV4 is SyncEngineV3` 必须同时 override 两者
  (`test/SyncEngineV3.t.sol` 的 `SyncEngineV4VersionProbe` 经工厂真实升级验证)。
- **升级后不变量**:`version()` 返回 `"SyncEngine v3.1 with Permit2 AllowanceTransfer"`;`ops()`、`permit2()` 等旧状态保持不变
  (见 `test/SyncEngineV3.test.ts` 的 "upgrades a V2 node to V3" 用例)。
- **v3.0 / v2.3 实现的节点**:已部署节点仍跑旧实现,`initializeV2/V3` 在旧实现上依然无访问控制(函数体为空,只能推进版本号)。
  只有经治理升级到 v3.1 / v2.4 实现后才带守卫;本次改动不迁移任何节点。

---

## 6. 撤销与应急

| 操作 | 作用范围 | 效果 |
| --- | --- | --- |
| `ERC20.approve(Permit2, 0)` | 切断 Layer A | 影响该代币对 Permit2 的**全部** spender,之后任何经 Permit2 的拉币都失败 |
| `Permit2.approve(token, 节点, 0, 0)` | 切断 Layer B | **精确**撤销对单个节点的额度,其他节点不受影响 |
| `Permit2.lockdown([...])` | 批量切断 Layer B | 一次撤销多个 `(token, spender)` 额度 |
| 节点 `emergencyPause()` | 节点侧 | `whenNotPaused` 使 `syncWithAllowancePermit` / `pullWithAllowance` 全部 revert `EnforcedPause`,`unpause()` 可恢复 |
