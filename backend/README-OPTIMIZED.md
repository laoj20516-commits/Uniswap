# Uniswap Server - 生产环境优化版

## 🚀 优化特性

### ✅ 已实现的优化

1. **环境配置管理**
   - 统一的环境变量验证
   - 开发和生产环境配置一致性
   - 类型安全的配置管理

2. **性能优化**
   - Gzip 压缩支持
   - 智能静态文件缓存策略
   - API 响应缓存
   - 内存缓存管理

3. **安全增强**
   - 多层限流保护
   - 白名单 IP 支持
   - 增强的 CORS 配置
   - 生产环境安全检查

4. **监控和日志**
   - 结构化日志系统
   - Prometheus 指标收集
   - 请求性能监控
   - 错误追踪

5. **部署优化**
   - Docker Compose 完整环境
   - 健康检查机制
   - 优雅关闭处理
   - 自动化部署脚本

## 📋 快速开始

### 1. 环境准备

```bash
# 复制环境配置
cp env.example .env

# 编辑环境变量
nano .env
```

### 2. 使用 Docker Compose（推荐）

```bash
# 启动完整环境
docker-compose up -d

# 查看服务状态
docker-compose ps

# 查看日志
docker-compose logs -f app
```

### 3. 本地开发

```bash
# 安装依赖
yarn install

# 验证环境配置
yarn validate:env

# 启动开发服务器
yarn dev

# 健康检查
yarn health:check
```

## 🔧 配置说明

### 环境变量

| 变量名 | 说明 | 默认值 | 必需 |
| -------- | ------ | -------- | ------ |
| `NODE_ENV` | 运行环境 | `development` | ✅ |
| `PORT` | 服务器端口 | `4000` | ❌ |
| `DATABASE_URL` | 数据库连接串 | - | ✅ |
| `REDIS_HOST` | Redis 主机 | `127.0.0.1` | ❌ |
| `SESSION_SECRET` | 会话密钥 | - | ✅ |
| `ENABLE_METRICS` | 启用监控 | `true` | ❌ |
| `ENABLE_COMPRESSION` | 启用压缩 | `true` | ❌ |

### 缓存策略

- **HTML 文件**: 不缓存（SPA 路由）
- **JS/CSS 文件**: 1年缓存（文件名包含 hash）
- **图片/字体**: 1年缓存
- **API 响应**: 可配置 TTL（默认1小时）

### 限流配置

- **通用限流**: 15分钟内100个请求
- **API 限流**: 15分钟内50个请求
- **代理限流**: 1分钟内30个请求
- **静态文件**: 1分钟内100个请求

## 📊 监控和日志

### 访问监控

- **Prometheus**: <http://localhost:9090>
- **Grafana**: <http://localhost:3001> (admin/admin123)
- **应用指标**: <http://localhost:4000/metrics>

### 日志文件

- **错误日志**: `logs/error.log`
- **综合日志**: `logs/combined.log`
- **开发环境**: 控制台输出

## 🚀 生产部署

### 1. 环境配置

```bash
# 生产环境配置
NODE_ENV=production
SESSION_SECRET=your-super-secret-key-32-chars-long
DATABASE_URL=postgresql://user:pass@host:5432/db
REDIS_HOST=your-redis-host
DOMAIN=https://your-domain.com
```

### 2. 构建和部署

```bash
# 构建前端
cd ../apps/web && npm run build

# 构建服务器
cd ../../server
yarn build

# 启动生产服务器
yarn start:prod
```

### 3. Docker 部署

```bash
# 构建镜像
docker build -t uniswap-server .

# 运行容器
docker run -d \
  --name uniswap-server \
  -p 4000:4000 \
  --env-file .env \
  uniswap-server
```

## 🔍 故障排除

### 常见问题

1. **环境配置错误**

   ```bash
   yarn validate:env
   ```

2. **健康检查失败**

   ```bash
   yarn health:check
   ```

3. **数据库连接问题**

   ```bash
   # 检查数据库状态
   docker-compose ps postgres
   
   # 查看数据库日志
   docker-compose logs postgres
   ```

4. **Redis 连接问题**

   ```bash
   # 检查 Redis 状态
   docker-compose ps redis
   
   # 测试 Redis 连接
   docker-compose exec redis redis-cli ping
   ```

### 性能调优

1. **调整缓存 TTL**

   ```env
   CACHE_TTL=7200        # API 缓存 2 小时
   STATIC_CACHE_TTL=31536000  # 静态文件 1 年
   ```

2. **调整限流参数**

   ```env
   RATE_LIMIT_WINDOW_MS=1800000  # 30 分钟窗口
   RATE_LIMIT_MAX_REQUESTS=200   # 200 个请求
   ```

3. **监控配置**

   ```env
   ENABLE_METRICS=true
   LOG_LEVEL=info
   ```

## 📈 性能指标

### 监控指标

- **HTTP 请求持续时间**
- **请求总数和状态码分布**
- **活跃连接数**
- **数据库连接池状态**
- **Redis 连接状态**
- **内存使用情况**

### 性能基准

- **静态文件服务**: < 10ms
- **API 响应时间**: < 100ms
- **数据库查询**: < 50ms
- **缓存命中率**: > 80%

## 🔐 安全最佳实践

1. **生产环境必须配置**
   - 安全的 `SESSION_SECRET`
   - HTTPS 域名
   - 数据库密码
   - Redis 密码

2. **网络安全**
   - 启用 HSTS
   - 配置 CSP
   - 限制 CORS 来源
   - 启用 CSRF 保护

3. **访问控制**
   - API 密钥认证
   - 限流保护
   - IP 白名单
   - 请求大小限制

## 📝 更新日志

### v2.0.0 (当前版本)

- ✅ 统一环境配置管理
- ✅ 性能优化和缓存策略
- ✅ 监控和日志系统
- ✅ 安全增强
- ✅ Docker Compose 支持
- ✅ 健康检查和故障排除

### 计划功能

- 🔄 自动扩缩容
- 🔄 CDN 集成
- 🔄 负载均衡
- 🔄 自动备份
- 🔄 蓝绿部署
