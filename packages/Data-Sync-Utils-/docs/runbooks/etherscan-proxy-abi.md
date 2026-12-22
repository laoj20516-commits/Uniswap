# Etherscan：按实现合约验证节点代理 ABI

> 目标：节点对外地址是 **ERC1967Proxy**。若浏览器只挂 Proxy ABI，交易会显示 `ERC1967Proxy#<unrecognized-selector>`。  
> 验证 **实现合约**（`SyncEngineV2` / `DataNode` / `EmptyLogic`）并在浏览器上 **关联 Proxy ↔ Implementation** 后，才会出现 `sync` / `setOps` 等函数名。  
> 这与 `yarn node:verify:*`（链上状态检查）不是同一件事。

## 推荐入口

公共链 **一键**（实现源码 + 已知节点 Proxy↔Impl）：

```powershell
yarn audit:sepolia
```

等价于跑 `scripts/lib/explorer-verify.ts`，且 `linkMode=auto`：有 `PROXY_ADDRESS` 则只关联该地址，否则关联 deployment / manifest 里全部已知节点。

## Sepolia 已验证（2026-10-03）

完整部署上下文见 [`sepolia-deployment-record.md` §3](sepolia-deployment-record.md#3-合约地址)。浏览器打开 `#code`；节点 Proxy 用 **Read/Write as Proxy** 才能看到 `sync` / `setOps`。

| 合约 | Etherscan |
| --- | --- |
| SyncNodeFactory | [0x1447…0469](https://sepolia.etherscan.io/address/0x1447978Ea4352B07dfeA295AF874442bb4c20469#code) |
| EmptyLogic | [0x02BC…0F49](https://sepolia.etherscan.io/address/0x02BCeC55881Fc3e749c32B18f2B9C4F410Fe0F49#code) |
| SyncEngineV2 | [0x02D1…727B](https://sepolia.etherscan.io/address/0x02D14D86BCb0B63CDef4f2105B7D2E3e3D2a727B#code) |
| DataNode | [0xadf7…2F8C](https://sepolia.etherscan.io/address/0xadf7376D72010B8d70d4E1Cd45830c381B312F8C#code) |
| 节点 Proxy（已关联 SyncEngineV2） | [0x695f…52C4](https://sepolia.etherscan.io/address/0x695f63A7451FB5Fd2dC680Fe0501d430d84552C4#code) |

仅实现、不关联节点：

```powershell
$env:LINK_PROXIES="none"
yarn audit:sepolia
```

## 前提

| 项 | 说明 |
| --- | --- |
| `ETHERSCAN_API_KEY` | Etherscan API v2 key |
| 插件版本 | `@nomicfoundation/hardhat-verify` ≥ 2.0.14、`@openzeppelin/hardhat-upgrades` ≥ 3.9.1（更早版本走已停用的 V1 API 或缺 `chainid`，见 [`sepolia-deployment-record.md` §6.8](sepolia-deployment-record.md#68-etherscan-源码验证v1-api-已停用)） |
| `deployments/sepolia-deployment.json` | 或 mainnet 对应文件 |
| `deployments/v3/11155111.json`（推荐） | 含 `evidence.contracts.*.constructorArguments`，Factory 验证更稳 |
| 已 `yarn build` / 本地可 compile | Hardhat verify 需要匹配的编译产物 |

## 其它命令

只跑 explorer CLI（默认 **opt-in**：须显式 `PROXY_ADDRESS` 或 `VERIFY_SPENDERS=true`）：

```powershell
yarn verify:explorer:sepolia

$env:PROXY_ADDRESS="0xYourNodeProxy"
yarn verify:explorer:sepolia

$env:VERIFY_SPENDERS="true"
yarn verify:explorer:sepolia
```

若 Proxy 源码已在浏览器上验证过，只做 Proxy↔Impl 关联：

```powershell
$env:PROXY_ADDRESS="0xYourNodeProxy"
$env:SKIP_PROXY_SOURCE_VERIFY="true"
yarn verify:explorer:sepolia
```

Timelock-only 部署后 `admins[0]` 可能已不是 Factory **构造函数**里的 admin。优先用 manifest evidence；否则可显式覆盖：

```powershell
$env:FACTORY_CTOR_ADMIN="0xConstructorAdmin"
$env:FACTORY_CTOR_UPGRADER="0xConstructorUpgrader"
yarn audit:sepolia
```

Mainnet：`yarn audit`（`--network mainnet` 时同样走 auto-link）或 `yarn verify:explorer:mainnet`。

## 脚本实际做了什么

1. 验证 `EmptyLogic`、`SyncEngineV2(address(0))`、（若有）`DataNode(address(0))`
2. 用 **部署时**构造参数验证 `SyncNodeFactory`（种子实现是 EmptyLogic，不是当前模板）
3. 对节点地址：按 `proxyToOps` 重建 `initialize(owner, factory)`，验证 OZ `ERC1967Proxy(impl, initData)`
4. 调用 Etherscan `verifyproxycontract` + `checkproxyverification`，把 Proxy 页面挂上 **当前实现槽** 的 ABI

## 浏览器上手动兜底

若 API 关联失败但源码已验证：

1. 打开节点 **代理地址** → Contract
2. More options → **Is this a proxy?** / Verify as proxy
3. 确认 Implementation = ERC-1967 槽位地址（应等于当前 `SyncEngineV2` 或 `DataNode`）
4. 成功后出现 **Read as Proxy / Write as Proxy**，函数名来自实现合约

## 与其它脚本的关系

| 脚本 | 用途 |
| --- | --- |
| `yarn audit:sepolia` → `scripts/verify.ts` | **主路径**：实现 + Factory + **自动** Proxy↔Impl（`linkMode=auto`） |
| `yarn verify:explorer:*` → `scripts/verify-explorer.ts` | 同实现库；默认 opt-in 节点关联 |
| `yarn node:verify:sepolia` | 链上节点健康/配置检查，不上传源码 |
| `yarn verify:lifecycle` | 本地生命周期门禁，不是 Etherscan |

## 注意

- 升级实现后，若浏览器仍显示旧 ABI，再跑一次 `yarn audit:sepolia`（或 `PROXY_ADDRESS=...`）。
- `ERC1967Proxy#<unrecognized-selector>` **仅影响浏览器展示**；交易若已成功，不代表逻辑失败。
- 节点很多时 auto-link 可能触达 Etherscan 限流；可改用 `PROXY_ADDRESS` 逐个关联。
