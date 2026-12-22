# SyncNode Wallet Extension（独立扩展前端）

**自有品牌与界面**，对接 R5.48 + V2.5 / `sync-node-tron` 实验栈。  
**不是 TronLink。** 默认 **Mock**；**禁止广播**；前端实现**不能**替代真实钱包签名与持有人授权。

## 与上游关系

| 编号 | 组件 | 本包用法 |
| --- | --- | --- |
| TL01 | TronLink Extension（历史 UI） | **仅架构参考**；未 vendored；≠ 商店 4.11.2 |
| TL02 | `@tronlink/core`（`../tronlink-extension-core`） | SDK 接口 / 派生与签名能力探测；Apache-2.0 |
| U02 / U05 | TronWallet Adapter / Reown | Stub；WC 需 project id 才启用壳层 |
| U08 | WXT | MV3 构建 |
| U11 / U12 | XState / Zod | 会话与校验 |
| U06 | Playwright | Mock 回归 |

许可证登记：`LICENSE-MANIFEST.json`。

## 模式隔离

| 模式 | 行为 |
| --- | --- |
| `MOCK`（默认） | 模拟账户、授权 UI、交易预览；`broadcastAttempted=false` |
| `REAL_CONNECT` | 门控关闭（`REAL_WALLET_V3_IMPORT_ALLOWED=false`）；不得默认真签 |

## 命令

```bash
cd packages/sync-node-tron/upstream/tronlink/syncnode-wallet-extension
npm install
npm run build
npm run test:unit
npm run test:e2e
```

加载未打包扩展：Chrome → 扩展程序 → 加载已解压 → `.output/chrome-mv3`。

## 门禁（当前）

`BROADCAST_ENABLED=false` · `FINAL_RELEASE=BLOCKED` · 与 P5 Device Trust 独立复核阶段互不解除。
