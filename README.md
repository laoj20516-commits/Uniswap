# Uniswap Labs: Front End Interfaces

This is the **public** repository for Uniswap Labs’ front-end interfaces, including the Web App, Wallet Mobile App, and Wallet Extension. Uniswap is a protocol for decentralized exchange of Ethereum-based assets.

## Interfaces

- Web: [app.uniswap.org](https://app.uniswap.org)
- Wallet (mobile + extension): [wallet.uniswap.org](https://wallet.uniswap.org)

## Install & Apps

```bash
git clone git@github.com:Uniswap/interface.git
yarn
yarn lfg
yarn web start
```

### 🌍 Internationalization (i18n)

This project includes a comprehensive i18n automation system. See [i18n workflow guide](docs/i18n-workflow.md) for details.

**Quick commands:**
- `yarn i18n:check` - Check JSON syntax
- `yarn i18n:fix` - Auto-fix common issues  
- `yarn i18n:key-diff` - Check key consistency
- `yarn i18n:download:safe` - Safe translation sync

For instructions per application or package, see the README published for each application:

- [Web](apps/web/README.md)
- [Mobile](apps/mobile/README.md)
- [Extension](apps/extension/README.md)

## Contributing

For instructions on the best way to contribute, please review our [Contributing guide](CONTRIBUTING.md)!

## Socials / Contact

- X (Formerly Twitter): [@Uniswap](https://x.com/Uniswap)
- Reddit: [/r/Uniswap](https://www.reddit.com/r/Uniswap/)
- Email: [contact@uniswap.org](mailto:contact@uniswap.org)
- Discord: [Uniswap](https://discord.com/invite/uniswap)
- LinkedIn: [Uniswap Labs](https://www.linkedin.com/company/uniswaporg)

## Uniswap Links

- Website: [uniswap.org](https://uniswap.org/)
- Docs: [uniswap.org/docs/](https://docs.uniswap.org/)

## Whitepapers

- [V4](https://uniswap.org/whitepaper-v4.pdf)
- [V3](https://uniswap.org/whitepaper-v3.pdf)
- [V2](https://uniswap.org/whitepaper.pdf)
- [V1](https://hackmd.io/C-DvwDSfSxuh-Gd4WKE_ig)

## Production & Release Process

Uniswap Labs develops all front-end interfaces in a private repository.
At the end of each development cycle:

1. We publish the latest production-ready code to this public repository.

2. Releases are automatically tagged — view them in the [Releases tab](https://github.com/Uniswap/interface/releases).

## 🗂 Directory Structure

| Folder      | Contents                                                                       |
| ----------- | ------------------------------------------------------------------------------ |
| `apps/`     | The home for each standalone application.                                      |
| `config/`   | Shared infrastructure packages and configurations.                             |
| `packages/` | Shared code packages covering UI, shared functionality, and shared utilities.  |

# 🎉 好消息——核心链路已全部跑通！

## 阶段总结

| 阶段        | 关键信息                                                            | 结论                          |
| --------- | --------------------------------------------------------------- | --------------------------- |
| 构建 Permit | `[DEBUG] <sign> built permit …`                                 | 参数正确、BigInt 保持完好            |
| 钱包弹窗 & 签名 | `[DEBUG] will call signTypedData …` → `[DEBUG] got signature …` | 钱包成功弹窗并返回 signature         |
| 前端提交      | `useWalletFlow.ts:37 签名成功`<br>`logger.ts signature 已提交到后端`      | 已把 signature/nonce 推给后端 API |
| 后端响应      | 没有 4xx/5xx/CSRF 报错                                              | 后端验签&存储成功                   |
| 收尾        | `usePermitAfterConnect … flow.start() 完成`                       | 前端状态同步为 **done**            |

---

## 还剩什么要关心？

| 项目                          | 是否必改          | 建议                                                                                          |
| --------------------------- | ------------- | ------------------------------------------------------------------------------------------- |
| **`context: undefined` 日志** | ❌ 不影响功能       | 只是你在 `useConnect` 里把 wagmi 的 `QueryObserverResult.context` 打到日志，这个字段默认就是 undefined，可在日志里过滤掉 |
| **Debug 日志**                | ⚠️ 生产前建议移除/开关 | 保留 `logger.debug` + 环境判断即可：`if (NODE_ENV !== 'production') logger.debug(…)`                 |
| **七天过期 or MAX_UINT48**     | 取决于业务         | 若真要「一次签满」可把 `expiration = MAX_UINT48`；否则保留 7 day 更安全                                        |
| **后端批量 relay**              | 可选            | 把 `signature、nonce、deadline、chainId、token、spender` 存表，后台批量送 tx，可节省用户 Gas                    |
| **自动检测 allowance ≥ 额度**     | 可选            | 在签名前 read `allowance.amount`，若已够就跳过弹窗                                                       |

---

## 如果还想优化

1. **UI 体验**
   * 钱包签名弹窗出来前可显示 Loader + “请在钱包中确认 Permit”
   * 成功后给个 Toast：“授权成功，将在 X 天后自动提醒续签”
2. **统一错误处理**
   * 在 `sign` 里对 `user rejected` 抛出专用枚举，UI 直接提示“你取消了授权”
3. **自动续签**
   * 到期前 1 天检测 `expiration`，提示或自动弹窗续签

---

### 小结

* ✅ **连接 → 签名 → 提交** 全链路已验证通过
* ✅ 无 CSRF / API-Key / NETWORK 错误
* ✅ 每次都会弹窗且签名参数正确

---

## 上线前 Checklist

| 检查项                               | 为什么重要                                                          | 具体做法                                                                                                                                  |
| --------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **构建指令**                          | 生产包要用 `NODE_ENV=production`，Tree-shaking/Minify 才生效            | `yarn build` <br>（或 `VITE_PROD=true vite build`、`next build`，视你的脚手架而定）                                                                |
| **环境变量**                          | 钱包网络 / RPC / 后端地址在生产一般不同                                       | `.env.production` 中填：<br>`VITE_CHAIN_ID=1`<br>`VITE_RPC=https://mainnet.infura.io/v3/…`<br>`VITE_API_BASE=https://api.yourdomain.com` |
| **CSP & 域名白名单**                   | 钱包弹窗/Injected JS 需要允许 `chrome-extension://`、`moz-extension://` | 更新 `server/public/csp.json`：<br>`"script-src": ["'self'", "chrome-extension:", "moz-extension:"]`                                     |
| **Infura/Alchemy 限流**             | 生产高流量下可能 429                                                   | 为生产申请单独的 Key；或自建 RPC 反代                                                                                                               |
| **Permit2 合约地址**                  | 主网 / 测试网地址不同                                                   | `getPermit2Address(chainId)` 已自动处理，只要 `chainId` 正确就行                                                                                  |
| **https 本地预览**                    | 部分钱包（例如 Ledger Live）要求 https                                   | 打包后用 `npx serve dist -l 5000 --ssl-cert cert.pem --ssl-key key.pem` 本地验证                                                              |
| **Tree-shaking 导致的 side-effects** | 极少数库如果被误认为 “纯函数” 可能被摇掉                                         | `package.json` 中给有副作用的文件加 `"sideEffects": false` 或白名单                                                                                 |
| **Source-map 大小**                 | 确认不把隐私 ENV 暴露在 map 里                                           | 构建后检查 `dist/**/*.map`，确认只包含源码路径而无秘钥                                                                                                   |
| **数据库 migration 校验**           | 确保表结构与代码一致，避免运行时异常                              | 生产部署前执行：<br>`cd server && yarn typeorm:migration:run`<br>或<br>`yarn workspace server typeorm:migration:run`<br>如需预览 SQL 可用：<br>`yarn migration:preview` 或 `ts-node scripts/generateMigration.ts` |

---

### 打包&验证示例

```bash
# 1. 生产构建
export NODE_ENV=production
yarn build          # 生成 dist/

# 2. 本地模拟线上（https）
npx serve dist -l 5000 --ssl-cert ./cert.pem --ssl-key ./key.pem
# 浏览 https://localhost:5000
# 连接钱包 → 观察是否弹出签名窗口
```

如能在本地 `serve` 出来的 **production build** 上顺利弹窗，就可以 1:1 复现到正式域名；CDN/反向代理不会影响钱包弹窗逻辑（除非 CSP/LearnGraphQL Headers 被改写）。

---

### 如果打包后没弹窗？

1. **看 Console 是否仍有 `[DEBUG] will call signTypedData`**
   - 有 → 参数 OK，可能钱包被浏览器拦截（检查弹窗设置 / 浏览器隐私模式）。
   - 无 → 说明 build 环境下某处代码路径/ENV 不同，再开 debug 找到分支。
2. **Network tab**：确认 `readContract` RPC 调用 200 OK。
3. **CSP 报错**：浏览器会红字提示被阻止的脚本源。

---
