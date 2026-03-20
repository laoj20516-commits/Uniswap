# TRM Labs API 配置指南

## 404 错误解决方案

如果遇到 `404 Not Found` 错误，说明 API 端点路径不正确。请按照以下步骤配置：

### 1. 检查 TRM Labs API 文档

TRM Labs API 的端点可能因版本而异。请查阅最新的 API 文档确认正确的端点路径。

### 2. 常见端点格式

根据不同的 API 版本，端点可能是：

- **POST** `/v1/addresses/screen` - 批量筛查端点
- **GET** `/v1/addresses/{address}` - 单个地址查询
- **POST** `/v1/screen` - 可能已废弃

### 3. 配置环境变量

在 `.env.defaults` 文件中设置正确的端点：

```bash
# 启用外部 TRM API
TRM_EXTERNAL_API_ENABLED=true

# 设置正确的 API 端点（根据实际文档更新）
TRM_EXTERNAL_API_URL=https://api.trmlabs.com/v1/addresses/screen

# 设置 API 密钥
TRM_EXTERNAL_API_KEY=your_api_key_here
```

### 4. 请求格式

代码已支持多种请求格式：

#### 格式 1: POST with body

```json
POST /v1/addresses/screen
{
  "address": "0x...",
  "chain": "ETHEREUM"
}
```

#### 格式 2: GET with path parameter

GET /v1/addresses/0x...

#### 格式 3: POST to /v1/screen

```json
POST /v1/screen
{
  "address": "0x..."
}
```

### 5. 响应格式

代码已支持多种响应格式：

```json
// 格式 1
{
  "block": true,
  "riskScore": 85,
  "riskCategories": ["sanctioned", "scam"]
}

// 格式 2
{
  "isBlocked": true,
  "risk": {
    "score": 85,
    "level": "high",
    "categories": ["sanctioned"]
  }
}

// 格式 3
{
  "address": {
    "risk": {
      "level": "high",
      "score": 85,
      "categories": ["sanctioned"]
    }
  }
}
```

### 6. 错误处理

当遇到 404 错误时：

1. 系统会记录详细的错误信息
2. 自动降级到链上分析
3. 不会阻止地址（返回 `block: false`）
4. 日志中会包含配置建议

### 7. 测试配置

1. 检查日志中的错误信息
2. 确认 API URL 是否正确
3. 验证 API 密钥是否有效
4. 检查网络连接

### 8. 备用方案

如果外部 API 不可用，系统会自动使用：

1. 链特定风险数据库
2. 链上分析
3. 本地白名单/黑名单

## 故障排除

### 问题：404 Not Found

**原因：**

- API 端点路径不正确
- API 版本已更新
- 端点已废弃

**解决方案：**

1. 查阅 TRM Labs 最新 API 文档
2. 更新 `TRM_EXTERNAL_API_URL` 环境变量
3. 检查 API 密钥是否有效
4. 验证网络连接

### 问题：401 Unauthorized

**原因：**

- API 密钥无效或过期
- 认证头格式不正确

**解决方案：**

1. 检查 `TRM_EXTERNAL_API_KEY` 是否正确
2. 确认 API 密钥是否已激活
3. 验证 API 密钥权限

### 问题：429 Too Many Requests

**原因：**

- API 调用频率过高
- 超出速率限制

**解决方案：**

1. 增加请求之间的延迟
2. 减少批量请求数量
3. 启用缓存以减少 API 调用

## 联系支持

如果问题持续存在，请：

1. 检查 TRM Labs 官方文档
2. 联系 TRM Labs 技术支持
3. 查看服务器日志获取详细错误信息
