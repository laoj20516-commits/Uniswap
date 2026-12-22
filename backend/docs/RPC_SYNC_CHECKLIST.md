# 新链 / RPC 变更同步清单（Interface 后端）

以 **`backend/src/utils/rpcConfig.ts`** 为轴；**不要**在 Express 中引用 `packages/routing-api` 运行时逻辑。

## 1. 增加 Universe 链或改默认 RPC 时

| 顺序 | 位置 | 动作 |
|------|------|------|
| ① | **`packages/uniswap/src/features/chains/chainInfo.ts`** | 更新 `UNIVERSE_CHAIN_INFO` 的 `rpcUrls`（Interface / Default / Fallback 等）。 |
| ② | **`backend/src/utils/rpcConfig.ts`** | 若需公共兜底：更新 **`FALLBACK_RPC_URLS`** / **`FALLBACK_RPC_URLS_EXTRA`**；若 QuickNode 支持该链：更新 **`getQuicknodeChainId`** / **`getQuicknodeChainIdPathSuffix`**。 |
| ③ | **`backend/src/utils/sorJsonRpcProviderEnv.ts`** | 为新 **`ChainId`** 增加 **`JSON_RPC_PROVIDER_*`** 键名，与 **`packages/smart-order-router/src/util/chains.ts`** **`ID_TO_PROVIDER`** 一致。 |
| ④ | **SOR** | **`packages/smart-order-router/src/util/chains.ts`** 中 **`ID_TO_PROVIDER`** 对新链返回 `process.env.<KEY>`。 |
| ⑤ | **`backend/src/constants/chainAddresses.ts` / `universeChains.ts`** | 若新链进入 GraphQL / `ALL_CHAIN_IDS`，按仓库约定补枚举与映射。 |

## 2. 调试：顺序是否合理

CI / 本地改完 `backend/scripts` 后建议跑一次（**`tsc` 会检查未声明变量、漏导入、NodeNext 扩展名**；与主包 `src` 的 `tsconfig.json` 分离，见 **`backend/tsconfig.scripts.json`**）：

```bash
yarn workspace backend typecheck:scripts
yarn workspace backend lint
```

（`lint` 当前仅检查 **`scripts/**/*.ts`**；全量检查 `src` 可用 **`yarn workspace backend lint:src`**，历史告警较多。）

```bash
yarn workspace backend print:rpc-urls --ref
```

- **`--ref`**：每条链额外打印 **`getResolvedRpcUrlList`**（仅 QuickNode + 内建 Fallback），便于与 **`chainInfo`** 中「无 env 覆盖时」的 **Default/Fallback 首条**对照。
- **`--compact`**：一行一条链（`chainId`、条数、`first`、ref 摘要）。

与前端 **`apps/web/src/constants/rpcProxy.ts`** 中 **Interface → Default → …** 的桶顺序不同属正常：后端列表还包含 **`RPC_URL_*` / Anvil / `RPC_LOCAL_NODE_URL`** 等。

## 3. routing-api 式令牌 → Interface `RPC_URL_*`

若部署里已有 **`QUICKNODE_137=name,token`** 等（见 **`packages/routing-api/lib/config/rpcProviderProdConfig.json`**），可生成可粘贴的 **`RPC_URL_*`**（**不**经过 Express）：

```bash
yarn workspace backend print:rpc-routing-style
```

实现复用 **`backend/scripts/lib/routingApiGenerateProviderUrl.ts`**（与 **`packages/routing-api/lib/rpc/utils.ts`** `generateProviderUrl` 同步）；routing-api 增 case 时请同步该文件。

## 4. 相关文档

- [RPC_ENV_KEYS_REFERENCE.md](./RPC_ENV_KEYS_REFERENCE.md)
- [RPC_API_SOURCES.md](./RPC_API_SOURCES.md)
