# x:blocked-paths Meta 标签配置说明

本文档说明 `<meta property="x:blocked-paths" content="/nfts" />` 是如何配置和注入的。

---

## 📍 配置位置

### 1. Meta 标签注入逻辑

**文件**: `apps/web/functions/components/metaTagInjector.ts`

```48:51:apps/web/functions/components/metaTagInjector.ts
    const blockedPaths = this.request.headers.get('x-blocked-paths')
    if (blockedPaths) {
      this.appendProperty(element, 'x:blocked-paths', blockedPaths)
    }
```

**工作原理**:

- ✅ 从 HTTP 请求头 `x-blocked-paths` 读取值
- ✅ 如果存在，注入到 HTML 的 `<head>` 中作为 meta 标签
- ✅ 使用 Cloudflare 的 HTMLRewriter API 进行服务器端注入

---

## 🔧 配置方式

### 方式 1: Cloudflare Transform Rules（推荐）

在 Cloudflare Dashboard 中配置 Transform Rules，为特定请求添加 HTTP 请求头：

1. 登录 Cloudflare Dashboard
2. 选择你的站点（Uniswap Interface）
3. 进入 **Rules** → **Transform Rules** → **Modify Request Header**
4. 创建新规则：
   - **Rule name**: `Add Blocked Paths Header`
   - **When**: `http.request.uri.path matches "/nfts*"`
   - **Then**:
     - **Set static**: `x-blocked-paths` = `/nfts,/nfts/profile,/nfts/collection`

**示例配置**:

```
Rule Name: Add Blocked Paths Header
When: http.request.uri.path matches "/nfts*"
Then: Set static header
  Header name: x-blocked-paths
  Value: /nfts,/nfts/profile,/nfts/collection
```

---

### 方式 2: Cloudflare Workers/Pages 环境变量

在 Cloudflare Workers/Pages 的环境变量中配置：

1. 进入 Cloudflare Dashboard
2. 选择 **Workers & Pages** → 你的项目
3. 进入 **Settings** → **Variables**
4. 添加环境变量：
   - **Variable name**: `BLOCKED_PATHS`
   - **Value**: `/nfts,/nfts/profile,/nfts/collection`

然后在代码中读取环境变量并设置请求头（需要修改代码）。

---

### 方式 3: Cloudflare Page Rules（已弃用）

⚠️ **注意**: Cloudflare Page Rules 已弃用，推荐使用 Transform Rules。

---

### 方式 4: 代码中动态设置（开发环境）

在开发环境中，可以通过修改代码来设置请求头：

**文件**: `apps/web/functions/[[index]].ts`

```typescript
export const onRequest: PagesFunction = async ({ request, next }) => {
  const requestURL = new URL(request.url)
  
  // 开发环境：手动设置 blocked paths
  if (process.env.NODE_ENV === 'development') {
    request.headers.set('x-blocked-paths', '/nfts,/nfts/profile')
  }
  
  // ... 其他代码
}
```

---

## 🔄 完整流程

```
1. 用户请求 /nfts
    ↓
2. Cloudflare Transform Rules 添加 HTTP 请求头
   x-blocked-paths: /nfts,/nfts/profile
    ↓
3. Cloudflare Functions 处理请求
   [[index]].ts → transformResponse()
    ↓
4. MetaTagInjector 读取请求头
   request.headers.get('x-blocked-paths')
    ↓
5. 注入到 HTML <head> 中
   <meta property="x:blocked-paths" content="/nfts,/nfts/profile" />
    ↓
6. 前端读取 meta 标签
   document.querySelector('meta[property="x:blocked-paths"]')
    ↓
7. isPathBlocked() 检查路径
   如果路径在 blocked paths 中 → 重定向到 /swap
```

---

## 📝 代码文件位置

### 核心文件

1. **Meta 标签注入**: `apps/web/functions/components/metaTagInjector.ts`
   - 从 HTTP 请求头读取 `x-blocked-paths`
   - 注入到 HTML `<head>` 中

2. **响应转换**: `apps/web/functions/utils/transformResponse.ts`
   - 使用 HTMLRewriter 转换响应
   - 调用 MetaTagInjector

3. **Functions 入口**: `apps/web/functions/[[index]].ts`
   - Cloudflare Functions 的主入口
   - 处理所有请求

4. **前端读取**: `apps/web/src/utils/blockedPaths.ts`
   - 从 HTML meta 标签读取 blocked paths
   - 检查当前路径是否被阻止

5. **路径阻止**: `apps/web/src/pages/App.tsx`
   - 调用 `isPathBlocked()` 检查
   - 如果被阻止，重定向到 `/swap`

---

## 🧪 测试

### 单元测试

**文件**: `apps/web/functions/components/metaTagInjector.test.ts`

