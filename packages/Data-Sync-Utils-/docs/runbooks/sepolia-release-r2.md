# Sepolia 第二套部署（r2）发布操作清单

在 Sepolia 上**另起一套**新版本合约（solc 0.8.26 / cancun / runs 200 / OZ 5.6.1，Factory 用 CREATE2 建节点），
走完部署 → 源码验证 → CREATE2 预测 → Safe → Timelock → Factory → ERC1967Proxy 治理演练 → 部署账户放弃权限。
所有交易由操作员签名发送；本文只给命令和核对点。

> 仅限 Sepolia。不要把任何私钥、RPC 密钥贴进聊天或写进仓库。

## 0. 范围与不变量

| 项 | r2 做法 |
| --- | --- |
| Safe | **复用** 现有 2/3 Safe `0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064` |
| Timelock | **新部署**。旧 Timelock 的部署账户已放弃管理员，`governance:handoff` 无法对它再做 grant；新 Timelock 还能在构造时把 Safe 加入执行者 |
| Factory / 实现 | 全新：EmptyLogic、SyncNodeFactory、DataNode、SyncEngineV2、SyncEngineV3 |
| 治理配置 | 新文件 `governance/sepolia-r2.json`；`governance/sepolia.json`（r1）不改 |
| 旧栈 | Factory `0x1447…0469`、Timelock `0xEF50…9492`、节点 `0x695f…52C4` **不做任何写操作**，继续运行 |
| 写开关 | `PUBLIC_NETWORK_CONFIRM` 只在单条写命令期间设置（见 §2.4 的 `Invoke-SepoliaWrite`） |

签名人核对要点：r2 期间 Safe 里每一笔 Timelock 交易的 `to` 都必须是**新 Timelock**（§3 记下的地址），
节点级交易（`setOps`）的 `to` 必须是 **r2 节点**。看到 `0xEF50…`、`0x1447…`、`0x695f…` 一律拒签。

## 1. 账户与费用

| 角色 | 地址 | 需要 |
| --- | --- | --- |
| 部署账户（`DEPLOYER_PRIVATE_KEY`） | 沿用 Account 4 `0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7`，或换新 EOA | ≥ 0.15 Sepolia ETH |
| Safe 签名人 | Account 1 / 2 / 3（2/3） | 执行人各约 0.01 ETH |
| Timelock 执行者 | 部署账户 + Safe（推荐） | — |
| 节点 ops（`TREASURY_ADDRESS`） | `0x428Fe41249298851dA9af51F9A54DD863Fd4731b` | — |

本地 Hardhat 实测部署 gas：Timelock 1,633,785；EmptyLogic 1,035,118；SyncNodeFactory 3,401,618；DataNode 1,252,161；
SyncEngineV2 2,229,441；SyncEngineV3 2,558,591。

