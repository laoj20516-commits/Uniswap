# 后端服务器启动指南

## 问题诊断

您遇到的 404 错误是因为：

- ✅ 前端应用正在运行（端口 3000）
- ❌ 后端服务器未运行（端口 4000）
- 📝 `setupProxy.js` 配置了将 `/v1/graphql` 和 `/api/proxy/*` 代理到 `http://localhost:4000`

## 解决方案：启动后端服务器

### 方法 1：使用开发模式（推荐）

在 `server` 目录下运行：

```powershell
cd server
yarn dev
```

这将启动开发服务器，支持热重载。

### 方法 2：使用生产模式

```powershell
cd server
yarn start
```

### 方法 3：使用 Docker Compose（启动完整环境）

在项目根目录运行：

```powershell
.\start-dev.ps1
```

或：

```powershell
docker compose up -d
```

## 验证服务器是否启动

启动后，您应该看到类似以下日志：

```
[INFO] Server listening on http://localhost:4000
[INFO] GraphQL API registered at /v1/graphql
```

## 测试服务器

在浏览器或终端中测试：

```powershell
# 健康检查
Invoke-WebRequest -Uri http://localhost:4000/health

# 测试 GraphQL 端点
Invoke-WebRequest -Uri http://localhost:4000/v1/graphql -Method POST -ContentType "application/json" -Body '{"query":"{ __typename }"}'
```

## 故障排除

### 端口被占用

如果端口 4000 被占用，可以：

1. 查找占用端口的进程：

```powershell
Get-NetTCPConnection -LocalPort 4000
```

1. 修改端口（在 `.env` 文件中）：

```env
PORT=4001
```

### 数据库连接失败

确保 PostgreSQL 数据库正在运行：

```powershell
# 检查数据库是否运行
docker ps | findstr postgres
```

### 环境变量问题

确保 `server/.env` 文件存在并配置正确：

```powershell
cd server
Copy-Item env.example .env
# 然后编辑 .env 文件配置必要的环境变量
```

## 完整启动流程

1. **启动数据库（如果使用 Docker）**

   ```powershell
   docker compose up -d postgres redis
   ```

2. **启动后端服务器**

   ```powershell
   cd server
   yarn dev
   ```

3. **启动前端（如果还没有运行）**

   ```powershell
   cd apps/web
   yarn start
   ```

现在所有服务都应该正常运行了！
