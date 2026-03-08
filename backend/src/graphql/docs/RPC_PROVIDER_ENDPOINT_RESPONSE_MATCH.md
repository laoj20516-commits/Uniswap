# RPC Provider 端点与服务与前端一致性对照

本文档说明后端 RPC 相关端点、服务与前端 RPC Provider 使用的**请求/响应结构**及**链集合**是否一致。

---

## 1. 前端 RPC Provider 行为

**位置**：`apps/web/src/constants/providers.ts`、`apps/web/src/rpc/AppJsonRpcProvider.ts`、`apps/web/src/rpc/ConfiguredJsonRpcProvider.ts`

- **数据源**：`getChainInfo(chainId)` → `info.rpcUrls.interface.http`（字符串数组，可为 QuickNode/Infura 或本地代理 `/api/rpc?chainId=<id>`）。
- **构造**：对每条 `SUPPORTED_CHAIN_IDS` 的链，为每个 URL 创建 `ConfiguredJsonRpcProvider(url, { chainId, name }, pollingInterval)`，再包进 `AppJsonRpcProvider`。
- **请求**：Ethers 的 `provider.perform(method, params)` 发出 **标准 JSON-RPC**：`POST`，Body 为 `{ jsonrpc: "2.0", method, params, id }`（单条或 batch）。
- **期望响应**：标准 JSON-RPC 响应：`{ jsonrpc: "2.0", id, result }` 或 `{ jsonrpc: "2.0", id, error }`；Ethers 解析后使用 `result`（或对 `error` 抛异常）。

---

## 2. 后端 RPC 代理端点

**位置**：`backend/src/routes/rpcProxy.ts`

| 项目 | 说明 |
|------|------|
| 路由 | `POST /api/rpc?chainId=<chainId>` |
| 请求 Body | 标准 JSON-RPC（单条或 batch），如 `{ jsonrpc: "2.0", method: "eth_blockNumber", params: [], id: 1 }` |
| 允许的 chainId | `RPC_PROXY_CHAIN_IDS` = `ALL_CHAIN_IDS`（来自 `backend/src/constants/chainAddresses.ts` → `universeChains.js`） |
| 后端行为 | 使用 `getRpcUrl(chainId)` 取上游 URL，`fetch(rpcUrl, { method: 'POST', body })` 转发，**原样返回上游响应 body**（`res.send(text)`） |
| 响应结构 | **与上游 RPC 一致**：标准 JSON-RPC 响应（含 `result` 或 `error`），无额外包装或改写 |

因此，当前端把 `rpcUrls.interface.http` 配成 `/api/rpc?chainId=<id>` 时，后端代理返回的**数据结构**就是前端 Ethers Provider 所期望的标准 JSON-RPC 响应，**完全一致**。

---

## 3. 后端 RPC 服务（非代理）

**位置**：`backend/src/utils/rpc.ts`、`backend/src/utils/rpcConfig.ts`

| 函数/常量 | 用途 | 与前端关系 |
|-----------|------|------------|
| `getRpcUrl(chainId)` | 代理转发时取上游 URL；也供 `getRpcProviderByChainId` 使用 | 优先级与前端 chainInfo 对齐：链特定 env → RPC_URL → MAINNET_RPC_URL → `getDefaultRpcUrl(chainId)` |
| `getDefaultRpcUrl(chainId)` | QuickNode 或 `FALLBACK_RPC_URLS[chainId]` | 与 `chainInfo.ts` 的 RPCType.Default / Fallback 对齐（见 rpcConfig 注释） |
| `getRpcProviderByChainId(chainId)` | 服务端内部调用链上 RPC（swapService、swappableTokensService、onChainAnalysis 等） | 返回 Ethers `JsonRpcProvider`，用于后端逻辑，**不**作为 HTTP 响应给前端 |
| `FALLBACK_RPC_URLS` | QuickNode 未配置时的 fallback | 与 chainInfo 各链 `rpcUrls[RPCType.Default].http[0]` 一致 |
| `getQuicknodeChainId(chainId)` / `getQuicknodeEndpointUrl(chainId)` | 构建 QuickNode URL | 与 `packages/uniswap/.../chainInfo.ts` 中同名逻辑一致 |

后端**不**提供“返回 RPC 配置给前端”的接口；前端 RPC 配置来自 `chainInfo`。代理仅做透明转发，响应结构即标准 JSON-RPC。

---

## 4. 链 ID 集合一致性

| 来源 | 链列表 | 说明 |
|------|--------|------|
| 前端 | `SUPPORTED_CHAIN_IDS` + `SUPPORTED_TESTNET_CHAIN_IDS` = `ALL_CHAIN_IDS`（`packages/uniswap/.../types.ts`） | 与 @laotl5342/sdk-core ChainId 一致 |
| 后端代理 | `RPC_PROXY_CHAIN_IDS` = `ALL_CHAIN_IDS`（`chainAddresses.ts` → `universeChains.ts`） | 与前端 `ALL_CHAIN_IDS` 顺序与集合一致（见 universeChains 注释） |
| 后端 rpcConfig | `getDefaultRpcUrl` / `FALLBACK_RPC_URLS` 覆盖的 chainId | 与 chainInfo 支持的链一致；未配置的链返回 null，代理返回 502 |

前端任意一条 `ALL_CHAIN_IDS` 中的链，若请求 `/api/rpc?chainId=<id>`，都会被后端接受（在已配置 RPC URL 的前提下）；链集合与前端 RPC Provider 使用的链**一致**。

---

## 5. 结论

| 检查项 | 结果 |
|--------|------|
| 代理响应数据结构 | ✅ 后端原样返回上游 JSON-RPC 响应，与前端 Ethers Provider 期望的标准 JSON-RPC 格式一致 |
| 代理请求格式 | ✅ 前端 POST Body 为标准 JSON-RPC；后端直接转发，无需转换 |
| 允许的 chainId | ✅ 后端 `RPC_PROXY_CHAIN_IDS` = 前端 `ALL_CHAIN_IDS`（同源 universeChains / types） |
| RPC URL 与默认配置 | ✅ 后端 `getRpcUrl` / `getDefaultRpcUrl`、QuickNode/Fallback 与 chainInfo 对齐（rpcConfig 与 chainInfo 注释一致） |

**无需调整**：后端 RPC 代理的请求/响应结构与前端 RPC Provider 使用的标准 JSON-RPC 完全一致；链集合与 RPC URL 来源也与前端 chainInfo 对齐。
