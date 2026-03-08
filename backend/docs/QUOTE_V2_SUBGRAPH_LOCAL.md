# 用本地 V2 子图支撑报价（解决 No pools found for token pair）

## 背景

- 报价接口 `POST /v1/quote` 在 `generateQuote` 中会拉取「tokenIn–tokenOut」的 V2/V3 池子。
- 若 `QUOTE_USE_SUBGRAPH_FIRST=true`，会先走 **subgraph**（`fetchPoolsFromSubgraph`），再回退到本地 `unifiedDataSource.json`。
- 此前 **V2 pairs 查询也用了默认的 V3 子图**，导致 V2 池一直为空，容易出现 `quoteService.generateQuote: No pools found for token pair`。

现已改为：

- **V3 池** → 使用按链的 V3 子图（`UNISWAP_V3_SUBGRAPH_URL` / 各链配置）
- **V2 池** → 使用按链的 **V2 子图**（`UNISWAP_V2_SUBGRAPH_URL` / 各链配置）

因此可以用本仓库的 **`packages/uniswap-v2-subgraph`** 专门为报价提供 V2 pairs。

---

## 1. 本地运行 V2 子图

在仓库根目录或 `packages/uniswap-v2-subgraph` 下：

1. 安装依赖（若未安装）  
   `yarn install`

2. 按子图文档构建并部署到本地 graph-node，例如：
   - 使用 `v2-subgraph.yaml`（或对应网络的 template）构建
   - 本地 graph-node 跑在 `http://127.0.0.1:8000` 时，子图地址一般为：
     - `http://127.0.0.1:8000/subgraphs/name/<subgraph-name>`
   - 具体 name 以 `packages/uniswap-v2-subgraph` 里各 `subgraph.yaml` / 部署脚本为准（如 `uniswap/uniswap-v2` 等）。

3. 确保该子图已同步你要报价的链（如 Ethereum），且包含目标 token 的 V2 pairs。

---

## 2. 后端指向本地 V2 子图

在 **backend** 的 `.env`（或环境变量）中设置：

```bash
# 优先用 subgraph 拉池子（含 V2），再回退本地数据
QUOTE_USE_SUBGRAPH_FIRST=true

# 使用本地 V2 子图（替换为你的 graph-node 与 subgraph name）
UNISWAP_V2_SUBGRAPH_URL=http://127.0.0.1:8000/subgraphs/name/uniswap/uniswap-v2
```

若只希望**某条链**用本地 V2 子图，可在 `backend/src/config/graphql.ts` 的 `SUBGRAPH_URLS.v2` 里为对应链配置该 URL（或通过环境变量如 `BASE_V2_SUBGRAPH_URL` 等，若项目支持）。

---

## 3. 数据流小结

1. 前端/客户端请求 `POST /v1/quote`。
2. `generateQuote` 调用 `getPoolsForQuote(chainId, tokenIn, tokenOut)`。
3. 若 `QUOTE_USE_SUBGRAPH_FIRST=true`：
   - `fetchPoolsFromSubgraph` 被调用；
   - **V3 池**：`createChainApolloClient(chain, V3)` → V3 子图；
   - **V2 池**：`createChainApolloClient(chain, V2)` → **V2 子图**（此处会用到 `UNISWAP_V2_SUBGRAPH_URL` 或各链 V2 URL）。
4. 若 subgraph 返回了 V2/V3 池，报价会基于这些池计算；否则回退到 `getPoolsFromLocalData`（如 `unifiedDataSource.json`）。

这样，**本地 `packages/uniswap-v2-subgraph` 即可专门负责为报价提供 V2 pairs**，与「No pools found for token pair」的完整实现一致。

---

## 4. 关于「直接使用本地目录」的说明

**不能**在 `backend/src/config/graphql.ts` 或 `backend/src/graphql/client.ts` 里直接填**文件目录**（如 `packages/uniswap-v2-subgraph`、`packages/uniswap-v3-subgraph`、`packages/uniswap-v4-subgraph`）。

- 配置里 v2 / v3 / v4 需要的都是 **HTTP URL**（字符串），供 Apollo Client 发 GraphQL 请求。
- 本地那三个 package 是**子图源码**（schema、mappings、build），不是服务端点；必须先**构建并部署到 graph-node**，由 graph-node 提供 HTTP 接口。

正确用法：

1. 用本仓库的 **packages/uniswap-v2-subgraph**、**packages/uniswap-v3-subgraph**、**packages/uniswap-v4-subgraph** 分别构建并部署到本地 graph-node（例如 `http://localhost:8000`）。
2. 在 backend 的 `.env` 里填**部署后的子图 URL**（子图名称以各 package 的 `subgraph.yaml` / 部署脚本为准），例如：

   ```bash
   UNISWAP_V2_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v2
   UNISWAP_V3_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v3
   UNISWAP_V4_SUBGRAPH_URL=http://localhost:8000/subgraphs/name/uniswap/uniswap-v4
   ```

3. `graphql.ts` 和 `client.ts` 会读取这些环境变量，无需改代码即可让 v2/v3/v4 都走本地子图。
