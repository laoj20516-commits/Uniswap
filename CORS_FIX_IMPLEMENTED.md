# CORS 问题修复 - 已实现

## ✅ 已完成的更改

### 1. 更新同步脚本默认配置

**文件**: `server/scripts/sync-graphql-config.js`

将默认的 GraphQL 子图 URL 从直接访问 Graph Node 改为通过 nginx 代理访问：

```javascript
// 之前
subgraphUrl: 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v3'

// 之后
subgraphUrl: 'http://localhost/subgraphs/name/uniswap/uniswap-v3' // 通过 nginx 代理，支持 CORS
```

**优势**：

- 使用 nginx 代理，自动处理 CORS 预检请求
- 支持 Datadog 自定义请求头（`_dd-custom-header-graph-ql-operation-name` 等）
- 无需重启 Graph Node 容器

### 2. 更新前端环境变量

**文件**: `apps/web/.env`

已将以下环境变量更新为通过 nginx 代理：

- `REACT_APP_AWS_API_ENDPOINT=http://localhost/subgraphs/name/uniswap/uniswap-v3`
- `REACT_APP_UNISWAP_V3_SUBGRAPH=http://localhost/subgraphs/name/uniswap/uniswap-v3`
- `REACT_APP_UNISWAP_BASE_API_URL=http://localhost/subgraphs/name/uniswap/uniswap-v3`

## 🔧 Nginx 配置（已存在）

nginx 配置已经正确设置了 CORS 头，包括：

- `Access-Control-Allow-Origin: *`
- `Access-Control-Allow-Methods: GET, POST, OPTIONS`
- `Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key, _dd-custom-header-graph-ql-operation-name, _dd-custom-header-graph-ql-operation-type`
- 正确处理 OPTIONS 预检请求

配置文件位置：`nginx/conf.d/localhost.conf`

## 📋 下一步操作

1. **重启前端开发服务器**（如果正在运行）：

   ```bash
   # 停止当前服务器（Ctrl+C），然后重新启动
   npm start
   # 或
   yarn start
   ```

2. **验证配置**：
   - 打开浏览器开发者工具
   - 访问应用页面
   - 检查 Network 标签，确认 GraphQL 请求发送到 `http://localhost/subgraphs/name/uniswap/uniswap-v3`
   - 确认没有 CORS 错误

3. **如果仍有问题**：
   - 确保 nginx 容器正在运行：`docker compose ps`
   - 检查 nginx 日志：`docker compose logs nginx`
   - 确认前端环境变量已加载（可能需要重启开发服务器）

## 🎯 工作原理

```text
前端应用 (localhost:3000)
    ↓
发送请求到 http://localhost/subgraphs/name/uniswap/uniswap-v3
    ↓
Nginx 代理 (localhost:80)
    ↓ 添加 CORS 头
    ↓
Graph Node (localhost:8000)
```

通过 nginx 代理，所有 CORS 相关的处理都在 nginx 层面完成，Graph Node 不需要额外的 CORS 配置。

## ✨ 优势

1. **无需重启 Graph Node**：配置更改立即生效
2. **统一的 CORS 处理**：所有通过 nginx 的请求都自动获得 CORS 支持
3. **支持自定义请求头**：Datadog 监控头自动被允许
4. **易于维护**：CORS 配置集中管理在 nginx 配置文件中
