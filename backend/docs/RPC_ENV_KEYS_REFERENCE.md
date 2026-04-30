# RPC 相关环境变量对照表

本文档与仓库根目录 **`.env.defaults`** 及 **`backend/src/utils/rpcConfig.ts`**（`getOrderedRpcUrls` / `getEnvOverrideRpcUrl`）一致，便于配置 **`POST /api/rpc`**、GraphQL 链上兜底、Gas 估算与 Anvil fork。

---

## 1. 先读这条：谁读哪些键？（与 CRA 解耦）

| 消费方 | 说明 |
|--------|------|
| **后端** `getEnvOverrideRpcUrl` → `getOrderedRpcUrls` / `rpcProxy` | **默认只认** **`RPC_URL_<chainId>`**、**`MAINNET_RPC_URL`**、**`RPC_URL_1`**、**`ETH_RPC_URL`**、**`RPC_URL`**。`.env.defaults` 已对常用链填入 **`RPC_URL_137`** 等与 **`REACT_APP_RPC_URL_*`** 对齐的 URL，后端 **`POST /api/rpc`** 不依赖 CRA 前缀。 |
| **`RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK`** | **`true` / `1`**：服务端键**全空**时，按序回退 **CRA**（`REACT_APP_RPC_URL_*`）与 **SOR**（`JSON_RPC_PROVIDER*`，见 §6）。**默认 `false`**。已废弃别名：**`RPC_ALLOW_REACT_APP_FALLBACK`**（仅当本变量**未设置**时生效）。 |
| **`RPC_LOCAL_NODE_EXCLUSIVE=true`** | **不读** REACT 兜底：`getEnvOverrideRpcUrl(..., { allowReactAppFallback: false })`，仅 **`RPC_*` / `MAINNET_*` / `ETH_RPC_*`**。 |
| **后端** QuickNode | **`QUICKNODE_ENDPOINT_NAME`** / **`QUICKNODE_ENDPOINT_TOKEN`**（或 **`REACT_APP_QUICKNODE_*`**）。 |
| **后端** 本机 Anvil | **`REACT_APP_LOCAL_ANVIL_FORK`**、**`REACT_APP_LOCAL_ANVIL_RPC_<chainId>`**。 |
| **前端**（wagmi / `chainInfo`） | **`REACT_APP_RPC_URL*`** 等；**`REACT_APP_RPC_USE_BACKEND_PROXY=true`** 时浏览器 JSON-RPC 走 **`/api/rpc`**，后端仍按 **`RPC_*`** + 开关解析上游。 |

结论：生产与本地推荐 **显式维护 `RPC_URL_*`**；仅在想「只配一套 CRA 变量」时设 **`RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true`**。

---

## 2. 后端有序列表 `getOrderedRpcUrls(chainId)`（简记）

默认（非 `RPC_LOCAL_NODE_EXCLUSIVE`）顺序为：

1. **`getLocalAnvilForkRpcUrl`**：`REACT_APP_LOCAL_ANVIL_FORK=true` 时，`REACT_APP_LOCAL_ANVIL_RPC_<chainId>`；主网/ Base 未设时可默认 `127.0.0.1:8545` / `8546`。
2. **`RPC_LOCAL_NODE_URL`**（可选插到最前）。
3. **`getEnvOverrideRpcUrl(chainId)`**（服务端键 → 可选 `REACT_APP_*`，受 **`RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK`** 约束）— 见 §3–§4。
4. **QuickNode**（若配置了 NAME+TOKEN 且该链在 `getQuicknodeChainId` 中有映射）。
5. **`FALLBACK_RPC_URLS` / `FALLBACK_RPC_URLS_EXTRA`**（代码内建，与前端 `chainInfo` 对齐）。

`RPC_LOCAL_NODE_EXCLUSIVE=true` 时：仅用本地节点 + **`getEnvOverrideRpcUrl(chainId, { allowReactAppFallback: false })`**（**不**读 REACT 兜底），**不再**拼 QuickNode 与公共 Fallback（若仍无 URL 会回退完整列表并 warn）。

---

