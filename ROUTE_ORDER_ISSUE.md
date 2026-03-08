# 路由顺序问题分析

## 🔍 问题发现

从浏览器错误来看，请求路径正确但返回404。检查路由注册顺序后，发现了一个潜在问题。

## 📋 当前路由顺序

```typescript
// Line 255-300: /api/proxy 路由
app.use('/api/proxy', tradingApiRouter)
app.use('/api/proxy', proxyRouter)
// ... 其他 /api/proxy 路由

// Line 341-351: /v1/graphql 路由
app.use('/v1/graphql', cors(), express.json(), apolloMiddleware)

// Line 383-384: 健康检查
app.get(['/health', '/healthz'], ...)

// Line 387-389: /api 兜底路由（返回404）
app.use('/api', (req, res) => {
  res.status(404).json({ ... })
})

// Line 391-393: 静态文件服务
app.use(express.static(webBuildPath))

// Line 396-402: 通配符路由（只处理 GET 请求）
app.get('*', (req, res) => {
  if (!req.originalUrl.startsWith('/api/')) {
    res.sendFile(...)
  } else {
    res.status(404).json({ ... })
  }
})
```

## ⚠️ 潜在问题

### 问题 1: 静态文件服务可能拦截请求

`express.static` 在 `/v1/graphql` 路由之后注册，理论上不应该影响。但是，如果静态文件服务匹配了路径，可能会返回404。

### 问题 2: Apollo Middleware 实现

Apollo Server 的中间件实现可能有问题。让我检查一下 `getApolloMiddleware` 的实现。

## 🔧 解决方案

### 方案 1: 检查 Apollo Middleware 是否正确处理请求

Apollo Middleware 应该只处理 POST 请求到 `/v1/graphql`，但如果实现有问题，可能不会正确响应。

### 方案 2: 检查代理配置

前端代理配置看起来是正确的，但可能需要验证代理是否真正工作。

### 方案 3: 添加调试日志

在 Apollo Middleware 中添加日志，确认请求是否到达中间件。

## 📝 建议的调试步骤

1. 在后端添加日志，确认请求是否到达 `/v1/graphql` 路由
2. 检查 Apollo Middleware 是否正确处理请求
3. 验证代理配置是否正常工作
4. 检查是否有其他中间件拦截了请求
