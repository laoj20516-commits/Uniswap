# 本地优先与 RPC 使用说明

## 目标

**能本地化的都走本地/子图，只有必须连链的操作才用外部 RPC。** 不依赖外部服务，除非没有办法（例如发起交易、查 allowance 必须读链）。

---

## 1. 本地优先前提

- **本地子图已部署并运行**：使用 `scripts\deploy-all-subgraphs-local.ps1`（或同目录下的 `.mjs` / `.sh`）在 Docker 中部署 V2/V3/V4/volume/crvUSD 等子图，服务在 `http://localhost:8000`。
- **`.env.defaults` 中已把对应子图 URL 指向本地**（当前已包含）：
  - `UNISWAP_V2_SUBGRAPH_URL`、`UNISWAP_V3_SUBGRAPH_URL`、`UNISWAP_V4_SUBGRAPH_URL`
  - `VOLUME_MAINNET_SUBGRAPH_URL`、`CRVUSD_MAINNET_SUBGRAPH_URL`
  - 等均设为 `http://localhost:8000/subgraphs/name/...`
- **`USE_LOCAL_ONLY=true`**：报价不再向链上刷新池状态、不再用 RPC 拉取代币信息，只用本地/子图/缓存。

在上述前提下，下面“可本地化”的功能都不会请求外部 RPC。

---

## 2. 已本地化（不依赖外部 RPC）

| 功能 | 数据来源 | 说明 |
|------|----------|------|
| 报价用池子 | 本地子图 或 本地 unifiedDataSource | `QUOTE_USE_SUBGRAPH_FIRST=true` 时先查子图，再回退本地 |
| 报价用池状态 (sqrtPrice, liquidity, reserves) | 本地/子图数据，不刷新 | `USE_LOCAL_ONLY=true` 时跳过 `refreshPoolsStateFromChain` |
| 报价用代币信息 (decimals, symbol, name) | 本地 unifiedDataSource / 缓存 | `USE_LOCAL_ONLY=true` 时跳过 RPC 优先级 5/6 |
| 报价用价格 (USD) | 本地 convert/derivedETH 数据 | 走 currencyService，不直接 RPC |
| 交易列表 (v3/v4 transactions) | 本地 poolTransactionCursor + 可选子图回退 | `TRANSACTIONS_USE_SUBGRAPH=true` 时本地为空则查子图 |
| 仓位列表 | 本地 + 可选子图回退 | `LIST_POSITIONS_USE_SUBGRAPH=true` |
| 池列表 | 本地 + 可选子图回退 | `LIST_POOLS_USE_SUBGRAPH=true` |
| 单仓位 / 交易对 | 本地 + 可选子图 | `GET_POSITION_USE_SUBGRAPH`、`GET_PAIR_USE_SUBGRAPH` |
| GraphQL 统一数据源 | 本地 `subgraphDataSources` | 由脚本生成，前端用 codegen 查询 |

以上全部不依赖外部 RPC，仅依赖本地子图与本地生成的数据文件。

---

## 3. 必须使用 RPC 的场景（无法本地化）

以下操作必须与链上节点通信，无法用本地子图替代：

| 功能 | 使用位置 | 原因 |
|------|----------|------|
| **发起 / 模拟 Swap** | `swapService` | 需要 eth_call 模拟、gas 估算、链上状态 |
| **发送交易** | `sendService` | 需要向链上广播交易 |
| **授权 (Approval)** | `approvalService` | 需要查 allowance、发送 approve 交易 |
| **Permit2** | `permit2` 路由 | 链上查询与签名 |
| **委托检查** | `walletCheckDelegationService` | 链上读取委托状态 |
| **Swap 历史回执** | `swapHistoryService` | 需要 `getTransactionReceipt` |
| **链上分析 (onChainAnalysis)** | 报价外的 token 信息等 | 仅当未设 `USE_LOCAL_ONLY` 且本地无数据时使用 |
| **最新区块号** | `blockService` | 若业务依赖“当前块”则需 RPC |
| **V4 精确报价 (eth_call Quoter)** | `quoteV4ExactInputSingle` | 若走 V4 合约报价则需 RPC |
| **池 Ticks 从链上读** | `poolTicksRpcService` | 仅当需要链上 ticks 时 |
| **Portfolio 链上数据** | `PortfolioResolver` | 若从链上拉 portfolio 则需 RPC |

若你**只做报价、池/仓位/交易列表等只读功能**，可以不配置 `RPC_URL` / `MAINNET_RPC_URL`，后端不会为上述“必须 RPC”以外的路径请求链。  
若需要 **Swap、Send、Approval**，则必须配置至少一条链的 RPC（如 `RPC_URL_1`、`MAINNET_RPC_URL`），供上述服务使用。

---

## 4. 推荐环境变量（本地优先）

在 `.env` / `.env.defaults` 中建议至少：

```bash
# 本地优先：报价与只读路径不请求 RPC
USE_LOCAL_ONLY=true

# 报价池子优先走本地子图
QUOTE_USE_SUBGRAPH_FIRST=true

# 以下按需开启，使列表/仓位/交易对等优先用子图（本地子图已部署时）
TRANSACTIONS_USE_SUBGRAPH=true
LIST_POSITIONS_USE_SUBGRAPH=true
LIST_POOLS_USE_SUBGRAPH=true
GET_PAIR_USE_SUBGRAPH=true
# GET_POSITION_USE_SUBGRAPH 默认 true
```

RPC 相关变量（仅在需要发起交易、授权、查回执等时配置）。**从哪里获取 RPC API、尽量不限量**见 [RPC_API_SOURCES.md](./RPC_API_SOURCES.md)。

```bash
# 仅在使用 Swap/Send/Approval 等功能时需要
# RPC_URL=
# MAINNET_RPC_URL=
# RPC_URL_1=
# RPC_URL_137=   # 等多链按需
```

---

## 5. 小结

- **本地子图 + `USE_LOCAL_ONLY=true` + `QUOTE_USE_SUBGRAPH_FIRST=true`** → 报价与只读能力最大程度本地化，不依赖外部 RPC。
- **只有“必须连链”的功能**（发起/模拟交易、授权、查 allowance、回执等）才需要配置并占用 RPC。
- 本地部署子图见：`scripts\deploy-all-subgraphs-local.ps1`（Docker 中运行）。
