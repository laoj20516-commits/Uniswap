# SyncNode Universal Wallet Discovery & Compatibility

独立的钱包发现与兼容模块，服务 SyncNode R5.48 + V2.5。

它只报告当前页面能公开观察到的 Provider、网络标识和会话状态。它不绕过 iOS 限制读取已安装应用，不读取私钥、助记词或钱包私有数据库，也不把连接成功写成交易授权。

## 已实现

- 平台与浏览器启发式识别
- 公开钱包目录，目录项默认 `installed: false`
- 复用现有 `/workflow/wallet-discovery.mjs` 的 TIP-6963 发现
- 链标识：Mainnet / Nile / Shasta
- 会话与同意状态分离
- 独立模拟 Provider 与模拟钱包
- 脱敏验收报告

## 未验收

iPhone Safari、WKWebView、Android、Windows、macOS 真机，以及生产发布，均为 `PENDING` 或 `BLOCKED`。模拟测试通过不等于生产可用。

## 测试

```bash
npm test --prefix packages/syncnode-universal-wallet
```

页面：由 V2.5 提供 `/workflow/universal-wallet.html`。
