# Conversion Proxy（ConnectRPC）

后端将前端的 **Conversion Proxy** Unary 请求校验后，按 `ProxyRequest.to` 代发到 X（Twitter）Ads、Reddit、Google Ads 等允许域名；实现与配置与前端 `packages/uniswap/src/data/rest/conversionTracking` 对齐。

## HTTP 路由

| 方法 | 路径 |
|------|------|
| `GET` / `POST` | `/v2/conversionproxy.v1.ConversionProxyService/Proxy` |

- **GET**：Connect 查询形态 `?connect=v1&encoding=json&message=<JSON 编码的 ProxyRequest>`（与 fixture / connect-web 一致）。
- **POST**：`Content-Type: application/json`，body 为 **ProxyRequest** 字段的 JSON（与 `@bufbuild/protobuf` JSON 映射一致）。

注册位置：`backend/src/routes/connectrpc/index.ts`。未匹配的 `/v2/*` 仍由 `connectrpc/proxy.ts` 转发生产网关。

## 请求体（ProxyRequest）

与 `packages/uniswap/src/data/rest/conversionTracking/api/api_pb.ts` 及 `backend/src/utils/validateConnectRpc.ts` 中 `ProxyRequestSchema` 一致，常用字段：

- `requestType`（string）
- `identifier`（string）
- `to`（string，目标 HTTPS URL，须命中 `conversionProxyConfig` 的允许正则）
- `method`（string，如 `POST`）
- `body`（可选 string）
- `headers`（可选：`{ key, value }[]` 的 JSON 数组形态，由 Zod 校验）

## 实现与配置

| 组件 | 路径 |
|------|------|
| HTTP 入口 | `backend/src/routes/connectrpc/index.ts` |
| 服务入口 | `backend/src/services/connectrpcService.ts` → `conversionProxyService` |
| 代发与校验 | `backend/src/services/conversionProxyService.ts` |
| 允许 URL / 超时 / 缓存等 | `backend/src/services/config/conversionProxyConfig.ts` |
| 环境变量 | `CONVERSION_PROXY_*`（见 `.env.defaults` 注释） |

**响应体**：`conversionProxyService` 返回与 `api_pb.ProxyResponse` JSON 一致的**普通对象**（`status`、`statusText`、`body`、`headers: { key, value }[]`），由 `connectRpcResponseToJson` 原样输出，供前端 `ProxyResponse.fromJson` 解析；不在 Node 运行时从 `packages/uniswap/.../api_pb.js` 再 import `Header`/`ProxyResponse`（避免 ESM 导出名在 tsx 下不一致）。

## 集成测试

锁死 HTTP 契约与服务调用（mock `conversionProxyService`，不对外网发请求）：

```bash
yarn workspace backend test:connectrpc-integration
# 或
yarn workspace backend test --testPathPattern=connectrpc.integration
```

相关用例：`backend/src/routes/connectrpc/connectrpc.integration.test.ts` 中 `ConversionProxy:` 前缀的 `it` 块。

## 对运行中后端的实请求校验（与 `packages/uniswap` REST 约定）

校验脚本**默认经 CRA**（`http://localhost:3000` + `setupProxy` → 后端），与浏览器里 `getConnectRpcBaseUrl()` 常见形态一致；代码层默认即为 CRA，不依赖 `.env.defaults`。需同时启动 **`yarn web start`** 与后端。

```bash
yarn workspace backend verify:connectrpc-frontend-parity
# 不启 web、只打后端：
# CONNECT_RPC_BASE=http://127.0.0.1:4000 yarn workspace backend verify:connectrpc-frontend-parity
# 仅 ConnectRPC stub（先 `yarn workspace backend dev:connectrpc-stub`，默认 4002）：
# CONNECT_RPC_BASE=http://127.0.0.1:4002 yarn workspace backend verify:connectrpc-frontend-parity
# 或 VERIFY_CONNECT_RPC_USE_FRONTEND_ORIGIN=0 yarn workspace backend verify:connectrpc-frontend-parity
```

脚本内请求 path 均以 `/v2/` 开头；`CONNECT_RPC_BASE` 或 `VERIFY_CONNECT_RPC_*` 解析为**不含 `/v2` 的 origin**，与 `getConnectRpcBaseUrl()` + Connect 路径语义一致。

## 前端对齐

- Transport base：`packages/uniswap/src/data/rest/conversionTracking/utils.ts` 的 `getConversionProxyApiBaseUrl()`（本地与 Connect `/v2` 同源或显式 `REACT_APP_CONVERSION_PROXY_URL`）。
- Mutation：`useConversionProxy` + `api-ConversionProxyService_connectquery.ts` 生成的 `proxy` 方法。
