# API Key 配置指南

## 🎯 最佳实践方案

### 方案 1: 多级环境变量 (推荐)

这是最灵活和安全的方案，支持多种环境配置：

```bash
# 生产环境 - 主要 API Key
UNISWAP_API_KEY=your_production_key_here

# 开发环境 - 备用 API Key  
UNISWAP_API_KEY_BACKUP=your_development_key_here

# 开发环境 - 公共 API Key (可选)
UNISWAP_API_KEY_PUBLIC=demo-key
```

**优先级顺序**:
1. `UNISWAP_API_KEY` (生产环境)
2. `UNISWAP_API_KEY_BACKUP` (开发/测试)
3. `UNISWAP_API_KEY_PUBLIC` (仅开发环境)

### 方案 2: 宝塔面板环境变量

在宝塔面板中配置：

1. **网站设置** → **配置文件**
2. 在 Nginx 配置中添加：
```nginx
location /api/ {
    proxy_pass http://127.0.0.1:4000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    
    # 环境变量
    proxy_set_header X-API-Key $http_x_api_key;
}
```

3. **PM2 管理器** → **环境变量**:
```bash
UNISWAP_API_KEY=your_key_here
NODE_ENV=production
```

### 方案 3: 系统环境变量

```bash
# 临时设置 (重启后失效)
export UNISWAP_API_KEY=your_key_here

# 永久设置 (添加到 ~/.bashrc 或 ~/.zshrc)
echo 'export UNISWAP_API_KEY=your_key_here' >> ~/.bashrc
source ~/.bashrc
```

### 方案 4: Docker 环境变量

```dockerfile
# Dockerfile
ENV UNISWAP_API_KEY=your_key_here
ENV NODE_ENV=production
```

```bash
# docker-compose.yml
version: '3.8'
services:
  app:
    build: .
    environment:
      - UNISWAP_API_KEY=${UNISWAP_API_KEY}
      - NODE_ENV=production
```

### 方案 5: 配置文件 (不推荐用于生产)

```javascript
// config/local.js (仅开发环境)
module.exports = {
  apiKey: 'your_key_here'
};
```

## 🔧 配置验证

### 1. 验证配置
```bash
yarn config:validate
```

### 2. 检查 API Key 状态
```bash
curl http://localhost:4000/api/image/pools/ethereum/0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8/data
```

### 3. 查看配置状态
```bash
yarn config:check
```

## 🛡️ 安全最佳实践

### 1. 环境分离
```bash
# 生产环境
UNISWAP_API_KEY=prod_key_123

# 开发环境  
UNISWAP_API_KEY_BACKUP=dev_key_456

# 测试环境
UNISWAP_API_KEY_PUBLIC=test_key_789
```

### 2. 密钥轮换
```bash
# 主密钥
UNISWAP_API_KEY=current_key

# 备用密钥 (用于轮换)
UNISWAP_API_KEY_BACKUP=backup_key
```

### 3. 访问控制
```bash
# 限制 API Key 权限
UNISWAP_API_KEY_SCOPE=read_only
UNISWAP_API_KEY_RATE_LIMIT=1000
```

## 🚀 部署检查清单

### 开发环境
- [ ] 复制 `env.example` 到 `.env`
- [ ] 配置 `UNISWAP_API_KEY_BACKUP`
- [ ] 运行 `yarn config:validate`
- [ ] 测试 API 端点

### 生产环境
- [ ] 配置 `UNISWAP_API_KEY`
- [ ] 设置 `NODE_ENV=production`
- [ ] 配置域名和 HTTPS
- [ ] 设置 PM2 环境变量
- [ ] 运行健康检查

### 宝塔面板
- [ ] 配置 Nginx 代理
- [ ] 设置 PM2 环境变量
- [ ] 配置 SSL 证书
- [ ] 设置防火墙规则

## 🔍 故障排除

### 1. API Key 无效
```bash
# 检查环境变量
echo $UNISWAP_API_KEY

# 验证配置
yarn config:validate

# 查看日志
pm2 logs uniswap-image-api
```

### 2. 请求被拒绝
```bash
# 检查 API Key 格式
# 确保没有多余的空格或换行符

# 测试 API Key
curl -H "x-api-key: your_key" \
  https://interface.gateway.uniswap.org/v1/graphql
```

### 3. 环境变量未加载
```bash
# 重启服务
pm2 restart uniswap-image-api

# 检查 PM2 环境变量
pm2 env uniswap-image-api

# 重新加载环境变量
source .env
```

## 📊 监控和维护

### 1. API 使用量监控
```bash
# 查看请求日志
pm2 logs uniswap-image-api --lines 100

# 检查错误率
grep "ERROR" logs/app.log | wc -l
```

### 2. 性能监控
```bash
# 响应时间
curl -w "@curl-format.txt" \
  http://localhost:4000/api/image/pools/ethereum/0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8
```

### 3. 定期维护
- [ ] 检查 API Key 有效期
- [ ] 监控使用量配额
- [ ] 更新备用 API Key
- [ ] 清理过期缓存

## 💡 提示和建议

1. **永远不要在代码中硬编码 API Key**
2. **使用环境变量管理敏感信息**
3. **定期轮换 API Key**
4. **监控 API 使用量**
5. **设置合理的请求限制**
6. **使用 HTTPS 传输**
7. **定期备份配置**
8. **测试降级机制** 
