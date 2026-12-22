# SyncNode 统一数据目录（secrets / ledger / KeyVault）

**可以、也应该**把原先散落的 `SyncNodeV24` + `SyncNodeV25` 收成一个专用根目录。  
**不要**放进 Git 包内；默认在用户私有 LocalAppData。

## 默认布局

```text
%LOCALAPPDATA%\SyncNode\          ← SYNCNODE_HOME（可覆盖）
  home.json
  v24\
    data\state.json               ← 原 SyncNodeV24\data
    secrets\relay-admin-token.txt ← 原 SyncNodeV24\secrets
  v25\
    v25.local.json
    ledger\                       ← workflow sqlite
    owner-key-vault\
    secrets\owner-vault-server.key
    signer\
    OWNER_A_DROP\
```

覆盖：

```powershell
$env:SYNCNODE_HOME = 'D:\SyncNodeData'   # 必须是仓库外绝对路径
npm run data:init
```

## 命令（package.json）

```powershell
Set-Location D:\my-uniswap-interface-main\packages\syncnode-v2.4
npm run data:docs
npm run data:status              # 看 UNIFIED 还是 LEGACY
npm run data:init                # 创建 SyncNode\，旧目录 junction 进 v24、v25（默认不复制）
npm run data:init -- --copy      # 物理复制（谨慎）

# 数据就绪后继续启动栈：
npm run tools:install
npm run stack:restart
npm run stack:status
```

完整启动顺序见 [R5.37-STACK-START.zh.md](../automation/r535/docs/R5.37-STACK-START.zh.md)。

`data:init` 默认对已有 `%LOCALAPPDATA%\SyncNodeV24` / `SyncNodeV25` 做 **目录联接（junction）**，现有 KeyVault / ledger / token **原路径文件继续有效**，同时新脚本统一走 `SyncNode\v24|v25\...`。

## 与 tools 的分工

| 目录 | 内容 |
| --- | --- |
| `packages/syncnode-v2.4/tools` | CLI 工具链（wallet-cli / tronlink） |
| `%LOCALAPPDATA%\SyncNode` | 运行时 secrets / ledger / KeyVault / 配置 |

栈启动（`npm run stack:restart`）会优先读统一 home；未 `data:init` 时仍回退旧 `SyncNodeV24` / `SyncNodeV25`。  
若 shell 里仍残留指向 `SyncNodeV25\v25.local.json` 的 `V25_CONFIG`，`start-stack-windows.ps1` 会在 UNIFIED 模式下改写为 `SyncNode\v25\v25.local.json`（自定义非 legacy 路径保留）。
