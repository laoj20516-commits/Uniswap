# UniswapX 订单接口与 uniswapx-sdk 集成

本文档说明后端 **POST /v1/order**（提交订单）与 **GET /v1/orders**（查询订单）的完整实现，以及如何依赖 `packages/uniswapx-sdk` 实现完整功能。

## 端点概览

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/trading/v1/order`  提交 UniswapX 订单（DUTCH_LIMIT / DUTCH_V2 / DUTCH_V3 / PRIORITY
| GET  | `/api/trading/v1/orders`  按 orderId、orderStatus、swapper、filler、orderType 等查询订单

## 实现位置

- **路由**：`backend/src/routes/tradingApi/index.ts`（`/v1/order`、`/v1/orders`）
- **服务**：`backend/src/routes/tradingApi/services/orderService.ts`
- **配置**：`backend/src/routes/tradingApi/config/orderServiceConfig.ts`

## 已实现的完整功能

### 1. POST /v1/order（提交订单）

- **请求体**：`OrderRequest`（`quote` + `signature`，可选 `routing`）
- **流程**：
  1. 校验请求结构（quote、signature、orderInfo.swapper/deadline）
  2. 根据 quote 推断或使用请求中的 `routing`（DUTCH_LIMIT / DUTCH_V2 / DUTCH_V3 / PRIORITY）
  3. **签名校验**：
     - **DUTCH_LIMIT / DUTCH_V2**：EIP-712 域与类型来自 Permit2，使用 viem `verifyTypedData` 校验
     - **DUTCH_V3 / PRIORITY**：使用与报价生成一致的 keccak256 订单哈希，再用 viem `recoverAddress` 从签名恢复 signer，与 `orderInfo.swapper` 比较
  4. **Reactor 校验**（V3）：优先使用 `@laotl5342/uniswapx-sdk` 的 `getReactor(chainId, OrderType.Dutch)` 得到预期 reactor；若 SDK 不支持该链，则回退到 `quoteService.addresses.getChainAddressesV3`。若订单中的 reactor 与预期不一致则打 log 警告（不拒绝订单）
  5. **过期校验**：deadline、quote 年龄（maxOrderAgeSecs）、expirationBufferSecs
  6. 生成 `orderId`，若开启存储则写入内存 `orderStorage`
  7. 返回 `OrderResponse`（requestId、orderId、orderStatus）

### 2. GET /v1/orders（查询订单）

- **查询参数**：`orderId`、`orderIds`（逗号分隔）、`orderStatus`、`orderType`、`swapper`、`filler`、`limit`、`cursor`、`sortKey`、`sort`
- **流程**：
  1. 若传 `orderId` 或 `orderIds`，只返回这些 ID 对应的订单
  2. 否则从内存存储中按 `orderStatus`、`swapper`、`filler`（exclusiveFiller）、`orderType` 过滤
  3. 按 `sortKey`（如 createdAt、deadline）和 `sort`（asc/desc）排序
  4. 使用 `cursor` + `limit` 分页，返回 `GetOrdersResponse`（requestId、orders、cursor）

### 3. uniswapx-sdk 的接入点

- **依赖**：backend 已依赖 `@laotl5342/uniswapx-sdk`（workspace:*）
- **当前使用**：
  - **Reactor 校验（V3）**：`getReactor(chainId, UniswapXOrderType.Dutch)` 作为预期 reactor 的首选来源，链不在 SDK 映射中时再用 `getChainAddressesV3`
  - **Permit2 地址（EIP-712 域）**：`getEIP712Domain(chainId)` 优先使用 SDK 的 `getPermit2(chainId)` 作为 `verifyingContract`；不支持链时回退到 `getChainAddresses(chainId).permit2Address`
  - **订单哈希（V3 / PRIORITY）**：通过 `uniswapxOrderHashAdapter` 使用 SDK 的 `UnsignedV3DutchOrder` / `UnsignedPriorityOrder` 的 `.hash()`，与前端完全一致（单 output ABI 编码）。`orderService` 中 `getV3OrderHashFromOrderInfo(orderInfoJSON, chainId, inputToken)` 与 `getPriorityOrderHashFromOrderInfo(orderInfoJSON, chainId)` 替代原 `generateOrderHashV3` / `generateOrderHashPriority`
  - **Validation 编码（GET /v1/orders 的 filler 过滤）**：当 `orderInfo` 上无 `exclusiveFiller` 时（如 V3/PRIORITY），使用 SDK 的 `parseExclusiveFillerData(orderInfo.additionalValidationData)` 解析出 filler 再与 `params.filler` 比较
  - **DUTCH_V2 完整订单与按时间解析**：GET /v1/orders 将 StoredOrder 转为 `UniswapXOrder` 时，若为 DUTCH_V2 且存在 `encodedOrder`，使用 SDK 的 `CosignedV2DutchOrder.parse(encodedOrder, chainId)` 解析；成功则用 `order.hash()` 作为 orderHash，用 `order.resolveAt(timestamp)` 得到当前时刻的 input/output 金额并填充响应，同时从 `order.info.cosignerData` 填充 `cosignerData`（decayStartTime、decayEndTime、exclusiveFiller、inputOverride、outputOverrides）
- **签名恢复**：从签名恢复地址使用 **viem** 的 `recoverAddress({ hash, signature })`

### 4. 订单存储与配置

- **存储**：当前为内存 `Map`（`orderStorage`），适合开发/单机；生产环境应替换为数据库
- **配置**（`orderServiceConfig.ts` + 环境变量）：
  - `enableSignatureValidation`：是否校验签名
  - `expirationBufferSecs` / `maxOrderAgeSecs`：过期与最大订单年龄
  - `enableOrderStorage` / `orderStorageTTL`：是否持久化订单及 TTL

## 与 uniswapx-sdk 的统一（已完成）

- **订单哈希**：V3/PRIORITY 已通过 `uniswapxOrderHashAdapter` 使用 SDK 的 `UnsignedV3DutchOrder.hash()` / `UnsignedPriorityOrder.hash()`，与前端单 output ABI 完全一致。
- **Reactor / Permit2 地址**：V3 reactor 使用 `getReactor(chainId, OrderType.Dutch)`；EIP-712 域使用 `getPermit2(chainId)`，不支持链时回退到 `getChainAddresses`。
- **Validation 编码**：GET /v1/orders 的 `filler` 过滤已使用 SDK 的 `parseExclusiveFillerData(additionalValidationData)` 解析 V3/PRIORITY 的 exclusive filler。

## 小结

- **POST /v1/order** 与 **GET /v1/orders** 已实现完整业务流程（校验、签名、过期、存储、过滤、分页、排序）。
- **uniswapx-sdk** 已全面用于：V3 reactor、Permit2 地址（EIP-712）、V3/PRIORITY 订单哈希（adapter）、以及 GET orders 的 filler 过滤（parseExclusiveFillerData）；签名恢复使用 viem。
