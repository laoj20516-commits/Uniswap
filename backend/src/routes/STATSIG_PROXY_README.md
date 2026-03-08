# Statsig Local Implementation API 文档

## 概述

Statsig Local Implementation 是一个完全本地的 Statsig API 实现，不依赖外部 Statsig 服务。它使用 `gatingFlags.ts` 中定义的功能标志来提供功能标志功能，允许在本地开发环境中完全控制功能标志的开启和关闭。

## Client SDK Key 自动配置

当使用本地 Statsig 代理时，前端会**自动**获得 Client SDK Key，无需手动设置 `STATSIG_API_KEY`：

- **触发条件**：`STATSIG_PROXY_URL_OVERRIDE` 指向本地（`/v1/statsig-proxy` 或 `localhost`）且未配置 `STATSIG_API_KEY`
- **自动使用的 Key**：`local-statsig-dev-client-key`（与 `packages/uniswap/src/features/gating/constants.ts`、`server/src/constants.ts` 中常量一致）
- **获取 Key**：可调用 `GET /v1/statsig-proxy/sdk-config` 获取当前配置

## 代理到本地后端（本地开发）

本地开发时，前端 Statsig 请求会代理到本地 Node 后端，实现完整的本地闭环：

1. **前端** (`localhost:3000`): Statsig SDK 的 `networkConfig.api` 指向 `statsigProxyUrl`（由 `STATSIG_PROXY_URL_OVERRIDE` 配置）
2. **setupProxy.js**: 将 `/v1/statsig-proxy` 代理到 `http://localhost:4000/v1/statsig-proxy`
3. **本地后端** (`localhost:4000`): `server/src/routes/statsig.ts` 实现 Statsig 兼容 API

**推荐配置**（`.env` 或 `.env.defaults`）:

```env
# 使用相对路径，由 setupProxy.js 代理（推荐）
STATSIG_PROXY_URL_OVERRIDE=/v1/statsig-proxy
REACT_APP_STATSIG_PROXY_URL_OVERRIDE=/v1/statsig-proxy
```

**启动顺序**:

1. 启动本地后端: `yarn server` 或 `cd server && yarn dev`（端口 4000）
2. 启动前端: `yarn web`（端口 3000）
3. 前端访问 `http://localhost:3000`，Statsig 请求会经 setupProxy 转发到后端

## 路由配置

- **端点路径**: `/v1/statsig-proxy/*`
- **实现类型**: 本地实现（不代理到外部 API）
- **支持的方法**: GET, POST, PUT, DELETE, OPTIONS

## 支持的 Statsig API 端点

代理支持所有 Statsig API 端点：

- `/v1/check_gate` - 检查功能标志（Gate）
- `/v1/get_experiment` - 获取实验配置
- `/v1/get_dynamic_config` - 获取动态配置
- `/v1/get_layer` - 获取 Layer 配置
- `/v1/log_event` - 记录事件
- `/v1/initialize` - 初始化 Statsig 客户端

## 本地实现说明

所有请求都在本地处理，不转发到外部 API：

- 前端请求: `/v1/statsig-proxy/check_gate`
- 本地处理: 根据 `gatingFlags.ts` 和配置返回结果

## 环境配置

### 前端配置

在 `.env` 或 `.env.defaults` 中设置：

```env
# Statsig Proxy URL - 本地开发使用相对路径（由 setupProxy 代理到本地后端）
STATSIG_PROXY_URL_OVERRIDE=/v1/statsig-proxy
REACT_APP_STATSIG_PROXY_URL_OVERRIDE=/v1/statsig-proxy

# 或使用完整 URL 直连后端（需后端 CORS 支持）
# STATSIG_PROXY_URL_OVERRIDE=http://localhost:4000/v1/statsig-proxy
# REACT_APP_STATSIG_PROXY_URL_OVERRIDE=http://localhost:4000/v1/statsig-proxy

# Statsig API Key（本地实现可不配置）
REACT_APP_STATSIG_API_KEY=your-statsig-api-key
STATSIG_API_KEY=your-statsig-api-key
```

### 后端配置

后端使用本地实现，可以通过环境变量配置功能标志：

```env
# 通过环境变量覆盖功能标志默认值
# 格式: FEATURE_FLAG_<FLAG_NAME>=true|false
FEATURE_FLAG_UNISWAPX=true
FEATURE_FLAG_EMBEDDED_WALLET=true
FEATURE_FLAG_DATADOG=false
```

### 功能标志默认值

在 `server/src/routes/statsig.ts` 中的 `DEFAULT_FEATURE_FLAGS` 对象定义了默认值：

```typescript
const DEFAULT_FEATURE_FLAGS: Record<string, boolean> = {
  embedded_wallet: true,  // 默认启用
  datadog: false,         // 默认关闭
  uniswapx: true,         // 默认启用
  // 其他功能默认关闭
}
```

## 功能标志配置

功能标志定义在以下文件中，确保前后端一致：

- **前端**: `packages/uniswap/src/features/gating/flags.ts`
- **后端**: `server/src/routes/gatingFlags.ts`

