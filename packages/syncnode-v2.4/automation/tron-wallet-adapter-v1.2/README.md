# SyncNode TRON Wallet Adapter — Zod Compatibility & Release Hardening v1.2

这是独立的 TRON 钱包连接和公开账户查询页面。它使用 TRON 官方 Abstract Adapter、各钱包专用适配器、React Hooks、React UI 及 TronWeb。Vue 组件保留为上游研究资料。

## 运行

```powershell
npm ci
npm test
npm run build
npm start
```

默认入口 `http://127.0.0.1:8838`。页面固定以 `<base href="/tron/">` 加载资源，服务器同时接受带和不带 `/tron` 前缀的路径，因此本机根地址与 Tailscale Funnel 子路径 `https://syncnode.tail99c1b6.ts.net:8443/tron`（转发到 `http://127.0.0.1:8838`，Funnel 会去掉 `/tron` 前缀，且对 `/tron` 与 `/tron/` 转发相同的路径）都能使用。关闭公网入口：`tailscale funnel --https=8443 --set-path=/tron off`。构建需要 Node.js 22.23.4+ 或 24.22.1+，以包清单中的版本范围为准。WalletConnect 默认启用，项目 ID 依次取 `SYNCNODE_TRON_WC_PROJECT_ID`、`SYNCNODE_WALLETCONNECT_PROJECT_ID`、`WALLETCONNECT_PROJECT_ID`，都未设置时使用 monorepo 共用的 `398a2bac5ff40183817ea231d03b79ca`（与 `.env.defaults` 一致）。把选中的变量设为空字符串可关闭 WalletConnect。启动日志会打印 WalletConnect 状态及来源。跨设备验收需要可访问的 HTTPS 入口和 Reown 项目允许的来源。Ledger 入口取决于浏览器 WebHID 支持。真机和硬件能力以实际设备测试为准。

可以用 `docker build -t syncnode-tron-adapter:1.2.0 .` 构建独立镜像。运行时通过 `docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1:8838:8838 syncnode-tron-adapter:1.2.0` 绑定本机。

## 上游和安全边界

- 源码参考固定在 [TRON Wallet Adapter 上游提交 7bd27af](https://github.com/tronweb3/tronwallet-adapter/tree/7bd27af717e07b8981a4f4976f419afb3ab4d646)。安装使用 `package.json` 的精确发布版本及 `package-lock.json` 的完整性摘要。
- Mainnet 为默认选择。网络切换时重新建立官方适配器状态，账户读取前核对钱包报告的 Chain ID 和 RPC 创世块。未报告网络的适配器可以显示连接地址，公开资产读取保留待核验状态。
- 页面读取公开 TRX 余额和账户激活状态，并提供单笔 TRX 转账（Mainnet 与 Nile）。转账完全在浏览器内完成，服务器不提供任何签名、权限或广播接口（`POST` 一律 405）：
  - 账户与钱包网络核对通过、账户已激活后才能提交；签名前再次核对钱包报告的网络。Mainnet 须勾选真实资金确认，发送后自动取消勾选。
  - 收款地址须为有效 TRON 地址且不是当前账户；金额须大于 0、最多 6 位小数、不超过当前余额（带宽或激活费用不足时由节点拒绝并显示原因）。
  - TronWeb 以所选网络最新区块为引用在本地生成交易。交给钱包前用 `txCheck` 把交易字段绑定到 `raw_data_hex`，并逐项核对：只有一笔 `TransferContract`，付款账户、收款地址、金额与输入一致。
  - 签名由已连接钱包的持有人确认，页面不接触私钥。钱包返回的 `txID` 与 `raw_data_hex` 必须和待签交易一致，广播的是页面核对过的交易加上钱包签名。持有人拒绝或钱包返回不一致的交易时不会广播。
  - 广播请求没有收到响应时，页面显示交易哈希并提示先在区块浏览器核对，避免重复发送。广播成功后轮询上链结果（最多约 60 秒），组件卸载时停止轮询。
  - 不支持 TRC20、多签、权限变更或任意合约调用。
- 连接记录只保存在页面内存，网络切换时清除。诊断不保留原始钱包错误、配对链接、凭据或签名内容。
- 当前为独立加固候选。v1.0 的原始审计含 24 条高危包记录，共关联 44 条去重公告，其中 20 条为高危。v1.1 只替换 Axios 1.x 和 ws 8.x，在同一主版本内固定为 1.22.0 和 8.23.1。WalletConnect 依赖树中的 ws 7.x 保持原版本。
- v1.1 生产锁文件审计剩余 10 条高危包记录，均传播自 [Zod 公告](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)。路径经过官方 WalletConnect 适配器、Reown AppKit Wallet 和 Zod 3.22.4。升级 Zod 主版本需单独完成接口及真机会话兼容性验证。公网发布维持 `BLOCKED`。
- 本轮浏览器验收使用虚拟 TronLink 账户和合成 RPC。该证据涵盖目录首位、连接批准与拒绝、TRX 转账（余额不足拦截、Mainnet 确认门槛、持有人拒绝签名、钱包返回篡改交易、批准后广播与上链确认）、断开清除、网络隔离及服务器写入路由阻断。真实链上转账、Ledger、真实 WalletConnect 配对及各平台钱包兼容性待验收。

[TRON Developer Hub](https://developers.tron.network/docs/tronwallet-adapter) · [官方适配器 API](https://walletadapter.org/docs/api-reference/adapter.html)

## v1.2 Zod compatibility

The npm override applies only to the Zod dependency of AppKit Wallet. Coinbase retains its original Zod requirement. The build verifies the official AppKit Wallet schema fingerprint and applies a compatibility adjustment to the optional params on wallet_getAssets and wallet_revokePermissions. If the upstream file or installed Zod version changes, review the adapter before building again.

Compare against an installed v1.1 tree with:

```text
node test/schema-compatibility.mjs path/to/v1.1/node_modules/@reown/appkit-wallet/dist/esm/src/W3mFrameSchema.js
```

This checks acceptance and successful output for synthetic inputs. Run the browser check with Playwright available separately. Public release remains blocked pending native Docker build, device acceptance and independent security review.
