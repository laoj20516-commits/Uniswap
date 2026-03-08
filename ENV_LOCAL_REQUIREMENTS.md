# `.env.local` 环境变量清单

本文档列出了所有需要存储在 `.env.local` 文件中的环境变量。

## 📋 变量列表（按类别）

### 🔐 区块链 RPC 提供商

#### Infura

```bash
INFURA_KEY=你的Infura项目密钥
REACT_APP_INFURA_KEY=你的Infura项目密钥
REACT_APP_INFURA_WSS=wss://mainnet.infura.io/ws/v3/你的Infura项目密钥
REACT_APP_INFURA_URL=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_RPC_URL=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_MAINNET_RPC_URL=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_PUBLIC_RPC_URL=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_RPC_URL_1=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_RPC_URL_11155111=https://sepolia.infura.io/v3/你的Infura项目密钥
```

**获取方式**：访问 [Infura](https://infura.io/) 注册并创建项目

#### Alchemy

```bash
ALCHEMY_API_KEY=你的Alchemy API密钥
REACT_APP_ALCHEMY_KEY=你的Alchemy API密钥
REACT_APP_ALCHEMY_WSS=wss://eth-mainnet.g.alchemy.com/v2/你的Alchemy API密钥
```

**获取方式**：访问 [Alchemy](https://www.alchemy.com/) 注册并创建应用

#### QuickNode

```bash
QUICKNODE_ENDPOINT_NAME=你的QuickNode端点名称
QUICKNODE_ENDPOINT_TOKEN=你的QuickNode端点令牌
REACT_APP_QUICKNODE_ENDPOINT_NAME=你的QuickNode端点名称
REACT_APP_QUICKNODE_ENDPOINT_TOKEN=你的QuickNode端点令牌
REACT_APP_QUICKNODE_URL=https://your-quicknode-endpoint.quiknode.pro/你的QuickNode端点令牌/
```

**获取方式**：访问 [QuickNode](https://www.quicknode.com/) 注册并创建端点

---

### 🔗 WalletConnect

```bash
WALLETCONNECT_PROJECT_ID=你的WalletConnect项目ID
WALLETCONNECT_PROJECT_ID_BETA=你的WalletConnect Beta项目ID（可选）
WALLETCONNECT_PROJECT_ID_DEV=你的WalletConnect开发项目ID（可选）
REACT_APP_WALLET_CONNECT_PROJECT_ID=你的WalletConnect项目ID
```

**获取方式**：访问 [WalletConnect Cloud](https://cloud.walletconnect.com/) 创建项目

---

### 🔑 API 密钥和服务

#### Uniswap API

```bash
UNISWAP_API_KEY=你的Uniswap API密钥
UNISWAP_X_API_KEY=你的Uniswap X API密钥
```

#### Trading API

```bash
TRADING_API_KEY=你的交易API密钥
REACT_APP_TRADING_API_KEY=你的交易API密钥
```

#### Analytics

```bash
REACT_APP_ANALYTICS_API_KEY=你的Analytics API密钥
```

#### Statsig

```bash
STATSIG_API_KEY=你的Statsig API密钥
REACT_APP_STATSIG_API_KEY=你的Statsig API密钥
```

#### SimpleHash

```bash
SIMPLEHASH_API_KEY=你的SimpleHash API密钥
SIMPLEHASH_API_URL=你的SimpleHash API URL
```

#### MoonPay

```bash
REACT_APP_MOONPAY_PUBLISHABLE_KEY=你的MoonPay发布密钥
```

---

### 📊 监控和分析

#### Datadog

```bash
DATADOG_CLIENT_TOKEN=你的Datadog客户端令牌
DATADOG_PROJECT_ID=你的Datadog项目ID
```

#### AppsFlyer

```bash
APPSFLYER_API_KEY=你的AppsFlyer API密钥
APPSFLYER_APP_ID=你的AppsFlyer应用ID
```

#### OneSignal

```bash
ONESIGNAL_APP_ID=你的OneSignal应用ID
```

---

### 🔒 安全和认证

```bash
SESSION_SECRET=你的会话密钥（随机字符串）
API_KEY=你的API密钥（随机字符串）
REACT_APP_API_KEY=你的前端API密钥
REACT_APP_SESSION_SECRET=你的前端会话密钥
```

**生成方式**：使用随机字符串生成器，建议至少32个字符

---

### 🗄️ 数据库

```bash
DB_USER=你的数据库用户名
DB_PASS=你的数据库密码
```

---

### 🔥 Firebase

```bash
FIREBASE_APP_CHECK_DEBUG_TOKEN=你的Firebase App Check调试令牌
```

---

### 🌐 其他服务

```bash
CROWDIN_ENTERPRISE_ACCESS_TOKEN=你的Crowdin企业访问令牌
```

---

## ⚠️ 必需 vs 可选

### ✅ 必需（核心功能）

以下变量是**必需**的，否则应用可能无法正常运行：

1. **`REACT_APP_WALLET_CONNECT_PROJECT_ID`** - WalletConnect 连接功能
2. **`REACT_APP_INFURA_KEY`** 或 **`REACT_APP_ALCHEMY_KEY`** - 区块链 RPC 连接
3. **`REACT_APP_INFURA_URL`** 或 **`REACT_APP_ALCHEMY_WSS`** - WebSocket 连接

### 📌 推荐（增强功能）

以下变量**推荐**配置，用于增强功能：

- `REACT_APP_TRADING_API_KEY` - 交易功能
- `REACT_APP_ANALYTICS_API_KEY` - 分析功能
- `REACT_APP_STATSIG_API_KEY` - 功能标志

### 🔧 可选（特定功能）

其他变量根据你使用的特定功能来决定是否需要配置。

---

## 📝 示例 `.env.local` 文件

```bash
# ============================================
# 必需配置
# ============================================

# WalletConnect
REACT_APP_WALLET_CONNECT_PROJECT_ID=你的WalletConnect项目ID

# Infura (区块链RPC)
REACT_APP_INFURA_KEY=你的Infura项目密钥
REACT_APP_INFURA_URL=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_INFURA_WSS=wss://mainnet.infura.io/ws/v3/你的Infura项目密钥
REACT_APP_RPC_URL=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_MAINNET_RPC_URL=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_PUBLIC_RPC_URL=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_RPC_URL_1=https://mainnet.infura.io/v3/你的Infura项目密钥
REACT_APP_RPC_URL_11155111=https://sepolia.infura.io/v3/你的Infura项目密钥

# ============================================
# 推荐配置
# ============================================

# Uniswap API
UNISWAP_API_KEY=你的Uniswap API密钥
UNISWAP_X_API_KEY=你的Uniswap X API密钥

# Trading API
REACT_APP_TRADING_API_KEY=你的交易API密钥

# Analytics
REACT_APP_ANALYTICS_API_KEY=你的Analytics API密钥

# Statsig
REACT_APP_STATSIG_API_KEY=你的Statsig API密钥

# ============================================
# 可选配置
# ============================================

# Alchemy (Infura的替代方案)
REACT_APP_ALCHEMY_KEY=你的Alchemy API密钥
REACT_APP_ALCHEMY_WSS=wss://eth-mainnet.g.alchemy.com/v2/你的Alchemy API密钥

# QuickNode
REACT_APP_QUICKNODE_ENDPOINT_NAME=你的QuickNode端点名称
REACT_APP_QUICKNODE_ENDPOINT_TOKEN=你的QuickNode端点令牌
REACT_APP_QUICKNODE_URL=https://your-quicknode-endpoint.quiknode.pro/你的QuickNode端点令牌/

# MoonPay
REACT_APP_MOONPAY_PUBLISHABLE_KEY=你的MoonPay发布密钥

# SimpleHash
SIMPLEHASH_API_KEY=你的SimpleHash API密钥

# 数据库
DB_USER=你的数据库用户名
DB_PASS=你的数据库密码

# 安全密钥（随机生成）
SESSION_SECRET=你的随机会话密钥
API_KEY=你的随机API密钥
REACT_APP_API_KEY=你的随机前端API密钥
REACT_APP_SESSION_SECRET=你的随机前端会话密钥
```

---

## 🚀 快速开始

1. **复制模板**：在项目根目录创建 `.env.local` 文件
2. **配置必需项**：至少配置 WalletConnect 和 RPC 提供商
3. **按需添加**：根据你使用的功能添加其他变量
4. **重启应用**：修改后需要重启开发服务器

---

## 📚 获取 API 密钥的链接

- **Infura**: <https://infura.io/>
- **Alchemy**: <https://www.alchemy.com/>
- **QuickNode**: <https://www.quicknode.com/>
- **WalletConnect**: <https://cloud.walletconnect.com/>
- **MoonPay**: <https://www.moonpay.com/>
- **SimpleHash**: <https://simplehash.com/>
- **Statsig**: <https://www.statsig.com/>
- **Datadog**: <https://www.datadoghq.com/>

---

## ⚠️ 安全提示

1. **永远不要**将 `.env.local` 提交到 Git
2. **确保** `.env.local` 在 `.gitignore` 中
3. **定期轮换**敏感密钥
4. **使用不同密钥**用于开发、测试和生产环境
