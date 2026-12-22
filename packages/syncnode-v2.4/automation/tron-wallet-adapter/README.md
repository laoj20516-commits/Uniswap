# SyncNode TRON Wallet Adapter — Upstream Integration v1.0

这是独立的 TRON 钱包连接和公开账户查询页面。它使用 TRON 官方 Abstract Adapter、各钱包专用适配器、React Hooks、React UI 及 TronWeb。Vue 组件保留为上游研究资料。

## 运行

```powershell
npm ci
npm test
npm run build
npm start
```

默认入口 `http://127.0.0.1:8838`。构建需要 Node.js 22.23.4+ 或 24.22.1+，以包清单中的版本范围为准。设置 `SYNCNODE_TRON_WC_PROJECT_ID` 可启用 WalletConnect。跨设备验收需要可访问的 HTTPS 入口和 Reown 项目允许的来源。Ledger 入口取决于浏览器 WebHID 支持。真机和硬件能力以实际设备测试为准。

可以用 `docker build -t syncnode-tron-adapter:1.0.0 .` 构建独立镜像。运行时通过 `docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1:8838:8838 syncnode-tron-adapter:1.0.0` 绑定本机。

## 上游和安全边界

- 源码参考固定在 [TRON Wallet Adapter 上游提交 7bd27af](https://github.com/tronweb3/tronwallet-adapter/tree/7bd27af717e07b8981a4f4976f419afb3ab4d646)。安装使用 `package.json` 的精确发布版本及 `package-lock.json` 的完整性摘要。
- Mainnet 为默认选择。网络切换时重新建立官方适配器状态，账户读取前核对钱包报告的 Chain ID 和 RPC 创世块。未报告网络的适配器可以显示连接地址，公开资产读取保留待核验状态。
- 页面只读取公开 TRX 余额和账户激活状态。WalletConnect SDK 可能在配对时声明协议签名方法，此应用的接口和页面均不调用签名、变更权限或交易广播。
- 连接记录只保存在页面内存，网络切换时清除。诊断不保留原始钱包错误、配对链接、凭据或签名内容。
- 当前为本地集成候选。生产依赖审计报告识别到 24 条高危依赖记录，其中包括由 Axios、ws 和 Zod 公告传播的记录。公开发布和真机能力标记须等待风险处置与实际设备验收。

[TRON Developer Hub](https://developers.tron.network/docs/tronwallet-adapter) · [官方适配器 API](https://walletadapter.org/docs/api-reference/adapter.html)