```typescript
test('should pass through header blocked paths', () => {
  const request = new Request('http://localhost')
  request.headers.set('x-blocked-paths', '/')
  const injector = new MetaTagInjector({...}, request)
  injector.element(element)
  expect(element.append).toHaveBeenCalledWith(
    `<meta property="x:blocked-paths" content="/" data-rh="true">`,
    { html: true }
  )
})
```

### 本地测试

1. 启动本地开发环境：

   ```bash
   yarn start:cloud
   ```

2. 使用 curl 测试（设置请求头）：

   ```bash
   curl -H "x-blocked-paths: /nfts" http://localhost:3000/nfts
   ```

3. 检查 HTML 响应中是否包含 meta 标签：

   ```bash
   curl -H "x-blocked-paths: /nfts" http://localhost:3000/nfts | grep "x:blocked-paths"
   ```

---

## ⚙️ Cloudflare Dashboard 配置步骤

### 步骤 1: 创建 Transform Rule

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)
2. 选择你的站点
3. 进入 **Rules** → **Transform Rules**
4. 点击 **Modify Request Header**
5. 点击 **Create rule**

### 步骤 2: 配置规则

**Rule name**: `Add Blocked Paths for NFT Routes`

**When incoming requests match**:

```
(http.request.uri.path matches "/nfts*")
```

**Then**:

- **Set static**:
  - **Header name**: `x-blocked-paths`
  - **Value**: `/nfts,/nfts/profile,/nfts/collection,/nfts/collection/*,/nfts/asset/*`

### 步骤 3: 保存并部署

1. 点击 **Deploy**
2. 规则会立即生效
3. 测试访问 `/nfts`，检查 HTML 响应中的 meta 标签

---

## 📊 配置示例

### 示例 1: 禁止所有 NFT 路由

**Transform Rule 配置**:

```
Header name: x-blocked-paths
Value: /nfts,/nfts/profile,/nfts/collection,/nfts/collection/*,/nfts/asset/*
```

**结果**:

```html
<meta property="x:blocked-paths" content="/nfts,/nfts/profile,/nfts/collection,/nfts/collection/*,/nfts/asset/*" data-rh="true">
```

### 示例 2: 只禁止 NFT 探索页面

**Transform Rule 配置**:

```
Header name: x-blocked-paths
Value: /nfts
```

**结果**:

```html
<meta property="x:blocked-paths" content="/nfts" data-rh="true">
```

---

## 🔍 验证配置

### 方法 1: 检查 HTML 响应

访问被阻止的路径，查看 HTML 源码：

```bash
curl https://app.uniswap.org/nfts | grep "x:blocked-paths"
```

**预期输出**:

```html
<meta property="x:blocked-paths" content="/nfts,/nfts/profile" data-rh="true">
```

### 方法 2: 浏览器开发者工具

1. 打开浏览器开发者工具（F12）
2. 访问 `/nfts`
3. 查看 **Elements** 标签
4. 在 `<head>` 中查找 `<meta property="x:blocked-paths">`

### 方法 3: 前端控制台

在浏览器控制台中运行：

```javascript
const meta = document.querySelector('meta[property="x:blocked-paths"]')
console.log(meta?.getAttribute('content'))
// 预期输出: "/nfts,/nfts/profile,/nfts/collection"
```

---

## ⚠️ 注意事项

1. **优先级**: Meta 标签的路径阻止优先级最高，在路由匹配之前执行
2. **格式**: blocked paths 使用逗号分隔，支持通配符 `*`
3. **大小写**: HTTP 请求头名称 `x-blocked-paths` 是大小写不敏感的
4. **缓存**: Cloudflare 可能会缓存响应，修改配置后可能需要清除缓存
5. **开发环境**: 本地开发环境可能不会自动应用 Cloudflare Transform Rules

---

## 📚 相关文档

- [Cloudflare Transform Rules](https://developers.cloudflare.com/rules/transform/)
- [Cloudflare HTMLRewriter API](https://developers.cloudflare.com/workers/runtime-apis/html-rewriter/)
- [Cloudflare Pages Functions](https://developers.cloudflare.com/pages/platform/functions/)

---

## 总结

**配置位置**:

- ✅ **代码层面**: `apps/web/functions/components/metaTagInjector.ts`（读取请求头并注入）
- ✅ **配置层面**: Cloudflare Dashboard → Transform Rules（设置 HTTP 请求头）

**配置方式**:

1. ✅ **Cloudflare Transform Rules**（推荐，生产环境）
2. ✅ **环境变量**（需要代码修改）
3. ✅ **代码中动态设置**（开发环境）

**工作流程**:

```
Cloudflare Transform Rules → HTTP 请求头 → MetaTagInjector → HTML Meta 标签 → 前端读取 → 路径阻止
```
