# Uniswap Desktop (Electron)

Electron 壳层，加载 Web 应用并在桌面端调用 GraphQL（如 `transactionNotification(..., isBridging: true)`）。

## 运行

根目录已执行 `yarn` 后，`apps/desktop` 的依赖已就绪（workspaces 含 `apps/*`）。

1. **先启动 Web 应用**（端口 3000）：

   ```bash
   yarn web start
   ```

2. **再启动桌面**（会打开窗口并加载 <http://localhost:3000）：>

   ```bash
   yarn desktop start
   ```

   （在仓库根目录执行）

3. **一键启动 Web + 桌面**（根目录执行）：

   ```bash
   yarn workspace @uniswap/desktop start:web
   ```

   或进入桌面目录：`cd apps/desktop && yarn start:web`

## 在前端/桌面中调用 transactionNotification(isBridging: true)

Web 与桌面共用同一套 React 应用；在 Electron 中打开的页面即 Web 应用。

在任意组件中引用 uniswap 的 hook，即可查询桥接相关通知：

```ts
import { useTransactionNotification } from 'uniswap/src/features/transactions/hooks/useTransactionNotification'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

// 示例：轮询某笔桥接交易的通知
const { notification, loading, error } = useTransactionNotification({
  chain: Chain.Ethereum,
  address: userAddress,
  transactionHash: txHash,
  isBridging: true,  // 仅当交易涉及 bridgeInfo 代币时返回通知
})
```

- `isBridging: true` 时，后端仅在该交易涉及 tokenlist-with-bridgeinfo 中的桥接代币时返回 `transactionNotification`，否则为 `null`。
- 桌面端可通过 `window.desktop?.isElectron` 判断是否在 Electron 中运行（见 `electron/preload.js`）。

## 依赖

根目录已执行 `yarn` 时，所有 workspace（含 `apps/desktop`）的依赖已安装，无需在 `apps/desktop` 下单独执行 `yarn install`。桌面依赖见 `package.json`：electron、concurrently、wait-on。
