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

## 3. Interface 官方本地/生产（与 Express 一致）

本地与生产同一套键，**不要**走 routing-api 的 `INFURA_137` / `generateProviderUrl`：

1. **`INFURA_KEY`** + 完整 **`MAINNET_RPC_URL` / `RPC_URL_1` / `RPC_URL_<chainId>`**（与 `chainInfo` Interface 桶一致）
2. 和/或 **`QUICKNODE_ENDPOINT_NAME` + `QUICKNODE_ENDPOINT_TOKEN`**（与 `getQuicknodeEndpointUrl` / Anvil `buildQuickNodeForkUrl` 一致）

```bash
yarn workspace backend print:rpc-urls --ref
```

## 4. （可选）routing-api 式令牌 → 粘贴用 `RPC_URL_*`

仅当部署里**已有** **`QUICKNODE_137=name,token`** 等（见 **`rpcProviderProdConfig.json`**）时，一次性打印可粘贴 HTTPS（**不**进 Express）：

```bash
yarn workspace backend print:rpc-routing-style
```

实现复用 **`backend/scripts/lib/routingApiGenerateProviderUrl.ts`**；routing-api 增 case 时请同步该文件。

## 5. 相关文档

- [RPC_ENV_KEYS_REFERENCE.md](./RPC_ENV_KEYS_REFERENCE.md)
- [RPC_API_SOURCES.md](./RPC_API_SOURCES.md)
