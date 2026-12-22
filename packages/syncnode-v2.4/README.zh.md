# SyncNode V4.1 RC2 · 波场统一钱包

RC2 运行在现有 SyncNode V2.5 HTTPS 服务。桌面入口为 `/workflow/tron-wallet.html`，V2.5 首页也提供入口。已配置工作流地址的 V2.4 设备中继可通过 `/pwa/tron-wallet` 带用户进入桌面页面。

## Windows 部署

1. 保留完整 monorepo 和现有 V2.4/V2.5 配置。RC2 使用 `packages/syncnode-v2.4`、`packages/sync-node-tron` 及现有工作流依赖。测试使用 Node.js 22.13.1。部署前停止 SyncNode 服务，避免更新期间混用两个版本。
2. 解压 RC2 ZIP，进入解压后的目录。对需要安装到的 V2.4 包先执行校验，再安装。默认路径为 `D:\my-uniswap-interface-main\packages\syncnode-v2.4`。

   ```powershell
   .\install.ps1 -TargetPackage 'D:\my-uniswap-interface-main\packages\syncnode-v2.4' -WhatIf
   .\install.ps1 -TargetPackage 'D:\my-uniswap-interface-main\packages\syncnode-v2.4'
   ```

3. 在目标包通过现有 `npm.cmd run stack:start` 启动两项服务。也可以沿用服务管理器分别启动 `npm.cmd start` 和 `npm.cmd run workflow:v25`。安装包保留现有依赖和锁文件。首次安装依赖时，按 monorepo 原流程安装两个包的依赖。
4. 为生产域名设置 `SYNCNODE_WALLETCONNECT_PROJECT_ID`，并在 Reown 项目中允许实际使用的 HTTPS 来源。浏览器访问地址应与 V2.5 配置的 `origin` 一致。Mainnet RPC 可设置 `SYNCNODE_TRONGRID_API_KEY`。Nile 复用现有 `NILE_FULL_HOST` / `NILE_URL` 配置。若使用自建 Nile 节点，历史记录需要该节点或网关提供 TronGrid V1 查询接口。
5. 若分别启动两项服务且需要共享会话证据，将两项服务的 `SYNCNODE_WALLET_SESSION_DB` 指向同一个私有 SQLite 文件。现有 Windows 启动脚本已有此配置。V2.4 通过现有管理员接口读取已验证的 Owner 会话记录。界面中的配置状态反映本地配置，跨服务可用性以实际部署为准。

## 在桌面连接和使用

- 默认网络为 Nile，可切换 Mainnet。选择首项 TronLink 或其他兼容 TRON 的 WalletConnect 钱包。点「生成连接二维码」，使用手机钱包扫描。也可用「复制连接链接」取得 `wc:` URI。
- 手机批准所选网络和账户后会自动进入桌面嵌入式钱包。同一标签页刷新时可以恢复扫码或已批准的会话。会话和未决交易的内存状态随 V2.5 进程重启失效。主动断开、会话失效或账户权限被撤销后需重新连接或签名。
- 余额显示真实 TRX 与对应网络的 USDT 合约余额。Nile 为测试币。两组近期已确认记录和账户权限有各自的状态，接口失败会显示不可用。
- 填写收款地址、金额和资产，核对网络、金额、地址、交易 ID 及费用上限。点「请求签名并校验」时，手机逐笔核对。服务端比对签名后交易、现有链上 Owner 权重和阈值。多签钱包仍须满足链上完整阈值，当前界面没有多签收集流程。
- Nile 可通过「签名并进入 V2.5 Owner 工作流」签署一次性登录挑战。V2.5 继续使用已有 DeviceApproval、KeyVault、委托计划和撤销流程。普通钱包连接、读资产和逐笔手机签名独立于 Owner KeyVault。Mainnet 钱包仅使用本页的钱包能力。V2.5 既有工作流如需额外的手机交易签名，继续从原工作流专用入口连接其钱包提供器。
- 审计写入 V2.5 私有数据目录 `tron-wallet-rc2-audit.jsonl`，包含交易草稿、签名校验、广播尝试及固化回执。含钱包地址和交易 ID，请沿用工作流数据目录的访问权限。

## 广播和回执

广播默认关闭。Nile 广播要求现有 `V25_ALLOW_BROADCAST=true` 及其 R5.2 生产启动条件，还要设置 `SYNCNODE_RC2_BROADCAST=1`。Mainnet 另需 `SYNCNODE_RC2_MAINNET_BROADCAST=1`。每笔均需在桌面明确选择广播并用手机确认签名。RC2 广播只提交一次。断线或结果不明时，请用原交易 ID 核对。节点接受以后仍须等待固化区块和执行结果。USDT 还要核对准确的 Transfer 事件。

## 回滚

停止服务。在解压目录运行 `rollback.ps1`，目标和自定义备份目录要与安装时一致。脚本会校验备份与现有文件，遇到后续修改会停止，以免覆盖。回滚只影响本次源码覆盖层，保留已有钱包数据和审计。完成后以原方式启动服务。

```powershell
.\rollback.ps1 -TargetPackage 'D:\my-uniswap-interface-main\packages\syncnode-v2.4' -WhatIf
.\rollback.ps1 -TargetPackage 'D:\my-uniswap-interface-main\packages\syncnode-v2.4'
```

## 验收

详见 `TEST-REPORT.md`。实际手机扫描、签名、Nile 广播、固化回执以及目标生产部署的 V2.4 ↔ V2.5 真机联调均需要独立留证。公开接口依据见 [TRON 资产与交易查询](https://developers.tron.network/docs/exchangewallet-integrate-with-the-tron-network) 和 [TRON 交易签名校验](https://developers.tron.network/docs/transaction-signature-validation)。