## 3. 主网（chainId `1`）— `getEnvOverrideRpcUrl(1)` 解析顺序

**服务端键（优先）：**

1. 若 **`MAINNET_RPC_URL`** 与 **`RPC_URL_1`** 同时非空且**不同** → 取 **`MAINNET_RPC_URL`**。
2. 否则：**`ETH_RPC_URL`** → **`RPC_URL_1`** → **`MAINNET_RPC_URL`** → **`RPC_URL`**（全链通用）。

**CRA + SOR 遗留回退（仅当以上均未得到有效 URL，且 `RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true`）：**

1. **CRA**：若 **`REACT_APP_MAINNET_RPC_URL`** 与 **`REACT_APP_RPC_URL_1`** 同时非空且**不同** → 取 **`REACT_APP_MAINNET_RPC_URL`**；否则 **`REACT_APP_RPC_URL_1`** → **`REACT_APP_MAINNET_RPC_URL`** → **`REACT_APP_PUBLIC_RPC_URL`** → **`REACT_APP_RPC_URL`**。
2. **SOR**：若仍无 → **`JSON_RPC_PROVIDER`**（与 `ID_TO_PROVIDER` 同源）。

---

## 4. 非主网 — `RPC_URL_<chainId>` 与可选 REACT

规则：**`RPC_URL_<chainId>`** → 若空则 **`RPC_URL`** → 若仍空且开关为 **`true`**，再 **CRA** `REACT_APP_RPC_URL_<chainId>` → **SOR** `JSON_RPC_PROVIDER_*`（**不**用 **`REACT_APP_RPC_URL`** 作非主网 CRA 兜底）。

`.env.defaults` 中已对下列链**显式填写** `RPC_URL_*`（与同文件 **`REACT_APP_RPC_URL_*`** 对齐，便于后端独立运行）：

| 变量名 | chainId |
|--------|---------|
| **`RPC_URL_137`** | 137 Polygon |
| **`RPC_URL_10`** | 10 Optimism |
| **`RPC_URL_42161`** | 42161 Arbitrum One |
| **`RPC_URL_8453`** | 8453 Base |
| **`RPC_URL_11155111`** | 11155111 Sepolia |

其它链若需强制指定上游，使用同一模式：**`RPC_URL_<chainId>`**（与 `backend/src/utils/rpcConfig.ts` 中 `ChainId` 一致），例如 `RPC_URL_43114`、`RPC_URL_81457` 等。

---

## 5. QuickNode（多链共用一套 Endpoint）

| 变量名 | 说明 |
|--------|------|
| **`QUICKNODE_ENDPOINT_NAME`** | Endpoint 名称；**或** **`REACT_APP_QUICKNODE_ENDPOINT_NAME`**。 |
| **`QUICKNODE_ENDPOINT_TOKEN`** | Token；**或** **`REACT_APP_QUICKNODE_ENDPOINT_TOKEN`**。 |
| **`REACT_APP_QUICKNODE_URL`** | `.env.defaults` 注释：完整 HTTPS，供需「整段 URL」的场景（如 Playwright 白名单）；与 NAME/TOKEN 改配时同步。 |

某链若无 QuickNode 映射（代码内 `getQuicknodeChainId` 抛错），会跳过 QuickNode，仅用 Fallback。

---

## 6. `RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK`：CRA 与 smart-order-router 遗留 env（可选）

| 值 | 行为 |
|----|------|
| **`false` / 未设置 / `0`** | **默认**：`getEnvOverrideRpcUrl` **不读**下文 CRA / SOR 键；请用 **`RPC_URL_*`**。 |
| **`true` / `1`** | 服务端 **`RPC_*` 全空**时，按序回退：**① `REACT_APP_RPC_URL_*`** → **② `JSON_RPC_PROVIDER*`**（与 **`packages/smart-order-router/src/util/chains.ts`** 的 **`ID_TO_PROVIDER`** 同源，键名见 **`backend/src/utils/sorJsonRpcProviderEnv.ts`**）。 |