两个文件必须保持完全同步，包括：

- `FeatureFlags` 枚举值
- `SHARED_FEATURE_FLAG_NAMES` 映射
- `WEB_FEATURE_FLAG_NAMES` 映射
- `WALLET_FEATURE_FLAG_NAMES` 映射

## 使用示例

### 前端使用

```typescript
import { useFeatureFlag, FeatureFlags } from 'uniswap/src/features/gating/flags'

function MyComponent() {
  const isUniswapXEnabled = useFeatureFlag(FeatureFlags.UniswapX)
  
  if (isUniswapXEnabled) {
    // 显示 UniswapX 功能
  }
}
```

### 后端使用

```typescript
import { getFeatureFlagName, FeatureFlags } from './routes/gatingFlags'

// 获取功能标志名称
const flagName = getFeatureFlagName(FeatureFlags.UniswapX)
// 返回: 'uniswapx'

// 可以通过 HTTP 请求检查功能标志
// const response = await fetch('http://localhost:4000/v1/statsig-proxy/check_gate', {
//   method: 'POST',
//   headers: { 'Content-Type': 'application/json' },
//   body: JSON.stringify({ gateName: flagName, user: { userID: 'test-user' } })
// })
```

### 调试端点

- **SDK 配置**：`GET /v1/statsig-proxy/sdk-config` 获取本地 Client SDK Key
- **功能标志**：`GET /v1/statsig-proxy/flags` 查看所有功能标志的当前值

```bash
curl http://localhost:4000/v1/statsig-proxy/flags
```

返回格式：

```json
{
  "web": {
    "uniswapx": true,
    "embedded_wallet": true,
    "datadog": false,
    ...
  },
  "wallet": {
    ...
  },
  "defaults": {
    "embedded_wallet": true,
    "datadog": false,
    "uniswapx": true
  },
  "overrides": {
    "uniswapx": true
  }
}
```

## CORS 配置

代理会自动设置以下 CORS 头：

```text
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS
Access-Control-Allow-Headers: Content-Type, Authorization, statsig-api-key, X-API-Key
Access-Control-Allow-Credentials: true
```

## 请求头转发

以下请求头会被自动转发到 Statsig API：

- `Content-Type`
- `Authorization`
- `statsig-api-key`

## 错误处理

如果代理失败，会返回以下格式的错误响应：

```json
{
  "success": false,
  "error": "Statsig proxy error",
  "message": "错误详情"
}
```

## 日志

在开发环境中，所有代理请求和响应都会被记录到日志中，包括：

- 请求方法和 URL
- 目标 URL
- 响应状态码
- 错误信息（如果有）

## 功能标志优先级

功能标志的值按以下优先级确定：

1. **环境变量覆盖** (`FEATURE_FLAG_<NAME>`) - 最高优先级
2. **默认值** (`DEFAULT_FEATURE_FLAGS`) - 中等优先级
3. **false** - 默认值（如果未配置）

## 注意事项

1. **本地实现**: 这是完全本地的实现，不依赖外部 Statsig 服务
2. **功能标志同步**: 前后端的功能标志定义必须保持一致
3. **环境变量**: 使用 `FEATURE_FLAG_<FLAG_NAME>` 格式的环境变量来覆盖默认值
4. **生产环境**: 在生产环境中，前端应该直接使用 Cloudflare Gateway 的 Statsig 代理，而不是本地实现
5. **调试**: 使用 `/v1/statsig-proxy/flags` 端点查看所有功能标志的当前状态

## 测试

启动服务器后，可以通过以下方式测试：

```bash
# 获取 Client SDK Key（本地开发自动配置用）
curl http://localhost:4000/v1/statsig-proxy/sdk-config

# 测试健康检查
curl http://localhost:4000/health

# 测试 Statsig check_gate 端点
curl -X POST http://localhost:4000/v1/statsig-proxy/check_gate \
  -H "Content-Type: application/json" \
  -d '{"gateName": "uniswapx", "user": {"userID": "test-user"}}'

# 查看所有功能标志
curl http://localhost:4000/v1/statsig-proxy/flags

# 测试初始化端点
curl -X POST http://localhost:4000/v1/statsig-proxy/initialize \
  -H "Content-Type: application/json" \
  -d '{"user": {"userID": "test-user"}}'
```

## 相关文件

- `server/src/routes/statsig.ts` - Statsig 代理路由实现
- `server/src/routes/gatingFlags.ts` - 功能标志配置（与前端匹配）
- `server/src/constants.ts` - 本地 Client SDK Key 常量
- `server/src/index.ts` - 路由注册
- `packages/uniswap/src/features/gating/flags.ts` - 前端功能标志定义
- `packages/uniswap/src/features/gating/constants.ts` - 前端 LOCAL_STATSIG_CLIENT_SDK_KEY
- `packages/uniswap/src/features/gating/statsigBaseConfig.ts` - 前端 Statsig 配置
- `packages/uniswap/src/config.ts` - statsigApiKey 自动配置逻辑
