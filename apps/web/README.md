# Uniswap Labs Web 界面

## 访问 Uniswap 界面

要访问 Uniswap 界面，请使用 [最新发布版本](https://github.com/Uniswap/uniswap-interface/releases/latest) 中的 IPFS 网关链接，或访问 [app.uniswap.org](https://app.uniswap.org)。

## 本地运行界面

```bash
yarn
yarn web start
```

## 环境变量配置

本项目使用自动化环境变量管理系统：

1. **主配置**：在 `.env.defaults` 中设置 `DOMAIN` 和 `PORT`
2. **自动同步**：运行 `yarn sync-env` 自动同步到所有子项目
3. **敏感信息**：在 `.env.local` 中配置 API 密钥等敏感数据

```bash
# 设置主域名
DOMAIN=https://yourdomain.com
PORT=4000

# 自动同步环境变量
yarn sync-env
```

### 开发流程

1. **克隆项目**：`git clone <repository>`
2. **安装依赖**：`yarn install`（自动同步环境变量）
3. **配置敏感信息**：在 `.env.local` 中添加 API 密钥
4. **启动开发服务器**：`yarn web start`

### 构建和部署

```bash
# 开发构建
yarn web build:development

# 生产构建
yarn web build:production
```

## 翻译设置

要让翻译功能正常工作，你需要设置 1Password，然后：

```bash
eval $(op signin)
```

登录 1Password 后：

```bash
yarn mobile env:local:download
```

这会在根目录下载一个 `.env.defaults.local` 文件。最后：

```bash
yarn web i18n:download
```

这会将翻译文件下载到 `./apps/web/src/i18n/locales/translations`。

## 访问 Uniswap V2

Uniswap 界面支持 Uniswap 协议 V2 的交换、添加流动性、移除流动性和迁移流动性。

- 在 Uniswap V2 上交换：<https://app.uniswap.org/swap?use=v2>
- 查看 V2 流动性：<https://app.uniswap.org/pools/v2>
- 添加 V2 流动性：<https://app.uniswap.org/add/v2>
- 将 V2 流动性迁移到 V3：<https://app.uniswap.org/migrate/v2>

## 访问 Uniswap V1

Uniswap V1 界面（主网和测试网）可通过 [v1.0.0 发布版本](https://github.com/Uniswap/uniswap-interface/releases/tag/v1.0.0) 链接的 IPFS 网关访问。

## 故障排除

### 环境变量问题

如果遇到环境变量问题：

1. **检查 `.env.defaults`**：确保 `DOMAIN` 和 `PORT` 设置正确
2. **运行同步**：执行 `yarn sync-env` 同步所有变量
3. **验证文件**：检查所有 `.env` 文件是否正确生成
4. **查看日志**：查看同步脚本输出是否有错误

### 常用命令

```bash
# 同步环境变量
yarn sync-env

# 自动补齐缺失变量
yarn auto-fill-env-defaults

# 检查环境变量状态
yarn postinstall
```
