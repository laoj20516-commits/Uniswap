# CORS 问题修复总结

## 🎯 问题描述

前端应用在访问GraphQL子图时遇到CORS错误：

```
Access to fetch at 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v3' from origin 'http://localhost:3000' has been blocked by CORS policy: Request header field _dd-custom-header-graph-ql-operation-name is not allowed by Access-Control-Allow-Headers in preflight response.
```

## 🔍 问题原因

1. **Datadog自定义请求头**：前端使用Datadog进行监控，会自动添加自定义请求头
   - `_dd-custom-header-graph-ql-operation-name`
   - `_dd-custom-header-graph-ql-operation-type`

2. **Graph Node CORS限制**：Graph Node默认不允许这些自定义请求头

3. **CSP限制**：Content Security Policy也需要更新以允许新的连接路径

## ✅ 解决方案

### 1. Graph Node CORS配置

#### 修改 `docker-compose.yml`

```yaml
graph-node:
  environment:
    # CORS 配置 - 允许 Datadog 自定义请求头
    GRAPH_NODE_CORS_ORIGINS: "*"
    GRAPH_NODE_CORS_HEADERS: "Content-Type,Authorization,X-API-Key,_dd-custom-header-graph-ql-operation-name,_dd-custom-header-graph-ql-operation-type"
```

#### 修改 `docker-compose.override.yml`

```yaml
graph-node:
  environment:
    # CORS 配置 - 允许 Datadog 自定义请求头
    GRAPH_NODE_CORS_ORIGINS: "*"
    GRAPH_NODE_CORS_HEADERS: "Content-Type,Authorization,X-API-Key,_dd-custom-header-graph-ql-operation-name,_dd-custom-header-graph-ql-operation-type"
```

### 2. Nginx反向代理配置

#### 生产环境：`nginx/conf.d/careervie.conf`

```nginx
# GraphQL 子图路由 - 支持 Datadog 自定义请求头
location /subgraphs/ {
    proxy_pass http://graph-node:8000/subgraphs/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    
    # CORS 配置 - 允许 Datadog 自定义请求头
    add_header Access-Control-Allow-Origin "*" always;
    add_header Access-Control-Allow-Methods "GET, POST, OPTIONS" always;
    add_header Access-Control-Allow-Headers "Content-Type, Authorization, X-API-Key, _dd-custom-header-graph-ql-operation-name, _dd-custom-header-graph-ql-operation-type" always;
    add_header Access-Control-Allow-Credentials "true" always;
    
    # 处理 OPTIONS 预检请求
    if ($request_method = 'OPTIONS') {
        add_header Access-Control-Allow-Origin "*" always;
        add_header Access-Control-Allow-Methods "GET, POST, OPTIONS" always;
        add_header Access-Control-Allow-Headers "Content-Type, Authorization, X-API-Key, _dd-custom-header-graph-ql-operation-name, _dd-custom-header-graph-ql-operation-type" always;
        add_header Access-Control-Allow-Credentials "true" always;
        add_header Content-Length 0;
        add_header Content-Type text/plain;
        return 204;
    }
}
```

#### 开发环境：`nginx/conf.d/localhost.conf`

创建了专门的本地开发配置文件，包含相同的CORS配置。

### 3. CSP配置更新

#### 前端开发环境：`apps/web/public/dev-csp.json`

```json
{
  "connectSrc": [
    "http://127.0.0.1:8545",
    "http://127.0.0.1:8546",
    "http://localhost:4000",
    "http://localhost:8000",
    "http://127.0.0.1:4000",
    "http://127.0.0.1:8000",
    "http://localhost/subgraphs/",
    "http://localhost/graphql"
  ]
}
```

#### 前端生产环境：`apps/web/public/csp.json`

添加了：

- `http://127.0.0.1:4000`
- `http://127.0.0.1:8000`
- `http://localhost/subgraphs/`
- `http://localhost/graphql`
- `https://careervie.net/subgraphs/`
- `https://careervie.net/graphql`

#### 服务器端：`server/public/csp.json`

添加了相同的GraphQL路径配置。

## 🚀 部署步骤

### 1. 重启Docker服务

```bash
# 停止所有服务
docker-compose down

# 重新启动服务
docker-compose up -d
```

### 2. 验证配置

```bash
# 检查Graph Node是否正常运行
curl -X POST http://localhost:8000/graphql \
  -H "Content-Type: application/json" \
  -d '{"query":"{ _meta { block { number } } }"}'

# 检查Nginx代理是否正常工作
curl -X POST http://localhost/subgraphs/name/uniswap/uniswap-v3 \
  -H "Content-Type: application/json" \
  -d '{"query":"{ _meta { block { number } } }"}'
```

### 3. 测试CORS预检请求

```bash
# 测试OPTIONS请求
curl -X OPTIONS http://localhost/subgraphs/name/uniswap/uniswap-v3 \
  -H "Origin: http://localhost:3000" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: Content-Type,_dd-custom-header-graph-ql-operation-name" \
  -v
```

## 📋 验证清单

- [ ] Graph Node CORS环境变量已配置
- [ ] Nginx反向代理CORS头已添加
- [ ] CSP配置已更新
- [ ] Docker服务已重启
- [ ] 前端应用可以正常访问GraphQL
- [ ] 浏览器控制台无CORS错误
- [ ] Datadog监控正常工作

## 🔧 故障排除

### 如果仍有CORS错误

1. **检查Graph Node日志**

```bash
docker-compose logs graph-node
```

1. **检查Nginx日志**

```bash
docker-compose logs nginx
```

1. **验证CORS头是否正确设置**

```bash
curl -I -X OPTIONS http://localhost/subgraphs/name/uniswap/uniswap-v3
```

1. **检查环境变量**

```bash
docker-compose exec graph-node env | grep CORS
```

## 📝 注意事项

1. **安全性**：生产环境建议将 `Access-Control-Allow-Origin` 设置为具体域名而不是 `*`
2. **性能**：Nginx代理会增加少量延迟，但提供了更好的CORS控制
3. **监控**：确保Datadog监控在修复后正常工作
4. **缓存**：清除浏览器缓存以确保新的CSP配置生效
