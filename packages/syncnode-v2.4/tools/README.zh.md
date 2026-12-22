# SyncNode V2.4 — 包内 tools（对齐 Data-Sync-Utils-/tools）

所有 **可执行工具链** 优先落在本目录，而不是散落在 `%LOCALAPPDATA%\SyncNodeV25\tools` 或 `D:\tools\...`。

```text
packages/syncnode-v2.4/
  tools/
    package.json          # wallet-cli / tronlink-cli 等
    node_modules/.bin/    # npm install 后生成（gitignore）
    resolve.mjs           # 统一解析入口
    bin/                  # 可选：手放二进制 / 文档
    .cache/               # 可选缓存（gitignore）
  node_modules/.bin/      # 包根 dependencies 回退
```

## 安装

```powershell
Set-Location D:\my-uniswap-interface-main\packages\syncnode-v2.4
# 推荐用上游 engines 要求的 Node（本机已有则自动选）：
#   D:\tools\node-v24.22.1-win-x64  或  SYNCNODE_NODE_DIR
npm run data:init          # 若尚未 UNIFIED
npm run tools:install
npm run tools:probe
npm run tools:audit        # 期望 high/critical=0；残留 low=elliptic(ethers v5/Ledger)
npm run stack:restart      # 日常拉起 :8443+:8785
```

完整启动顺序见 [R5.37-STACK-START.zh.md](../automation/r535/docs/R5.37-STACK-START.zh.md)。

## 上游对齐与安全钉（2026-11）

| 项 | 上游 | 本包处理 |
| --- | --- | --- |
| `@tron-walletcli/wallet-cli` | **4.16.0**（最新） | 钉死同版 |
| `@tronlink/tronlink-cli` | **1.0.1**（最新） | 钉死同版 |
| Node engines | `>=22.23.4 <23 \|\| >=24.22.1 <25 \|\| >=26.12.1` | `resolve`/`stack` 优先 `node-v24.22.1` |
| 嵌套 `axios`（tronweb/Ledger） | 上游仍可拉到 &lt;1.20 | `overrides.axios=1.21.1` |
| `tronweb` | 最新 **6.5.2** | `overrides.tronweb=6.5.2` |
| `ws` / `bn.js` / `uuid` / `stream-json` | 传递依赖旧钉 | overrides 到已修版本 |

**不要**对 `tools` 跑 `npm audit fix --force`（会拆 CLI）。残留 **low**（`elliptic` via ethers v5 / Ledger）上游无修，与 SignPort 主路径无关。

## 解析优先级

1. 环境变量覆盖：`V25_WALLET_CLI_BIN` / `V25_TRONLINK_CLI_BIN` / `SYNCNODE_NODE_DIR`  
2. `tools/node_modules/.bin/<cli>`  
3. 包根 `node_modules/.bin/<cli>`（`package.json` dependencies）  
4. `PATH`  
5. Node 回退：`SYNCNODE_NODE_DIR` → `tools/node` → `D:\tools\node-v22.13.1-win-x64` → `PATH`

## 不放进 tools 的东西

运行时数据统一到 **`%LOCALAPPDATA%\SyncNode`**（或 `SYNCNODE_HOME`）：

| 路径 | 内容 |
| --- | --- |
| `SyncNode\v24\data` / `secrets` | 设备账本与 ADMIN_TOKEN |
| `SyncNode\v25\v25.local.json` / `ledger` / `owner-key-vault` | 配置、ledger、KeyVault |
| `%USERPROFILE%\SyncNodeEvidence\*` | 出证目录 |

首次：`npm run data:init`（默认 junction 到旧 `SyncNodeV24`/`SyncNodeV25`）。见 [data-home/README.zh.md](../data-home/README.zh.md)。

## Appium

- **Mac 无线：** Mac 本机 Appium（`start-r537-mac-nav.sh`）  
- **Windows lab：** `stack:restart:appium` 使用本机 Node 下的 appium；可选把 Node 放到 `tools/node` 或设 `SYNCNODE_NODE_DIR`