**废弃别名**：**`RPC_ALLOW_REACT_APP_FALLBACK`** — 当 **`RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK` 未设置**（空串）时读取；若新变量已显式设为 `false`，**不再**读别名。

**与 monorepo 其它包的关系**

| 包 | 模式 | 本后端 |
|----|------|--------|
| **`packages/smart-order-router`** | `JSON_RPC_PROVIDER` / `JSON_RPC_PROVIDER_POLYGON` 等存**完整 RPC URL** | `RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true` 时读取同一批键（第二梯队，在 CRA 之后）。 |
| **`packages/routing-api/lib/rpc`** | `rpcProviderProdConfig.json` 里 **`INFURA_137`**、**`QUICKNODE_137`** 等为 **令牌/占位**，经 **`utils.ts` `generateProviderUrl`** 拼成 URL | **不**自动解析；若需同类行为，请在 **`RPC_URL_<chainId>`** 中填**已拼好的 HTTPS**，或自建与 **`GlobalRpcProviders.validateProdConfig`** 等价的部署层。 |

---

## 7. 本地节点 / 仅 fork

| 变量名 | 说明 |
|--------|------|
| **`RPC_LOCAL_NODE_URL`** | 非 exclusive 时插到列表最前；与 **`RPC_URL_*`** 并存时优先打本地。 |
| **`RPC_LOCAL_NODE_EXCLUSIVE`** | `true` / `1`：仅用本地 + `getEnvOverrideRpcUrl`，不拼 QuickNode 与公共 Fallback（全空则回退并 warn）。 |
| **`REACT_APP_LOCAL_ANVIL_FORK`** | `true` 时启用 `getLocalAnvilForkRpcUrl`。 |
| **`REACT_APP_LOCAL_ANVIL_RPC_1`** | 主网 Anvil 地址，默认语义见 `.env.defaults`（如 `http://127.0.0.1:8545`）。 |
| **`REACT_APP_LOCAL_ANVIL_RPC_8453`** | Base Anvil（如 `http://127.0.0.1:8546`）。 |
| **`REACT_APP_LOCAL_ANVIL_RPC_<chainId>`** | 任意链自定义端口时与 `ANVIL_PORT` 对齐。 |

---

## 8. Anvil fork 脚本（`apps/web/scripts/run-anvil-fork.mjs`）— 上游 RPC

与 **`getOrderedRpcUrls`** 独立：用于 **`yarn anvil:mainnet`** / **`anvil:base`** 拉取分叉状态。

| 变量名 | 说明 |
|--------|------|
| **`ANVIL_FORK_URL`** | 分叉上游（最高优先）。 |
| **`REACT_APP_QUICKNODE_ENDPOINT_NAME`** / **`REACT_APP_QUICKNODE_ENDPOINT_TOKEN`**（及非 `REACT_APP_` 别名） | mainnet/base：`run-anvil-fork.mjs` 在显式 `ANVIL_FORK_URL` 之后**优先**拼 QuickNode fork URL（减轻 Infura 超时/429）。 |
| **`ETH_RPC_URL`** / **`MAINNET_RPC_URL`** | mainnet：QuickNode 不可用时回退。 |
| **`BASE_RPC_URL`** | base：QuickNode 不可用时；以及 **`REACT_APP_RPC_URL_8453`**、**`GRAPH_NODE_BASE_RPC_URL`** 等（详见脚本文件头注释）。 |
| **`ANVIL_FORK_BLOCK_NUMBER`** | 固定分叉区块。 |
| **`ANVIL_PORT`** | 监听端口（mainnet 默认 8545，base 默认 8546）。 |
| **`ANVIL_PATH`** | `anvil` 可执行文件路径。 |

---

## 9. Gas 估算（`backend/.../gasEstimates.ts`）— 主网 RPC

| 变量名 | 优先级（高 → 低） |
|--------|-------------------|
| **`GAS_ESTIMATE_RPC_URL_1`** | 最高 |
| **`GAS_ESTIMATE_RPC_URL_MAINNET`** | 次之 |
| **`GAS_ESTIMATE_RPC_URL`** | 再次 |
| （未设置） | 默认 `http://127.0.0.1:8545` |

