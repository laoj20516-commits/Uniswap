# Uniswap 图片生成系统

## 🎯 系统概述

本系统实现了完整的 Uniswap 池子和代币图片生成功能，确保与官方 100% 一致的用户体验和 SEO 效果。

## 🚀 核心特性

### 1. 多级降级策略
```
请求 → 缓存检查 → 官方代理 → GitHub 兜底 → 本地生成 → 错误图片
  ↓        ↓         ↓          ↓         ↓         ↓
  命中     未命中     成功       成功      成功      降级
```

### 2. 智能缓存机制
- **文件系统缓存**: 本地存储生成的图片
- **缓存命中**: 响应时间 < 50ms
- **自动清理**: 定期清理过期缓存

### 3. 官方一致性
- **字体**: Inter 字体，与官方完全一致
- **布局**: 1200x630 尺寸，官方标准
- **颜色**: 从 token 图标提取主色调
- **水印**: Uniswap 官方水印

## 📁 文件结构

```
server/
├── src/
│   ├── utils/
│   │   ├── getPool.ts          # 池子数据获取
│   │   ├── getToken.ts         # 代币数据获取
│   │   ├── getRGBColor.ts      # 颜色提取
│   │   ├── generatePoolImage.ts # 池子图片生成
│   │   ├── generateTokenImage.ts # 代币图片生成
│   │   └── generateErrorImage.ts # 错误图片生成
│   ├── routes/
│   │   └── image.ts            # 图片生成路由
│   └── index.ts                # 服务器入口
├── assets/
│   └── fonts/                  # 字体文件
├── cache/                      # 缓存目录
│   ├── pool-images/           # 池子图片缓存
│   └── token-images/          # 代币图片缓存
├── test-image-api.js          # 测试脚本
└── DEPLOYMENT.md              # 部署指南
```

## 🔧 技术栈

- **Node.js**: 服务器运行环境
- **Express**: Web 框架
- **Canvas**: 图片生成
- **Axios**: HTTP 客户端
- **GraphQL**: 数据查询

## 📊 API 接口

### 池子图片
```
GET /api/image/pools/{network}/{address}
```

### 代币图片
```
GET /api/image/tokens/{network}/{address}
```

### 池子数据
```
GET /api/image/pools/{network}/{address}/data
```

### 代币数据
```
GET /api/image/tokens/{network}/{address}/data
```

## 🛠️ 快速开始

### 1. 安装依赖
```bash
yarn install
```

### 2. 配置环境变量
```bash
cp env.example .env
# 编辑 .env 文件，配置必要的环境变量
```

### 3. 启动开发服务器
```bash
yarn dev
```

### 4. 测试 API
```bash
node test-image-api.js
```

## 🚀 部署

### 宝塔面板部署
1. 上传代码到服务器
2. 配置 Nginx 代理
3. 使用 PM2 启动服务
4. 设置环境变量

详细部署步骤请参考 [DEPLOYMENT.md](./DEPLOYMENT.md)

## 📈 性能指标

- **响应时间**: 缓存命中 < 50ms，首次生成 < 2s
- **成功率**: > 99% (多级降级保证)
- **缓存命中率**: > 80% (热门池子/代币)
- **并发处理**: 支持高并发请求

## 🔍 监控和维护

### 日志监控
```bash
pm2 logs uniswap-image-api
```

### 缓存管理
```bash
# 查看缓存大小
du -sh cache/pool-images cache/token-images

# 清理缓存
rm -rf cache/pool-images/* cache/token-images/*
```

### 健康检查
```bash
curl http://localhost:4000/health
```

## 🛡️ 安全特性

- **输入验证**: 地址格式和网络参数验证
- **请求限制**: 频率限制和超时控制
- **错误处理**: 统一错误响应，不暴露敏感信息
- **日志脱敏**: 敏感信息不记录到日志

## 🔄 更新和维护

### 定期维护
- 清理过期缓存
- 更新字体和水印资源
- 监控系统性能
- 检查 API 可用性

### 故障恢复
- 自动降级机制
- 错误图片兜底
- 服务重启恢复
- 缓存重建

## 📞 支持

如有问题，请检查：
1. 环境变量配置
2. 网络连接状态
3. 缓存目录权限
4. 服务运行状态

详细故障排除请参考 [DEPLOYMENT.md](./DEPLOYMENT.md)