**Sepolia 链上的合约创建远比本地贵**：2026-10-09 实测 `eth_estimateGas`，每字节运行时代码约 1,540 gas（本地 200），
EmptyLogic 7,165,659；SyncNodeFactory 23,711,086；DataNode 8,715,136；SyncEngineV2 15,710,859；SyncEngineV3 18,087,258。
5 个合约合计约 7,400 万 gas；Sepolia base fee 接近 0，实际按小费（`MAX_PRIORITY_FEE_PER_GAS_GWEI=1`）计约 0.075 ETH。
余额要 ≥ 0.15 ETH，而且估算 gas 的上限是 `余额 / MAX_FEE_PER_GAS`：要估得出 Factory，`余额 / MAX_FEE_PER_GAS`
必须 > 2,400 万 gas（`MAX_FEE_PER_GAS_GWEI=3` 时余额至少约 0.072 ETH；`=10` 时要 0.24 ETH），见
[`sepolia-deployment-record.md` §6.4](sepolia-deployment-record.md#64-contract-creation-code-storage-out-of-gas)。
部署前用 `eth_estimateGas` 复核一次，链上计价可能再变。

部署账户若换新 EOA，下面所有 `0xD480…ce7` 都换成新地址。Account 4 的私钥曾在聊天里出现过，只能用于 Sepolia。

## 2. 阶段 0：离线准备（不上链）

### 2.1 固定源码版本

工作区目前有大量未提交改动。源码验证和以后的审计都要能从仓库重建**同一份字节码**，
所以先在 `packages/Data-Sync-Utils-` 仓库里提交（或打 tag），并记下 commit：

```powershell
cd D:\my-uniswap-interface-main\packages\Data-Sync-Utils-
git status --short          # 应为空（或只剩确认与合约无关的文件）
git rev-parse HEAD          # 记入 §11 记录表
```

### 2.2 本地门禁

```powershell
npx hardhat compile --force           # 覆盖率会留下插桩产物，部署前必须重编
npm.cmd run compiler:check            # solc 0.8.26 / cancun / runs 200 / OZ 5.6.1，漂移即失败
npm.cmd run storage:check
npm.cmd run test:all
npm.cmd run test:sepolia-fork         # 需要支持历史区块的 SEPOLIA_RPC_URL
npm.cmd run governance:local-drill
```

全部通过再继续。`compile --force` 之后不要再跑 `coverage`。

### 2.3 检查 `.env`（只看开关行，不打印密钥）

```powershell
Select-String -Path .env -Pattern '^(PUBLIC_NETWORK_CONFIRM|ALLOW_REDEPLOY|ALLOW_DOWNGRADE|HANDOFF_STAGE|ALLOW_DEPLOYER_RENOUNCE|PIN_SYNCENGINE_TEMPLATE|GOVERNANCE_ROLES_TIMELOCK_ONLY|VERIFY)='
```

这些行必须为空或 `false`。`.env` 里还需要已有：`SEPOLIA_RPC_URL`、`DEPLOYER_PRIVATE_KEY`、`ETHERSCAN_API_KEY`、
`GOVERNANCE_RPC_URL`、`RPC_URL`（均指 Sepolia）。**不需要改 `.env`**：r2 专用的值全部用 §2.4 的会话变量覆盖
（dotenv 不覆盖已存在的进程环境变量）。

### 2.4 打开 r2 专用终端

整个发布过程在**同一个** PowerShell 窗口里做，不要在这个窗口里操作 r1。

```powershell
cd D:\my-uniswap-interface-main\packages\Data-Sync-Utils-

$env:GOVERNANCE_CONFIG              = 'governance/sepolia-r2.json'
$env:GOVERNANCE_EVIDENCE_OUT        = 'results/governance/sepolia-r2-timelock.json'
$env:SAFE_ADDRESS                   = '0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064'
$env:TREASURY_ADDRESS               = '0x428Fe41249298851dA9af51F9A54DD863Fd4731b'
$env:TIMELOCK_MIN_DELAY_SECONDS     = '600'
$env:TIMELOCK_EXECUTORS             = '0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7,0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064'
$env:CONFIRMATIONS                  = '5'
$env:MAX_FEE_PER_GAS_GWEI           = '3'
$env:MAX_PRIORITY_FEE_PER_GAS_GWEI  = '1'
$env:GOVERNANCE_ROLES_TIMELOCK_ONLY = 'false'
$env:PIN_SYNCENGINE_TEMPLATE        = 'false'

function Invoke-SepoliaWrite([scriptblock]$Command) {
  $env:PUBLIC_NETWORK_CONFIRM = 'sepolia'
  try {
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "命令失败，退出码 $LASTEXITCODE" }
  } finally {
    Remove-Item Env:PUBLIC_NETWORK_CONFIRM -ErrorAction SilentlyContinue
  }
}
```

执行者里加入 Safe 后，部署账户不可用时 Safe 也能执行到期操作
（`governance:safe-builder -- --kind execute --operation <file>`）。只想保持 r1 的做法，就只填部署账户。

`.env` 里的 `HTTPS_PROXY` 若没有在运行，在本窗口临时设置 `$env:NO_PROXY = '127.0.0.1,localhost,<RPC 主机名>'`。

每一步**单独粘贴执行**，确认输出后再做下一步。

## 3. 阶段 1：部署 Timelock

```powershell
# 读链上 Safe / 部署账户 nonce，写 governance/sepolia-r2.json（不写 .env）
npm.cmd run governance:sync-sepolia-config -- --config governance/sepolia-r2.json
```

核对输出：`safeOwners` 为 Account 1/2/3、`safeThreshold` = 2、`executors` 两个、`minDelay` = 600。
`factory` 此时是占位 `0x…0003`，§4 回填。

```powershell
$env:TIMELOCK_ADDRESS = '<输出里的 predictedTimelock>'
Invoke-SepoliaWrite { npm.cmd run governance:deploy-timelock:sepolia }
```

- 预测地址 = `CREATE(部署账户, 当前 nonce)`。sync 之后部署账户若发过任何交易，脚本会拒绝；重跑 sync 并更新 `$env:TIMELOCK_ADDRESS`。
- 成功后写出 `results/governance/sepolia-r2-timelock.json`，并已核对：Timelock 自管理、Safe 为提议者 / 取消者、两个执行者、`minDelay` = 600。

## 4. 阶段 2：部署 Factory 与实现

```powershell
$env:ALLOW_REDEPLOY = 'sepolia'
Invoke-SepoliaWrite { npm.cmd run init:sepolia }
Remove-Item Env:ALLOW_REDEPLOY
```

- 因为本地已有 r1 的部署记录，必须设 `ALLOW_REDEPLOY`。脚本先把 `deployments/sepolia-deployment.json` 和
  `deployments/v3/11155111.json` **复制**到 `deployments/archive/`，再写入 r2 的记录。
- 链上：EmptyLogic → Factory（构造参数 EmptyLogic、部署账户、部署账户）→ DataNode（批准 v1、设为模板）→ SyncEngineV2（批准 v2，不设模板）。
- 部署账户此时临时持有 Factory `DEFAULT_ADMIN` / `ADMIN` / `UPGRADER`，§9 放弃。

回填 Factory 地址并打印 r2 地址：

```powershell
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('deployments/sepolia-deployment.json','utf8'));const p='governance/sepolia-r2.json';const g=JSON.parse(fs.readFileSync(p,'utf8'));g.factory=d.spenderFactory;fs.writeFileSync(p,JSON.stringify(g,null,2)+'\n');console.log(JSON.stringify({factory:d.spenderFactory,emptyLogic:d.emptyLogicImpl,dataNode:d.dataNodeImpl,syncEngineV2:d.syncEngineImpl},null,2))"
```

r1 记录只在 `deployments/archive/` 里。`safe:prepare`、`governance:execute`、`governance:validate` 只用治理配置，
r1 照常可用（切到 `GOVERNANCE_CONFIG=governance/sepolia.json` 的另一个窗口）；`node:verify`、`ops:readiness`、
`audit` 读部署记录，r2 期间指向 r2。

## 5. 阶段 3：部署 SyncEngineV3 实现

```powershell
$env:IMPLEMENTATION = 'SyncEngineV3'
Invoke-SepoliaWrite { npm.cmd run impl:deploy:sepolia }
```

脚本只部署实现，不调用 Factory。发送前核对费用上限；部署后核对 `version()` 属于 V3 代际、`permit2()` 是官方地址，
证据写入 `results/implementations/sepolia-SyncEngineV3-<时间>.json`（地址、交易、区块、codeHash、编译器）。
输出里有下一步的源码验证命令和 `approve-implementation --version 3` 命令。

## 6. 阶段 4：源码验证

```powershell
# V3 实现（命令照抄 §5 输出）
npx hardhat verify --network sepolia --contract contracts/logic/SyncEngineV3.sol:SyncEngineV3 <V3 地址> 0x0000000000000000000000000000000000000000

# Factory / EmptyLogic / DataNode / SyncEngineV2（构造参数取自部署证据）；此时还没有节点
$env:LINK_PROXIES = 'none'; npm.cmd run audit:sepolia; Remove-Item Env:LINK_PROXIES
```

- 只调用 Etherscan API，不上链。
- 新 Timelock 是 OZ 5.6.1 预编译产物：Etherscan 通常会自动显示相同字节码的 Similar Match；没有显示不影响后续步骤（code hash 已记入 Timelock 证据）。
- 节点 Proxy 的源码与 ABI 关联放到 §10（节点升到 V3 之后）。

## 7. 阶段 5：handoff grant

```powershell
$env:HANDOFF_STAGE = 'grant'
Invoke-SepoliaWrite { npm.cmd run governance:handoff:sepolia }
Remove-Item Env:HANDOFF_STAGE

npm.cmd run governance:validate        # 期望 topologyReady = true
```

grant 后 Timelock 持有 Factory 三个角色；Safe 提议者 / 取消者、执行者在 Timelock 构造时已授予，这几笔只是幂等确认。
部署账户仍保留 Factory 角色作为兜底，直到 §9。

## 8. 阶段 6：治理演练（Safe → Timelock → Factory → ERC1967Proxy）

所有 Factory 写操作都按同一节奏：`safe:prepare` 生成文件 → Safe 导入 → 2/3 签名并执行 schedule →
等满 600 秒 → 执行者执行。Safe UI 注意事项见 [`sepolia-deployment-record.md` §8](sepolia-deployment-record.md#8-safe-ui-多签注意事项)：
只让一个签名人在 Transaction Builder 创建，其他人从队列签名；核对 nonce 和 `to`。

执行命令统一为：

```powershell
$env:GOVERNANCE_OPERATION = 'results/governance/<文件名>.operation.json'
npm.cmd run governance:execute:sepolia                          # 先看状态与检查结果，不发交易（会以缺少 PUBLIC_NETWORK_CONFIRM 结束）
Invoke-SepoliaWrite { npm.cmd run governance:execute:sepolia }  # 到期后发送 execute
```

### 8.1 第 1 轮：CREATE2 建节点 + 批准 V3

此轮在 renounce 之前完成，同时作为 Timelock 实测：若有问题，部署账户还有权限补救。

```powershell
npm.cmd run safe:prepare -- --kind create-spender --owner 0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064 --name r2-g1-create-spender
```

输出给出新节点的 **CREATE2 预测地址**（由 owner、`spenderNonces(owner)`、当前模板 DataNode 决定），
并写入操作文件的 `expectedSpender`。记入 §11；等待期间即可把它交给客户（如作为 Permit2 spender）。
Safe 签名执行该 schedule 后：

```powershell
npm.cmd run safe:prepare -- --kind approve-implementation --implementation <V3 地址> --version 3 --name r2-g2-approve-v3
```

Safe 签名执行。等满 600 秒，依次执行 `r2-g1-create-spender`、`r2-g2-approve-v3`。g1 的输出应有：

- `新节点: 0x…（与 CREATE2 预测一致）`；不一致时脚本拒绝执行，见 §12；
- `本地部署记录: sepolia-deployment.json added；v3 manifest added`（`node:verify` / `ops:readiness` / `audit` 由此看到节点）。

节点 owner = Safe，初始 ops = owner。立即把 ops 改为运营地址（Safe 直接调用节点，不经 Timelock）：

```powershell
npm.cmd run safe:prepare -- --kind node-set-ops --node <节点地址> --ops 0x428Fe41249298851dA9af51F9A54DD863Fd4731b --name r2-node-set-ops
```

Safe 签名执行 `r2-node-set-ops.safe.json`（DataNode 走 `setOps`，已以 Safe 身份模拟）。

### 8.2 第 2 轮：DataNode → SyncEngineV2 → SyncEngineV3

四笔操作用 `predecessor` 串起来，Timelock 保证顺序，只需等一次 600 秒。`safe:prepare` 要求前置操作**已排期**，
所以每生成一笔就先让 Safe 执行它的 schedule，再生成下一笔。

```powershell
npm.cmd run safe:prepare -- --kind canary-set --node <节点> --implementation <V2 地址> --name r2-g3-canary-set-v2
# Safe 执行 schedule 后：
npm.cmd run safe:prepare -- --kind canary-upgrade --node <节点> --initializer initializeV2 --predecessor results/governance/r2-g3-canary-set-v2.operation.json --name r2-g4-upgrade-v2
# Safe 执行 schedule 后：
npm.cmd run safe:prepare -- --kind canary-set --node <节点> --implementation <V3 地址> --predecessor results/governance/r2-g4-upgrade-v2.operation.json --name r2-g5-canary-set-v3
# Safe 执行 schedule 后：
npm.cmd run safe:prepare -- --kind canary-upgrade --node <节点> --initializer initializeV3 --predecessor results/governance/r2-g5-canary-set-v3.operation.json --name r2-g6-upgrade-v3
# Safe 执行 schedule
```

g4–g6 生成时会提示“前置操作尚未执行，方向分析按当前链上状态计算”以及 initializer 相关警告，属预期；
`governance:execute` 在执行时按当时的链上状态重新检查，降级或 initializer 不匹配会拒绝。

最后一笔 schedule 满 600 秒后，按 g3 → g4 → g5 → g6 依次执行。核对：

- g4、g6 的执行输出里 `upgradeDirection` 为 DataNode → SyncEngineV2、SyncEngineV2 → SyncEngineV3，`downgrade: false`；
- `initializers` 分别为 `initializeV2`（1 → 2）、`initializeV3`（2 → 3）。

节点最终钉在 V3（`proxyUpgradeTarget` 覆盖），模板仍是 DataNode（DataNode-first）。不要 `canary-clear`：
清除后有效目标变回 DataNode，下次升级会被判为降级。

## 9. 阶段 7：部署账户放弃权限（不可逆）

```powershell
$env:HANDOFF_STAGE = 'renounce'; $env:ALLOW_DEPLOYER_RENOUNCE = 'true'
Invoke-SepoliaWrite { npm.cmd run governance:handoff:sepolia }
Remove-Item Env:HANDOFF_STAGE, Env:ALLOW_DEPLOYER_RENOUNCE

npm.cmd run governance:validate        # 期望 renunciationComplete = true，全部检查通过
```

脚本先在链上确认 Timelock 已有全部角色才会发送：放弃 Factory `ADMIN` / `UPGRADER` / `DEFAULT_ADMIN`，
再放弃新 Timelock 的临时管理员。此后 r2 的 Factory 写操作只能走 Safe → Timelock。

## 10. 阶段 8：验收（只读）

```powershell
npm.cmd run node:verify:sepolia                 # 1/1 通过；节点显示 fleet：实现 = 有效升级目标 V3（override 钉在 V3，不是 canary）
npx ts-node -r dotenv/config scripts/release/validate-deployment-evidence.ts --chainId 11155111
$rpc = ((Get-Content .env | Where-Object { $_ -match '^SEPOLIA_RPC_URL=' }) -replace '^SEPOLIA_RPC_URL=','').Trim('"',' ')
npm.cmd run ops:readiness -- --rpc-url $rpc     # 只读；期望 failures 0、warnings 1：node_upgrade_override（节点钉在 V3，预期）
npm.cmd run audit:sepolia                       # 这次会验证节点 Proxy 源码并关联到 V3
```

`audit:sepolia` 验证节点 Proxy 源码时，需要的是**创建时**的构造参数（DataNode 模板 + `initialize(Safe, Factory)`），而不是
现在的 V3 和 ops。脚本会用 CREATE2 反推：日志里应出现
`CREATE2 match: owner 0x5307…b064 (nonce 0), initial implementation <DataNode 地址>`。如果报
`no owner … reproduces its CREATE2 address`，说明本地记录缺 DataNode 地址或节点 owner 已转走，先停下核对，不要改参数硬提交。
只想关联 ABI、跳过 Proxy 源码验证时用 `$env:SKIP_PROXY_SOURCE_VERIFY='true'`。

链上权限与旧栈核对（只读 `eth_call`）：

```powershell
npx hardhat console --network sepolia
```

```js
const SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const impl = async a => ethers.getAddress('0x' + (await ethers.provider.getStorage(a, SLOT)).slice(-40));
const NODE = '<r2 节点>', V3 = '<V3 地址>', FACTORY = '<r2 Factory>';
const SAFE = '0x5307e3FCc3E76F7DDcE48fBb1Fbc0f099236b064', DEPLOYER = '0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7';

await impl(NODE);   // = V3
await impl('0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4');  // r1 节点，仍为 0x02D14D86BCb0B63CDef4f2105B7D2E3e3D2a727B

const node = await ethers.getContractAt('SyncEngineV3', NODE);
await node.upgradeToAndCall.staticCall(V3, '0x', { from: SAFE });       // 应 revert Unauthorized（owner 也不能直接升级）
await node.upgradeToAndCall.staticCall(V3, '0x', { from: DEPLOYER });   // 应 revert Unauthorized
await node.upgradeToAndCall.staticCall(V3, '0x', { from: FACTORY });    // 不 revert：只有 Factory 能升级（eth_call，不改状态）

const f = await ethers.getContractAt('SyncNodeFactory', FACTORY);
await f.hasRole(await f.ADMIN_ROLE(), DEPLOYER);      // false
await f.hasRole(await f.UPGRADER_ROLE(), DEPLOYER);   // false
await node.ops();                                      // 运营地址 0x428F…731b
await node.owner();                                    // Safe
```

r1 治理拓扑应仍为全部通过（另开窗口，不带 r2 会话变量）：

```powershell
npm.cmd run governance:validate -- --config governance/sepolia.json
```

## 11. 记录表（边做边填，完成后交回整理成部署记录）

| 项 | 值 |
| --- | --- |
| 源码 commit | `02bad025fb72e64e3ba554506293da783eb98883` |
| 部署账户 | `0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7` |
| 新 Timelock（地址 / 交易 / 区块） | `0xFa0C9eC6D3C6cc4222c179608c0592f80C3765D0` / `0xae4f6e7469c755a1f7e254f58d4d842db6a97ed8d473c1e9f2c00c8e922b2220` / 11875921 |
| EmptyLogic | `0x14A98D19309040E2D372E3DD239681437EF18d71`（`0x2b0491fc9e47defa39e88c95bf554c7455460202240d96bb94f8b5a74b800bdd`，11876007） |
| SyncNodeFactory | `0x7c2b3100CF7443D2AaFC6A1C798Cbe5FEBE99fC7`（`0x3dfffaa4a82c80da53a5cb7dd9de3d95c6ce607e76922586114aa2cfc0b60b3d`，11876012） |
| DataNode | `0x9Af3329F49Cf28852fa577b121D6aE03BFeDeeE2`（`0xac1e74d346f6646d058e81f68b70f90e66f587c08f35ec92703463b09f6768ce`，11876018；批准 v1 `0xcb922826f3b4636274f9ef30e2bf954f0dcf17d45854597034b04a340e8197b4`，设为模板 `0xbda4c7d052490f152c5139bfb9368d9f730cf5bfdd35b821eb76d27389347fd0`） |
| SyncEngineV2 | `0x8359751CBAdcB7F3b37c498f80A589d5dc929E3c`（`0xe88fe2ed7d20562f24d37082b3e203aba1bf9f4b08b3e3bdb8c242549b6d8b2f`，11876033；批准 v2 `0x330280e9a6bd52bf67e5fc1a0107ebb9e971cc9f0f0b27ee833ef95f7256e4c9`） |
| SyncEngineV3 | `0xc64C28e475b1F93bfa0da02e48Fd8183B72441a3`（`0x955c894cc3222648bd321113ffc374f8d337ef95a9592835764bc5ccf0734e21`，11876065；经 g2 批准 v3） |
| g1 预测节点地址 / 实际节点地址 | `0x352eBf5c46F51f2CC95aB4CA3b47eDFd08ceeEA5` / 同左（CREATE2 一致） |
| 各笔 Safe schedule 交易（g1–g6、node-set-ops） | g1 `0x1455903709868fb55905814313e40d3479bfd8fc582dd611f39128b3814036f3`；g2 `0x0f9cea6f66ffd74bf1a00c124e8b2ee76683669e813e7d9080407b8396c088ed`；node-set-ops `0x35f9004fcd9c38dbdc44bc126f8b02f6013e22bd51193de235c6c3cd183269e0`；g3 `0x829e97591285bd84f14fa2b8412249b15b025e91792d30b1686fc4468ef61648`；g4 `0x65ff1cec4eb378333c895cba7eb08d39275d6571b265626357782ef06470a8b6`（Safe 页面由 owner 执行，经 MetaMask 7702 包装）；g5 `0x16ffa540c083c03594722f409a474e231ac042a4421d75b0c3a73d1fbd351449`；g6 `0xf4e0b578df5aba366a2d490bcfb88c535bb152a1bfc2169b7acde7edcb6dbe9f`。其余由部署账户提交 `execTransaction` |
| 各笔 execute 交易（g1–g6） | g1 `0x4547fe57298642385b1129b7b3a2ec9b07df22c1704332e135c52df418fc4fa1`；g2 `0x904613ca7e26df31e5f45ea6a5689d0265887892307e7555bfb80fbaeb089f91`；g3 `0x9cb07412cfd1066c6f783327e864e40c749c6aa0ad8167d79ed4e372c7b0a24b`；g4 `0x6cf7e66deb4d86830edd45b9f33283d4478aeae72fbe0fafbe61b2a0f168a18e`；g5 `0xa5bdbeb092ffc6f9bf7aef9c648429f90c6dc82dcc81e5e9faf9b6fa35effa5e`；g6 `0x83dc0b69211e18d790c78fde39737ca36ce7eb6f852a989c71ad139b3791e75a` |
| handoff grant / renounce 交易 | grant：Timelock 角色 `0x9acc37a502484ff6bf5d3c079a355f43f6efe87483f138a184e1a6331c2296df`、`0xf9a88474cafb83ad1a0574428af85e709384d71ef3b42bce4b1052e96301c90c`、`0xb5a7aa91b5b4461026ea1516a6f5b9f38053efaabeb7f7682bef8837df40268a`、`0xe36b41f1693b6932318d2cb11b924ebdbb1809579aa3204d23e1a30ca31236c1`；Factory 角色 `0x2e84b4100ea579da85499c8ea35731f83bede3e325f492d38059c24e55851e6b`、`0x90774e5c1fd0e754f45995ade93430ce85dd520236f2910f43e3dcab1347b6c6`、`0xfc37aa3aeccb3b7ccff9ad47c3331c1d46c9d2e38dbf3caa3a6915f661771844`。renounce：`0x339d42c8916d4a5e9e867e7d09b5677bdbd6642c28c08ddc325668e1863c7468`、`0x8bf329c7100b0895d90bde35eae536090aeb2cded3c15a7bcb656b6f440fa071`、`0xba2c529eef7cbd575554b5b630b3af8f43baea7c54a7324cdd51ff0f383ea9d3`、`0xe8fc7db3cd7543757e713a120502ac3a84ce0563d45e3c821cfa9a4622086fb4` |
| 验收输出（validate / node:verify / readiness / audit） | `governance:validate`（r2）topologyReady / renunciationComplete 均为 true，全部检查通过；r1 `governance/sepolia.json` 仍全部通过。`node:verify` 1/1（fleet，实现 = 有效目标 V3，初始化版本 3）。`validate-deployment-evidence` valid。`ops:readiness` 19 通过 / 1 警告（`node_upgrade_override`）/ 0 失败。`audit:sepolia` 全部合约已验证，节点 Proxy 源码验证并关联 V3（CREATE2 反推 owner = Safe、nonce 0、初始实现 DataNode） |
| 第二个节点：预测地址 / 实际地址 | `0x2f2a702c6CfFFB20262CE82f6cBB6deEE95cFA38` / 同左（CREATE2 一致，owner = Safe，`spenderNonces(Safe)` 1 → 2）。V3 已在 g2 批准，不需要再排 g2 |
| 第二个节点：Safe schedule 交易（nonce 14–19，均由部署账户提交 `execTransaction`） | create-spender `0xd29c17a66931b5d7f2867b143934bfdc72e60190918ffe694cd7baadb251d1e2`（11877439）；set-ops `0xded5fddf5f1eaabecb66919e311e1ae54b1351b0776da663ccd960db62657b5d`（11877513，Safe 直接调用节点，不经 Timelock）；g3 `0x2bd28f505b91a783d2dc3b7296bf7dc4f7cdf068a9a9e5028ff21ed13f59e288`（11877553）；g4 `0xa541b0d7929d8ccb6547f3f28917402b0d2d529b38927425668d65136928fdab`（11877571）；g5 `0xcbe5621d95e56dccc3b84fc36f6eb129c3b256be742576bacab3e67a8fc7d29c`（11877590）；g6 `0xd50eab503504c3421abb1ff0f5af600c4e3e5ff57679aac9386d8c38c2eb75e9`（11877603） |
| 第二个节点：execute 交易 | create-spender `0x6ee924d7779c041bf53b45f5504ed711f0b950dca08a285871bff9527e1f01ea`（11877493）；g3 `0x0da085231d3046765b4e5cac8708eba28574138fbd876a8d7f8d4338ccd87f94`（11877626）；g4 `0x53743f820e94472792295a32e4db7ca789d400a9d4b5dfcbb3e875833977ce56`（11877634）；g5 `0x858acc5d12e09cf2fe66d6b2cc49ee675ee861bd47988955dce26d2131d80499`（11877647）；g6 `0x1f816ff2308c1502efcdd3063e7b143e942f2182ebd12e80e02ce6359c31f0ef`（11877656） |
| 第二个节点：验收输出 | 链上实现槽 = V3、初始化版本 3、owner = Safe、ops = 运营地址、升级目标钉在 V3。`node:verify` 2/2（两个节点均 fleet，实现 = 有效目标 V3）。`validate-deployment-evidence` valid。`ops:readiness` 24 通过 / 2 警告（两个节点各一条 `node_upgrade_override`）/ 0 失败。`audit:sepolia` 第二个节点 Proxy 源码验证并关联 V3（CREATE2 反推 owner = Safe、nonce 1、初始实现 DataNode）；首次运行因 Etherscan TLS 断线失败，重跑通过。运营地址下 `getOpsSpenders` = [节点 1, 节点 2]，`latestSpenderByOps` 指向节点 2 |
| 备注 | 失败交易：`0xd9df849f4199a0da90cf467a73e824ab449c05d09f9ce0efacaeadaa1469f5ef`（MetaMask 经 DelegationManager `redeemDelegations` 包装提交，链上 revert）、`0xd7a06f6bcd5b34ce7b69ee63ec023a7a20e06e3ea9f1e29d3456f5c31e143bbf`（node-set-ops gas 上限 40 万不足，实际约 52 万），均未改变状态。`0xc71acC6b8cd2b43B16bfe9A6f6bF5aC06e4F22fF`（`0x192f2d52b8fbc2c9d82d0b2799c890070e632ecdbaa69394e81a7e70e5317da4`）是首次 `init:sepolia` 留下的 EmptyLogic：当时 `MAX_FEE_PER_GAS_GWEI=10` 下 Factory 估算超出余额可覆盖的 gas，交易未发出，随后带 `ALLOW_REDEPLOY` 以 3 gwei 重跑。该合约无人引用 |

本地产物（均被 gitignore）：`results/governance/sepolia-r2-timelock.json`、
`results/implementations/`、`deployments/sepolia-deployment.json`、`deployments/v3/11155111.json`、`deployments/archive/`。
`governance/sepolia-r2.json` 受 git 跟踪，完成后提交。两个节点的排期文件 `results/governance/r2-*.json`
（第一个节点 `r2-g1…g6`、`r2-node-set-ops`；第二个节点 `r2-n2-*`）用 `git add -f` 提交留档（不含密钥，只有地址、calldata 和操作 ID）。

## 12. 常见失败与处理

| 现象 | 原因 / 处理 |
| --- | --- |
| `Next deployment address … does not match precommitted Timelock` | sync 后部署账户发过交易。重跑 §3 的 sync，更新 `$env:TIMELOCK_ADDRESS` |
| `当前 maxFeePerGas 超过配置的安全上限` / `exceeds MAX_FEE_PER_GAS_GWEI cap` | 网络费用暂时偏高。等一会儿，或小幅提高上限（同时保证 `余额 / 上限` > 2,400 万 gas） |
| `contract creation code storage out of gas` | `MAX_FEE_PER_GAS_GWEI` 相对余额过高，`余额 / 上限` 估不出 Factory 的约 2,400 万 gas。降低上限（如 `3`）或充值，带 `ALLOW_REDEPLOY` 重跑 |
| `init:sepolia` 中途失败 | 记录在最后才写，r1 记录仍在。已上链的半套合约无人引用、可忽略；带 `ALLOW_REDEPLOY` 重跑 |
| `safe:prepare` 报 `Predecessor … is not scheduled` | 上一笔的 schedule 还没被 Safe 执行 |
| `Operation is not ready; Ns remaining` | 未满 600 秒 |
| `拒绝执行：createSpender(…) 排期时预测地址是 …` | 排期后模板被换或该 owner 先建了节点，已告知的地址失效。Safe 里 cancel（`governance:safe-builder -- --kind cancel --operation <file>`），重新 `safe:prepare` |
| Safe 队列出现重复交易 | 第二个签名人又点了 Send Batch。见 [`sepolia-deployment-record.md` §6.6](sepolia-deployment-record.md#66-safe-队列出现重复交易) |
| `governance:execute` 拒绝：降级 / initializer 不匹配 | 前置操作没按顺序执行，或链上状态与排期时不同。不要设 `ALLOW_DOWNGRADE`，先查清原因 |

## 13. 收尾

```powershell
Remove-Item Env:PUBLIC_NETWORK_CONFIRM, Env:ALLOW_REDEPLOY, Env:HANDOFF_STAGE, Env:ALLOW_DEPLOYER_RENOUNCE, Env:IMPLEMENTATION -ErrorAction SilentlyContinue
```

关闭这个窗口即可清掉全部 r2 会话变量。之后 r2 的日常操作照
[`sepolia-deployment-record.md` §7](sepolia-deployment-record.md#7-移交后的标准操作流程) 执行，`GOVERNANCE_CONFIG` 指向
`governance/sepolia-r2.json`。

## 附：本次为 r2 补的工具

| 文件 | 内容 |
| --- | --- |
| `scripts/deploy-implementation.ts`、`scripts/ops/implementation-deployment.ts`、`package.json`（`impl:deploy:*`） | 只部署 SyncEngineV2 / V3 实现、不碰 Factory；公网需 `PUBLIC_NETWORK_CONFIRM`、确认数与费用上限；核对代际与 Permit2；证据文件已存在时发送前拒绝 |
| `scripts/ops/node-records.ts`、`scripts/governance/execute-operation.ts` | 治理执行 `createSpender` 后把节点写入本地部署记录（仅当记录属于同一 Factory），否则 `node:verify` / `ops:readiness` / `audit` 看不到治理建的节点 |
| `scripts/ops/proxy-constructor-args.ts`、`scripts/lib/explorer-verify.ts` | 节点 Proxy 源码验证的构造参数：CREATE2 Factory 按地址反推创建时的 owner / 模板（节点升级、改 ops 后旧做法会提交错误参数）；旧 CREATE Factory（r1）行为不变 |
| `test/implementation-deployment.test.ts`、`test/node-records.test.ts`、`test/proxy-constructor-args.test.ts` | 20 个用例 |