`.env.defaults` 示例将 **`GAS_ESTIMATE_RPC_URL`** 指到 **`http://127.0.0.1:4000/api/rpc?chainId=1`**，即经本机后端代理主网 JSON-RPC。

---

## 10. RPC 代理行为

| 变量名 | 说明 |
|--------|------|
| **`RPC_PROXY_FETCH_TIMEOUT_MS`** | `POST /api/rpc` 单次向上游请求超时（毫秒）；见 `.env.defaults` 注释。 |

---

## 11. Solana（非 EVM `chainId=101`）

| 变量名 | 说明 |
|--------|------|
| **`SOLANA_RPC_URL`** | 后端 / 脚本常用。 |
| **`REACT_APP_SOLANA_RPC_URL`** | 前端；`.env.defaults` 中二者常成对出现。 |

---

## 12. Graph Node 索引（非 `getOrderedRpcUrls`，仅索引/部署用）

| 变量名 | 说明 |
|--------|------|
| **`GRAPH_NODE_MAINNET_RPC_URL`** | 主网索引。 |
| **`GRAPH_NODE_MAINNET_RPC_FALLBACK`** | 主网备用。 |
| **`GRAPH_NODE_BASE_RPC_URL`** | Base 索引；亦被 Anvil base 分叉解析参考。 |

---

## 13. 仅前端 / 或在 `RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true` 时作为后端第二梯队

以下在 **CRA / wagmi / `chainInfo`** 中直接使用；**后端**仅在 **`RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK=true`** 且 **`RPC_*` 未设**时才会读 **`REACT_APP_RPC_URL*`**（默认关闭，见 §6）。

- **`REACT_APP_RPC_URL`**、**`REACT_APP_MAINNET_RPC_URL`**、**`REACT_APP_PUBLIC_RPC_URL`**
- **`REACT_APP_RPC_URL_1`**、**`REACT_APP_RPC_URL_137`**、**`REACT_APP_RPC_URL_10`**、**`REACT_APP_RPC_URL_42161`**、**`REACT_APP_RPC_URL_8453`**、**`REACT_APP_RPC_URL_11155111`**
- **`REACT_APP_INFURA_KEY`**（与 Infura 拼接多链；**不**经 `getEnvOverrideRpcUrl`）
- **`REACT_APP_POLYGON_RPC`**、**`REACT_APP_ARBITRUM_RPC`**、**`REACT_APP_OPTIMISM_RPC`**、**`REACT_APP_BSC_RPC`**（**不**经 `getEnvOverrideRpcUrl`；后端请用 **`RPC_URL_<chainId>`**）
- **`REACT_APP_ALCHEMY_ETHEREUM_RPC`**（集成测试 / 脚本派生 archive RPC 等）
- **`CHAINSTACK_ETHEREUM_RPC_URL`**
- **`REACT_APP_RPC_USE_BACKEND_PROXY`** — `true` 时浏览器经 **`/api/rpc`** 走后端代理。

---

## 14. 相关代码与文档

| 位置 | 内容 |
|------|------|
| `backend/src/utils/rpcConfig.ts` | `getOrderedRpcUrls`、`getEnvOverrideRpcUrl`、`FALLBACK_RPC_URLS` |
| `backend/src/routes/rpcProxy.ts` | `POST /api/rpc` |
| `backend/docs/RPC_API_SOURCES.md` | RPC 来源总述 |
| [RPC_SYNC_CHECKLIST.md](./RPC_SYNC_CHECKLIST.md) | 新链 / 改 RPC 时与 chainInfo、SOR、routing-api 令牌的同步步骤；**`yarn print:rpc-urls --ref`**、**`yarn print:rpc-routing-style`** |
| `apps/web/scripts/run-anvil-fork.mjs` | Fork URL 解析顺序 |
| `backend/scripts/lib/routingApiGenerateProviderUrl.ts` | 与 routing-api `generateProviderUrl` 同步的 CLI 副本（Express 不引用） |
| 仓库根 `.env.defaults` | 行内中文注释与默认值 |
