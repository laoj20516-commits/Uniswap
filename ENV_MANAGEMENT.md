# 环境变量管理最佳实践

> 规范优先级说明：本文件如与 `ENV_LAYERING_STANDARD.md` 有冲突，以 `ENV_LAYERING_STANDARD.md` 为准。

## 文件结构

```text
my-uniswap-interface-main/
├── .env.defaults          # 共享的默认配置（可提交到Git）
├── .env                   # 本地开发配置（不提交到Git）
├── .env.local             # 本地敏感信息（不提交到Git）
├── apps/web/.env          # Web应用特定配置
├── apps/extension/.env    # Extension应用特定配置
└── server/.env            # 服务器配置
```

## 文件用途

### 1. `.env.defaults` - 共享默认配置

- **用途**：包含所有子项目共享的默认环境变量
- **特点**：可以提交到Git，团队成员共享
- **内容**：
  - 域名相关配置（DOMAIN, REACT_APP_DOMAIN等）
  - 非敏感的API端点
  - 开发环境的默认值

### 2. `.env.local` - 敏感信息

- **用途**：存储API密钥、访问令牌等敏感信息
- **特点**：不提交到Git，每个开发者本地配置
- **内容**：
  - API密钥（ALCHEMY_API_KEY, INFURA_KEY等）
  - 访问令牌（WALLETCONNECT_PROJECT_ID等）
  - 其他敏感配置

### 3. `.env` - 本地开发配置

- **用途**：本地开发时的环境变量覆盖
- **特点**：不提交到Git，可覆盖默认配置

## 同步脚本使用

### 自动同步域名配置

```bash
# 同步所有域名相关的环境变量
node scripts/sync-domain-env.js
```

**功能**：

- 从 `.env.defaults` 读取 `DOMAIN` 值
- 自动同步到所有子项目的 `.env` 文件
- 生成相关的 `REACT_APP_*` 变量
- **不会覆盖敏感API密钥**

### 同步的变量列表

- `DOMAIN`
- `REACT_APP_DOMAIN`
- `REACT_APP_API_BASE_URL`
- `REACT_APP_API_BASE`
- `REACT_APP_FRONTEND_URL`
- `REACT_APP_TRADING_API_URL_OVERRIDE`
- `REACT_APP_UNISWAP_BASE_API_URL`
- `REACT_APP_UNISWAP_GATEWAY_DNS`
- `REACT_APP_AMPLITUDE_PROXY_URL`
- `REACT_APP_STATSIG_PROXY_URL`
- `REACT_APP_TEMP_API_URL`
- `REACT_APP_AWS_API_ENDPOINT`
- `REACT_APP_ANALYTICS_URL`
- `REACT_APP_ANALYTICS_PROXY_URL`
- `REACT_APP_ANALYTICS_API_URL`
- `REACT_APP_ANALYTICS_API_URL_V2`

### 敏感变量（不会被同步）

- `ALCHEMY_API_KEY`
- `APPSFLYER_API_KEY`
- `INFURA_KEY`
- `WALLETCONNECT_PROJECT_ID`
- `TRADING_API_KEY`
- `STATSIG_API_KEY`
- 等等...

## 工作流程

### 1. 新项目设置

```bash
# 1. 克隆项目
git clone <repository>

# 2. 下载敏感配置（如果有）
yarn mobile env:local:download
# 或
yarn extension env:local:download

# 3. 同步域名配置
node scripts/sync-domain-env.js
```

### 2. 修改域名

```bash
# 1. 修改 .env.defaults 中的 DOMAIN
# DOMAIN=https://your-new-domain.com

# 2. 运行同步脚本
node scripts/sync-domain-env.js
```

### 3. 添加新的环境变量

```bash
# 1. 在 .env.defaults 中添加非敏感变量
# 2. 在 .env.local 中添加敏感变量
# 3. 运行同步脚本（如果需要）
node scripts/sync-domain-env.js
```

## 安全注意事项

1. **敏感信息**：API密钥、访问令牌等必须存储在 `.env.local` 中
2. **Git提交**：确保 `.env.local` 在 `.gitignore` 中
3. **团队共享**：使用 1Password 或其他安全工具共享敏感配置
4. **CI/CD**：在部署时使用环境变量或密钥管理服务

## 故障排除

### 问题：同步脚本找不到DOMAIN变量

**解决**：确保 `.env.defaults` 文件中包含 `DOMAIN=your-domain.com`

### 问题：API密钥未生效

**解决**：检查 `.env.local` 文件是否存在并包含正确的API密钥

### 问题：某些变量未同步

**解决**：检查变量是否在敏感变量列表中，敏感变量需要手动配置

## 最佳实践

1. **单一数据源**：使用 `.env.defaults` 作为主要配置源
2. **自动同步**：定期运行同步脚本保持配置一致
3. **安全分离**：敏感信息与普通配置分离存储
4. **版本控制**：只提交非敏感配置到Git
5. **团队协作**：使用安全工具共享敏感配置
