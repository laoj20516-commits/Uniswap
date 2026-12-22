# Uniswap 生产环境 API 文档和使用条款

## 📋 目录

1. [使用条款和隐私政策](#使用条款和隐私政策)
2. [API 端点信息](#api-端点信息)
3. [API Key 配置](#api-key-配置)
4. [GraphQL API](#graphql-api)
5. [REST API](#rest-api)
6. [访问限制和认证](#访问限制和认证)
7. [官方文档链接](#官方文档链接)
8. [开发环境配置](#开发环境配置)

---

## 使用条款和隐私政策

### 官方链接

根据项目代码中的配置（`packages/uniswap/src/constants/urls.ts`）：

- **使用条款**: <https://uniswap.org/terms-of-service>
- **隐私政策**: <https://uniswap.org/privacy-policy>
- **帮助中心**: <https://support.uniswap.org/hc/en-us>

### 在代码中的引用

```87:89:packages/uniswap/src/constants/urls.ts
  termsOfServiceUrl: 'https://uniswap.org/terms-of-service',
  privacyPolicyUrl: 'https://uniswap.org/privacy-policy',
  chromeExtension: 'http://uniswap.org/ext',
```

这些链接在以下场景中使用：

- 移动端应用（`apps/mobile/src/screens/Onboarding/TermsOfService.tsx`）
- 扩展应用（`apps/extension/src/app/features/onboarding/Terms.tsx`）
- Web 界面（`apps/web/src/components/PrivacyPolicy.tsx`）

---

## API 端点信息

### 核心 API 基础 URL

```95:99:packages/uniswap/src/constants/urls.ts
  // Core API Urls
  apiOrigin: 'https://api.uniswap.org',
  apiBaseUrl: config.apiBaseUrlOverride || getCloudflareApiBaseUrl(),
  apiBaseUrlV2: config.apiBaseUrlV2Override || `${getCloudflareApiBaseUrl()}/v2`,
  graphQLUrl: config.graphqlUrlOverride || `${getCloudflareApiBaseUrl(TrafficFlows.GraphQL)}/v1/graphql`,
```

### 生产环境 API 端点

| 服务类型 | 基础 URL | 说明 |
| **GraphQL API** | `https://interface.gateway.uniswap.org/v1/graphql` | 主要 GraphQL 端点 |
| **API Origin** | `https://api.uniswap.org` | API 基础域名 |
| **Cloudflare Gateway** | `https://{service}.{app}.gateway.uniswap.org` | 动态生成的服务端点 |

### Cloudflare Gateway URL 生成逻辑

根据应用类型和流量类型，URL 会动态生成：

```206:208:packages/uniswap/src/constants/urls.ts
function getCloudflareApiBaseUrl(flow?: TrafficFlows): string {
  return `https://${getServicePrefix(flow)}${getCloudflarePrefix(flow)}.gateway.uniswap.org`
}
```

**应用类型前缀**：

- `interface` - Web 界面
- `ios.wallet` - iOS 钱包应用
- `android.wallet` - Android 钱包应用
- `extension` - 浏览器扩展
- `wallet` - 测试环境

**服务前缀**：

- `graphql.` - GraphQL 服务
- `metrics.` - 指标服务
- `gating.` - 功能开关服务
- `trading-api-labs.` - Trading API
- `unitags.` - Unitags 服务
- `for.` - FOR 服务
- `scantastic.` - Scantastic 服务

---

## API Key 配置

### 环境变量配置

根据 `env.defaults` 和项目代码，支持以下 API Key 配置：

```121:123:env.defaults
# Uniswap API
UNISWAP_API_KEY=
REACT_APP_UNISWAP_X_API_KEY=
```

### API Key 优先级

在 `server/src/utils/getToken.ts` 和 `server/src/utils/config.ts` 中定义了多级 API Key 配置：

1. **主要 API Key**（生产环境）: `UNISWAP_API_KEY`
2. **备用 API Key**（开发/测试环境）: `UNISWAP_API_KEY_BACKUP`
3. **公共 API Key**（仅开发环境）: `UNISWAP_API_KEY_PUBLIC` 或 `'demo-key'`

### 使用示例

```typescript
// 在请求头中添加 API Key
const headers = {
  'X-API-Key': process.env.UNISWAP_API_KEY || 'demo-key',
  'Origin': 'https://app.uniswap.org'
}
```

---

## GraphQL API

### 端点

- **生产环境**: `https://interface.gateway.uniswap.org/v1/graphql`
- **默认（回退）**: `https://api.uniswap.org/v1/graphql`

### Schema 下载

项目提供了自动下载 GraphQL Schema 的脚本：

```bash
# 从本地服务器下载
GRAPHQL_SCHEMA_URL=http://localhost:4000/v1/graphql \
node packages/uniswap/scripts/download-graphql-schema.js

# 从生产环境下载（可能需要认证）
GRAPHQL_SCHEMA_URL=https://api.uniswap.org/v1/graphql \
GRAPHQL_SCHEMA_ORIGIN=https://app.uniswap.org \
node packages/uniswap/scripts/download-graphql-schema.js
```

### 访问限制

⚠️ **注意**: 直接访问 `https://api.uniswap.org/v1/graphql` 可能会返回 `ACCESS_DENIED` 错误。

**解决方案**：

1. 使用本地服务器进行开发
2. 配置正确的 `Origin` 头（`https://app.uniswap.org`）
3. 使用 API Key 认证（如果支持）

---

## REST API

### ConnectRPC v2 端点

所有 ConnectRPC v2 端点都通过以下基础 URL 访问：

- **开发环境**: `/v2` (代理到 `http://localhost:4000`)
- **生产环境**: `https://interface.gateway.uniswap.org/v2`

### 主要服务端点

#### 1. ExploreStatsService

- `GET /v2/uniswap.explore.v1.ExploreStatsService/ExploreStats`
- `GET /v2/uniswap.explore.v1.ExploreStatsService/TokenRankings`
- `GET /v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats`

#### 2. PoolsService

- `GET /v2/pools.v1.PoolsService/ListPositions`
- `GET /v2/pools.v1.PoolsService/GetPosition`
- `GET /v2/pools.v1.PoolsService/GetPair`
- `GET /v2/pools.v1.PoolsService/ListPools`
- `GET /v2/pools.v1.PoolsService/GetRewards`

#### 3. SearchService

- `POST /v2/search.v1.SearchService/SearchTokens`

详细端点列表请参考：`packages/uniswap/src/data/rest/ENDPOINTS.md`

### Trading API

Trading API 使用独立的端点：

- **基础 URL**: `https://trading-api-labs.interface.gateway.uniswap.org`（或通过配置覆盖）
- **版本前缀**: `/v1`（生产环境）或空（测试环境）

主要端点：

- `POST /v1/quote` - 获取交易报价
- `POST /v1/swap` - 执行交换
- `GET /v1/swappable_tokens` - 获取可交换代币列表
- `GET /v1/check_approval` - 检查授权状态
- `POST /v1/lp/create` - 创建流动性池
- 等等...

详细端点列表请参考：`server/src/routes/tradingApi/README.md`

---

## 访问限制和认证

### 官方如何判断是否生产环境

Uniswap 官方通过多种机制来判断请求来源和是否允许访问：

#### 1. 环境变量判断（`NODE_ENV`）

```typescript
// 在代码中，通过 NODE_ENV 判断环境
if (process.env.NODE_ENV === 'production') {
  // 生产环境逻辑
} else {
  // 开发环境逻辑
}
```

**重要**：`NODE_ENV` 不能被手动覆盖，这是防止开发者意外将开发版本部署到生产环境。

#### 2. 请求头验证

官方会检查以下请求头来判断请求来源：

| 请求头 | 用途 | 示例值 |
| ------ | ---- | ------ |
| **`Origin`** | 请求来源域名（CORS 验证） | `https://app.uniswap.org` |
| **`Referer`** | 请求来源页面 | `https://app.uniswap.org/swap` |
| **`User-Agent`** | 客户端标识 | `Mozilla/5.0...` 或 `Uniswap-Interface/1.0` |
| **`X-API-Key`** | API 密钥（如果支持） | `your-api-key-here` |
| **`Authorization`** | Bearer Token（如果支持） | `Bearer token-here` |

#### 3. IP 地址验证

- 可能维护 IP 白名单
- 检查请求来源 IP 是否在允许列表中
- 阻止来自未授权 IP 的请求

#### 4. Cloudflare Gateway 验证

Uniswap 使用 Cloudflare Gateway，它会进行多层验证：

```206:208:packages/uniswap/src/constants/urls.ts
function getCloudflareApiBaseUrl(flow?: TrafficFlows): string {
  return `https://${getServicePrefix(flow)}${getCloudflarePrefix(flow)}.gateway.uniswap.org`
}
```

Cloudflare Gateway 会检查：

- **Origin 头**：必须是 `https://app.uniswap.org` 或允许的域名
- **请求路径**：根据应用类型（interface/wallet/extension）路由
- **速率限制**：防止滥用
- **DDoS 保护**：自动阻止恶意请求

#### 5. 应用类型识别

根据 URL 前缀识别应用类型：

- `interface.gateway.uniswap.org` - Web 界面
- `ios.wallet.gateway.uniswap.org` - iOS 钱包
- `android.wallet.gateway.uniswap.org` - Android 钱包
- `extension.gateway.uniswap.org` - 浏览器扩展

### 为什么生产环境访问不了？

#### 1. GraphQL API 访问限制

**问题**: 直接访问 `https://api.uniswap.org/v1/graphql` 返回 `ACCESS_DENIED`

**可能的原因**：

1. **Origin 头验证失败**
   - 请求必须来自 `https://app.uniswap.org`
   - 使用 `get-graphql-schema` 工具时，需要设置正确的 Origin 头

2. **缺少 API Key 认证**
   - 某些端点可能需要 API Key
   - 需要联系 Uniswap 获取 API Key

3. **IP 白名单限制**
   - 生产 API 可能只允许特定 IP 访问
   - 开发环境的 IP 不在白名单中

4. **CORS 策略**
   - 浏览器会检查 CORS 策略
   - 跨域请求可能被阻止

5. **速率限制**
   - 未认证的请求可能受到严格的速率限制
   - 频繁请求可能被临时封禁

6. **Cloudflare 保护**
   - Cloudflare Gateway 的 WAF（Web Application Firewall）规则
   - 自动阻止可疑请求

### 验证机制详解

#### 1. Origin 头验证（CORS）

```typescript
// 服务器端 CORS 配置示例
app.use(
  cors({
    origin: process.env.DOMAIN || 'http://localhost:3000',
    credentials: true,
  }),
)
```

**工作原理**：

- 浏览器发送请求时，会自动添加 `Origin` 头
- 服务器检查 `Origin` 是否在允许列表中
- 如果不在，返回 `CORS` 错误或 `ACCESS_DENIED`

**为什么命令行工具访问不了**：

- `get-graphql-schema` 等命令行工具不是浏览器
- 需要手动设置 `Origin` 头
- 即使设置了，服务器也可能只允许特定域名

#### 2. User-Agent 验证

```typescript
// 代码中设置的 User-Agent
'User-Agent': 'Uniswap-Interface/1.0'
```

**用途**：

- 识别客户端类型（浏览器/移动应用/命令行工具）
- 统计和分析
- 可能用于速率限制和访问控制

#### 3. API Key 验证

```typescript
// 服务器端 API Key 验证
export function requireApiKey(req: Request, res: Response, next: NextFunction) {
  const expectedKey = process.env.API_KEY;
  const providedKey = req.header('x-api-key');

  if (providedKey !== expectedKey) {
    return res.status(401).json({ error: 'UNAUTHORIZED' });
  }
  next();
}
```

**工作原理**：

- 客户端在请求头中添加 `X-API-Key: your-api-key`
- 服务器验证 API Key 是否有效
- 无效或缺失时返回 `401 UNAUTHORIZED`

#### 4. Cloudflare Gateway 验证流程

```text
请求流程：
1. 客户端发送请求
   ↓
2. Cloudflare Gateway 接收请求
   ↓
3. 检查 Origin 头（必须是 app.uniswap.org）
   ↓
4. 检查 User-Agent（识别应用类型）
   ↓
5. 检查 API Key（如果端点需要）
   ↓
6. 检查速率限制（防止滥用）
   ↓
7. 检查 IP 白名单（如果配置）
   ↓
8. 通过所有检查 → 转发到后端服务器
   未通过检查 → 返回 ACCESS_DENIED
```

### 为什么开发环境可以访问，生产环境不行？

#### 开发环境（本地服务器）

```typescript
// 本地服务器配置（server/src/index.ts）
app.use(
  cors({
    origin: process.env.DOMAIN || 'http://localhost:3000',  // 允许本地访问
    credentials: true,
  }),
)
```

**特点**：

- ✅ 允许 `localhost` 访问
- ✅ 没有严格的认证要求
- ✅ 主要用于开发和测试

#### 生产环境（Uniswap 官方 API）

**特点**：

- ❌ 只允许来自 `app.uniswap.org` 的请求
- ❌ 需要正确的 Origin 头
- ❌ 可能需要 API Key
- ❌ 可能有 IP 白名单
- ❌ 有严格的速率限制

### 解决方案

#### 方案 A: 使用本地服务器（推荐）

```bash
# 1. 启动本地 GraphQL 服务器
npm run dev

# 2. 从本地服务器下载 Schema
GRAPHQL_SCHEMA_URL=http://localhost:4000/v1/graphql \
node packages/uniswap/scripts/download-graphql-schema.js
```

**优势**：

- ✅ 无访问限制
- ✅ 完全控制
- ✅ 适合开发

#### 方案 B: 配置正确的请求头

```bash
# 使用正确的 Origin 头
GRAPHQL_SCHEMA_URL=https://api.uniswap.org/v1/graphql \
GRAPHQL_SCHEMA_ORIGIN=https://app.uniswap.org \
node packages/uniswap/scripts/download-graphql-schema.js
```

**注意**：即使设置了正确的 Origin 头，如果服务器有 IP 白名单或其他限制，仍然可能失败。

#### 方案 C: 使用 API Key（如果支持）

```bash
# 在环境变量中设置 API Key
export UNISWAP_API_KEY=your-api-key-here

# 使用 API Key 访问
GRAPHQL_SCHEMA_URL=https://api.uniswap.org/v1/graphql \
GRAPHQL_SCHEMA_ORIGIN=https://app.uniswap.org \
node packages/uniswap/scripts/download-graphql-schema.js
```

**如何获取 API Key**：

- 联系 Uniswap 官方
- 查看官方文档
- 申请开发者账户

### 2. REST API 认证

某些 REST API 端点可能需要认证：

```typescript
// 在请求头中添加认证信息
const headers = {
  'X-API-Key': process.env.UNISWAP_API_KEY,
  'Authorization': `Bearer ${token}`, // 如果使用 JWT
  'Origin': 'https://app.uniswap.org'
}
```

### 3. CSRF 保护

某些路由需要 CSRF Token：

```typescript
const headers = {
  'X-CSRF-Token': csrfToken,
  'Origin': 'https://app.uniswap.org'
}
```

需要 CSRF 保护的路由：

- `POST /api/permit2/submit`
- `POST /api/tron/approve`
- `POST /api/solana/approve`
- `POST /api/aptos/approve`

---

## 官方文档链接

### Uniswap 官方资源

1. **使用条款**: <https://uniswap.org/terms-of-service>
2. **隐私政策**: <https://uniswap.org/privacy-policy>
3. **帮助中心**: <https://support.uniswap.org/hc/en-us>
4. **Web 应用**: <https://app.uniswap.org>
5. **官方网站**: <https://uniswap.org>

### API 相关文档

1. **项目 API 路由文档**: `API_ROUTES.md`
2. **ConnectRPC 端点文档**: `packages/uniswap/src/data/rest/ENDPOINTS.md`
3. **Trading API 文档**: `server/src/routes/tradingApi/README.md`

### 开发文档

1. **GraphQL Schema**: `packages/uniswap/src/data/graphql/uniswap-data-api/schema.graphql`
2. **GraphQL 查询**: `packages/uniswap/src/data/graphql/uniswap-data-api/queries.graphql`
3. **Web 特定查询**: `packages/uniswap/src/data/graphql/uniswap-data-api/web/*.graphql`

---

## 开发环境配置

### 1. 环境变量配置

创建 `.env` 文件（基于 `env.defaults`）：

```bash
# GraphQL 配置
REACT_APP_UNISWAP_BASE_API_URL=http://localhost:4000
GRAPHQL_SCHEMA_URL=http://localhost:4000/v1/graphql

# API Key（如果需要）
UNISWAP_API_KEY=your-api-key-here
REACT_APP_UNISWAP_X_API_KEY=your-x-api-key-here

# Trading API
REACT_APP_TRADING_API_KEY=dev
TRADING_API_KEY=dev
```

### 2. 本地服务器配置

```bash
# 启动本地开发服务器
npm run dev

# 服务器将在 http://localhost:4000 运行
# GraphQL 端点在 http://localhost:4000/v1/graphql
```

### 3. Schema 下载配置

修改 `packages/uniswap/scripts/download-graphql-schema.js` 或使用环境变量：

```bash
# 方式 1: 环境变量
GRAPHQL_SCHEMA_URL=http://localhost:4000/v1/graphql \
node packages/uniswap/scripts/download-graphql-schema.js

# 方式 2: 修改 .env 文件
REACT_APP_UNISWAP_BASE_API_URL=http://localhost:4000
```

---

## 重要提示

### ⚠️ 生产环境访问限制

1. **GraphQL API** (`https://api.uniswap.org/v1/graphql`) 可能需要：
   - API Key 认证
   - 正确的 `Origin` 头
   - IP 白名单
   - 用户认证

2. **建议使用本地服务器**进行开发，避免生产环境的访问限制。

3. **商业使用**：某些组件使用 Business Source License，商业使用可能需要额外许可。

### ✅ 开发环境建议

1. **使用本地服务器**：启动本地 GraphQL 服务器，避免生产环境限制
2. **配置环境变量**：在 `.env` 文件中配置本地 API URL
3. **下载本地 Schema**：从本地服务器下载 Schema，而不是生产环境
4. **查看使用条款**：在使用生产 API 前，查看官方使用条款

---

## 总结

### 关键信息

| 项目 | 信息 |
| **使用条款** | <https://uniswap.org/terms-of-service> |
| **隐私政策** | <https://uniswap.org/privacy-policy> |
| **GraphQL API** | `https://interface.gateway.uniswap.org/v1/graphql` |
| **REST API v2** | `https://interface.gateway.uniswap.org/v2` |
| **API Origin** | `https://api.uniswap.org` |
| **本地开发** | `http://localhost:4000/v1/graphql` |

### 推荐做法

1. ✅ **开发环境**：使用本地服务器（`http://localhost:4000`）
2. ✅ **生产环境**：查看官方使用条款，配置正确的认证
3. ✅ **Schema 下载**：从本地服务器下载，避免 `ACCESS_DENIED` 错误
4. ✅ **API Key**：如需要，联系 Uniswap 获取 API Key

---

**最后更新**: 2024年（基于项目代码分析）

**注意**: 本文档基于项目代码分析生成，实际 API 访问限制和使用条款以 Uniswap 官方文档为准。

## 根因结论

`Invalid contract at index 23: address format does not match chain` **不是** `protectionInfo` seed、本地 `localFeeData` 或后端数据闭环的问题，而是 **前端（或 Web 专用路径）发给 GraphQL 的 `contracts[23]` 里，`chain` 与显式 `address` 编码规则不一致**。

校验发生在：

```1508:1516:backend/src/graphql/utils/validation.ts
        const rawAddr = String(contract.address).trim()
        if (!isValidAddress(rawAddr, chain)) {
          getLogger().warn(`Invalid contract at index ${i}: address format does not match chain`, {
            contract,
            chain,
            hint: chain === ChainEnum.Solana ? 'Solana expects Base58 (32-44 chars)' : 'EVM expects 0x + 40 hex',
          })
          continue
        }
```

只有 **带了非空 `address`** 且格式与 `chain` 不匹配时才会触发（原生币 `address: null/undefined` 会走 `getNativeAddress`，不会打这条 warn）。

---

## 已排除的来源

| 来源 | 结果 |
| ------ | ------ |
| `seed:local-protection-info` / `unifiedDataSource` | 无关 |
| 后端 warmup `ERC20_ADDRESSES`（91 条） | 全部通过校验；index 23 = Optimism USDT `0x94b0...`，合法 |
| chainified `tokenlist`（1135 条，全链扫描） | **0** 条 format mismatch |
| `useAllCommonBaseCurrencies`（9 条） | 不足以到 index 23 |
| 主网 bridging 列表（~11 条） | 无 format mismatch |
| Linea `59144` 桥接代币 | 前端 `toSupportedChainId` 会 **过滤掉**，不会进 `tokenProjects` |

---

## 真正的问题：前端如何拼 `contracts`

### 1. 主路径（Swap / 桥接代币选择器）

```186:206:packages/uniswap/src/features/bridging/hooks/tokens.ts
  const currencyIds = useMemo(() => {
    ...
        return isNative ? buildNativeCurrencyId(chainId) : buildCurrencyId(chainId, token.address)
      })
      .filter((id): id is string => id !== undefined)
  }, [bridgingTokens?.tokens])

  const { data: tokenProjectsData } = useTokenProjectsQuery({
    variables: { contracts: currencyIds.map((id) => currencyIdToContractInput(id)) },
```

L2（如 Base）上 `swappable_tokens` 会返回 **同链 tokenlist（最多 100 条）**，足以让 `contracts.length >= 24`，因此 **index 23 很可能出现在这条请求里**。

但本地复现：Base chainified 78 条里 index 23 是 `0x8ee73c48...`，**格式合法**。说明 **真正出错的那次请求，数组顺序/内容与纯 tokenlist 不同**（或混入了脏数据）。

### 2. 高风险：脏 `currencyId`（最可能的根因）

`currencyIdToContractInput` 只做链 ID + 地址字符串拆分，**不校验「EVM 链 + Base58」或「Solana + 0x」**：

```46:51:packages/uniswap/src/features/dataApi/utils.ts
export function currencyIdToContractInput(id: CurrencyId): ContractInput {
  const chainId = currencyIdToChain(id) ?? FALLBACK_CHAIN_ID_FOR_GQL
  return {
    chain: toGraphQLChain(chainId) ?? Chain.Ethereum,
    address: currencyIdToGraphQLAddress(id) ?? undefined,
  }
}
```

典型坏数据形态：

- `1-EPjFWdd5AufqSSqeM2q8j6S1hF5GkR4p6P4wLhM7PthU`（主网 chain + Solana 地址）→ **FAIL**
- `501-0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48`（Solana chain + EVM 地址）→ **FAIL**

这些 `currencyId` 可能来自：

- Redux **搜索历史** / **收藏**
- **`useCurrencyIdToVisibility`**（本地交易记录 `buildCurrencyId(chainId, tokenAddress)`）
- 用户手动隐藏/显示代币时的持久化 key

### 3. Web 搜索历史（已对齐 `currencyIdToContractInput`）

`apps/web/src/components/NavBar/SearchBar/RecentlySearchedAssets.ts` 构建 `contracts` 时经 `buildCurrencyId` / `buildNativeCurrencyId` → `currencyIdToContractInput`，与钱包侧 `useRecentlySearchedOptions` 一致：原生币使用 GraphQL 期望的 `address: null`，避免占位地址导致 TokenProjects 水合失败。

---

## 如何 100% 锁定是哪一条

当前终端里已没有这条 warn 的完整 payload。最快方式：

1. 浏览器 **Network** → 找 `tokenProjects` 或 `tokens` 请求  
2. 看 `variables.contracts[23]` 的 `chain` + `address`

或临时把后端 warn 日志级别调高（warn 里已有 `contract` / `chain` 字段）。

---

## 修复方向（前端/列表数据，非后端）

1. **发 GraphQL 前统一过滤**：对每条 contract 做与后端相同的 `isValidAddress(address, chain)` 检查，不合法则跳过（可在 `useTokenProjects` / `useCurrencyInfos` 入口做）。
2. **搜索历史已统一用 `currencyIdToContractInput`**（见上节 `RecentlySearchedAssets.ts`）；其它路径保持同一 helper。
3. **对持久化 `currencyId` 做校验/清理**：读取 search history、favorites、visibility 时用 `isCurrencyIdValid`（可再加强为链类型与地址编码一致）。
4. **桥接列表**：`useBridgingTokensOptions` 在 `map(currencyIdToContractInput)` 前对 `currencyIds` 过滤（unsupported chain 已过滤，但 **supported chain + wrong address encoding** 仍未过滤）。

---

**一句话**：后端校验正常；问题是 **前端组装的第 24 个 contract 把 EVM `chain` 和非 EVM 地址（或反过来）绑在了一起**，来源是 **token 列表 / 搜索历史 / 本地交易-derived 的 `currencyId`，不是 protectionInfo 本地闭环**。要精确定位，需要抓到当次 GraphQL 请求里的 `contracts[23]`。如果你愿意，我可以直接在 `useTokenProjects` 或 `validateContractInputs` 加一行可观测日志/前置过滤补丁。

已完成官方标准对齐，并打通完整闭环。变更摘要如下：

## 官方标准（单一来源）

| 层级 | 文件 | 规则 |
| ------ | ------ | ------ |
| **超时** | `resolve-e2e-urls.mjs` | dev **10 min**；production build **30 min**（仅 `PLAYWRIGHT_PRODUCTION_BUILD=1`） |
| **CLI 指引** | `e2e-official-stack-flow.mjs`（新建） | Terminal 1/2 流程、失败提示、诊断命令 |
| **复用/清理** | `playwright-e2e-reuse.cjs` | 本地默认 warm reuse，不 pre-run cleanup |
| **Trace 解析** | `trace-parse-lib.mjs` | `TRACE_DOM_PRESETS` 单一来源 |

## 完整闭环

```mermaid
flowchart LR
  T1["Terminal 1: e2e:stack"] --> OK["[Frontend] stack readiness OK"]
  OK --> PF["preflight:stack"]
  PF --> TEST["playwright:test"]
  TEST -->|fail| JSON["e2e-failure-diagnostics.json"]
  JSON --> TRACE["diagnose:trace-failure"]
  TRACE --> PF
```

**统一接入的入口：**

- `run-playwright-local.mjs` / `preflight-e2e-stack.mjs` — 同一 probe + 同一错误指引
- `wait-e2e-ready.mjs` — 超时后指向 Terminal 1 信号，而非建议加超时
- `e2e-stack-readiness-reporter.mjs` — OK 后提示 `preflight` → `test`
- `e2eFailureDiagnostics.ts` — 失败 JSON 含 `preflight:stack` + `e2e:stack` + trace 诊断

**文档同步：**

- `playwright/README.md` — 闭环图、env 表、`PLAYWRIGHT_E2E_STACK_WAIT_READY_MS` 说明
- `docs/E2E-artifacts.md` — 移除过时的 20m / `PLAYWRIGHT_WEBSERVER_FRONTEND_TIMEOUT_MS`

**测试：** 12 个 orchestration 单测全部通过（含新建 `e2e-official-stack-flow.test.cjs`）

## 官方本地工作流（最终版）

```bash
# Terminal 1 — 等到 [Frontend] stack readiness OK（首次冷启动可能 >10 min）
yarn workspace @uniswap/interface playwright:e2e:stack

# Terminal 2 — stack OK 之后
yarn workspace @uniswap/interface playwright:preflight:stack
yarn workspace @uniswap/interface playwright:test …
```

- `wait-e2e-ready`：**可选**，仅 warm/recompile（10 min）
- 首次冷启动超 10 min：**预期行为**，以 Terminal 1 为准
- CI / 无 dev 编译：`PLAYWRIGHT_PRODUCTION_BUILD=1`（30 min 含 build）
- 测试失败：`yarn playwright:diagnose:trace-failure` + run diary 里的 `e2e-failure-diagnostics-*.json`

如需验证，可在 Terminal 1 起栈后跑 `TokenDetails.tdpSwap.e2e.test.ts`。

---

## Permit2 生产闭环（三层）

CLASSIC swap 走 Permit2 时，**后端 + 前端**必须串联三层；缺任一层或 spender/命令错误会导致 `Permit2AllowanceExpired` 或 UI 卡在 `Approve and swap`。

```mermaid
sequenceDiagram
  participant UI as Interface
  participant API as Trading API
  participant Chain as Anvil / Mainnet

  UI->>API: POST /v1/quote (CLASSIC)
  API-->>UI: quote + permitData (EIP-712 PermitSingle)
  UI->>API: POST /v1/check_approval
  API-->>UI: approval tx (ERC20 approve Permit2)
  UI->>Chain: wallet send approve
  UI->>UI: eth_signTypedData_v4(permitData)
  UI->>API: POST /v1/swap (quote + signature)
  API-->>UI: swap tx (UR + PERMIT2_PERMIT 0x0a)
  UI->>Chain: wallet send swap
```

| 层 | 端点 / 动作 | 生产实现要点 |
| ---- | ------------- | -------------- |
| **1. Quote `permitData`** | `POST /v1/quote` | `classicPermitDataService.ts` — CLASSIC 响应带 `permitData`；spender = **Universal Router**（`getPermit2AllowanceSpenderAddress`），非 Permit2 合约地址 |
| **2. Approve** | `POST /v1/check_approval` → 钱包发 ERC-20 `approve` | 前端 `useTokenApprovalInfo`：`placeholderData: keepPreviousData`；**refetch 504 时仍使用 `data.approval`**，避免 `txRequest` 被清空 |
| **3. Sign + Swap `PERMIT2_PERMIT`** | 钱包 `eth_signTypedData_v4` → `POST /v1/swap` | `classicSwapPermitEncoding.ts` — UR 命令 `PERMIT2_PERMIT` (`0x0a`) 注入已签 permit |

**E2E 验证**

- Playwright：`apps/web/src/pages/Swap/Permit2.e2e.test.ts`（Cypress `permit2.test.ts` parity）
- **CI**：`yarn workspace @uniswap/interface playwright:test:permit2` — 每次冷启 Anvil + backend + frontend（`PLAYWRIGHT_PRODUCTION_BUILD=1`，`local-production-parity.yml` → `permit2-e2e`）。前端为 CRA production build + **Pages `_middleware` 同源代理**（`production-pages-static-server.mjs` → backend `:4000`），与线上 Cloudflare 一致（相对 `/api/trading`，非 bare `serve` SPA fallback）。Playwright 等 `http://127.0.0.1:18545/ready`（wallet prepare 完成），不是仅 TCP :8545。
- **本地快速迭代**：Terminal 1 `playwright:e2e:stack`，Terminal 2 `playwright:test:reuse-stack … Permit2.e2e.test.ts`；若出现 RPC 502 / `evm_mine` 超时，重启 Terminal 1 再起 Permit2

**相关单测**

- Backend：`classicPermitDataService.test.ts`, `classicSwapPermitEncoding.test.ts`, `permit2address.test.ts`
- Frontend：`useTokenApprovalInfo.test.ts` — `check_approval` refetch 504 + stale `approval` 时 `txRequest` 不丢
