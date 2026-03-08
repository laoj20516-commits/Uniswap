# NFT 路由禁用机制详解

本文档详细说明 NFT 路由的禁用机制，包括三种不同的禁用方式及其协同工作方式。

---

## ⚠️ 重要说明：纯前端功能开关

**NFT 路由禁用机制完全由前端控制，后端不参与。**

- ✅ **前端功能开关**: `shouldDisableNFTRoutesAtom` 完全负责 NFT 功能的启动和关闭
- ❌ **后端不参与**: 后端 API 不检查或控制 NFT 路由
- ❌ **Statsig 不参与**: Statsig 功能开关服务中没有 NFT 路由相关的开关
- ✅ **纯前端机制**: 所有禁用逻辑都在前端执行

**设计原因**:

- 满足 App Store 审核要求（某些 dapp 浏览器需要禁用 NFT 功能）
- 灵活控制，无需后端部署
- 快速响应，无需等待后端 API 调用

---

## 概述

NFT 路由禁用机制采用**三层防护**设计，确保在不同场景下都能正确禁用 NFT 功能：

1. **路由级别禁用** - 在路由定义中通过 `enabled` 函数控制
2. **页面级别禁用** - 在页面组件内部检查并重定向
3. **UI 级别禁用** - 在账户抽屉中隐藏 NFT 标签页

---

## 1. 路由级别禁用：`shouldDisableNFTRoutesAtom`

### Atom 定义

**文件**: `apps/web/src/state/application/atoms.ts`

```typescript
import { atomWithStorage, createJSONStorage } from 'jotai/utils'

const storage = createJSONStorage(() => sessionStorage)
export const shouldDisableNFTRoutesAtom = atomWithStorage('shouldDisableNFTRoutes', false, storage)
```

**要点**：

- ✅ 使用 `sessionStorage` 持久化（会话级别，关闭浏览器后清除）
- ✅ 默认值为 `false`（不禁用）
- ✅ 用于满足 App Store 审核要求
- ✅ 通过 URL 参数 `?disableNFTs=true/false` 控制

### URL 参数控制

**文件**: `apps/web/src/pages/App.tsx`

```typescript
const [searchParams] = useSearchParams()
useEffect(() => {
  if (searchParams.get('disableNFTs') === 'true') {
    setShouldDisableNFTRoutes(true)
  } else if (searchParams.get('disableNFTs') === 'false') {
    setShouldDisableNFTRoutes(false)
  }
}, [searchParams, setShouldDisableNFTRoutes])
```

**使用方式**：

- `?disableNFTs=true` - 禁用 NFT 功能
- `?disableNFTs=false` - 启用 NFT 功能
- 无参数 - 使用默认值（不禁用）

### 路由定义中的应用

**文件**: `apps/web/src/pages/RouteDefinitions.tsx`

```typescript
// 检查 NFT 路由是否应该启用
function isNFTRoutesEnabled(): boolean {
  try {
    const stored = sessionStorage.getItem('shouldDisableNFTRoutes')
    if (stored === null) {
      return true // 默认启用
    }
    const parsed = JSON.parse(stored)
    return parsed !== true
  } catch {
    return true // 出错时默认启用
  }
}

// NFT 路由定义
createRouteDefinition({
  path: '/nfts',
  getElement: () => <NFTExplore />,
  enabled: isNFTRoutesEnabled, // ✅ 路由级别检查
}),
createRouteDefinition({
  path: '/nfts/profile',
  getElement: () => <NFTProfile />,
  enabled: isNFTRoutesEnabled, // ✅ 路由级别检查
}),
// ... 其他 NFT 路由
```

**工作原理**：

- 当 `shouldDisableNFTRoutesAtom` 为 `true` 时，`isNFTRoutesEnabled()` 返回 `false`
- 路由的 `enabled` 函数返回 `false` 时，路由不会被注册
- 访问 `/nfts` 等路径会匹配到通配符路由 `*`，重定向到 `/not-found`

**效果**：

- ✅ 路由级别完全禁用，路由根本不会被注册
- ✅ 即使直接访问 URL，也无法访问 NFT 页面

---

## 2. 页面级别禁用：组件内部检查

### 页面组件实现

**文件**: `apps/web/src/pages/NFTs/NFTExplore/index.tsx`

```typescript
export default function NFTExplore() {
  const shouldDisableNFTRoutes = useDisableNFTRoutes()
  
  if (shouldDisableNFTRoutes) {
    return <Navigate to="/swap" replace /> // ✅ 页面级别重定向
  }
  
  // ... 正常渲染
}
```

**文件**: `apps/web/src/pages/NFTs/NFTProfile/index.tsx`

```typescript
export default function NFTProfile() {
  const shouldDisableNFTRoutes = useDisableNFTRoutes()
  
  if (shouldDisableNFTRoutes) {
    return <Navigate to="/swap" replace /> // ✅ 页面级别重定向
  }
  
  // ... 正常渲染
}
```

**工作原理**：

- 即使路由被注册（`enabled` 返回 `true`），页面组件内部也会检查
- 如果 `shouldDisableNFTRoutes` 为 `true`，立即重定向到 `/swap`
- 这是**双重保护**，确保即使路由被意外注册，页面也不会显示

**效果**：

- ✅ 双重保护机制
- ✅ 即使路由被注册，页面也会重定向
- ✅ 用户体验：快速重定向，不会看到 NFT 内容

---

## 3. UI 级别禁用：账户抽屉中的 NFT 标签页

### MiniPortfolio 组件

**文件**: `apps/web/src/components/AccountDrawer/MiniPortfolio/MiniPortfolio.tsx`

```typescript
const shouldDisableNFTRoutes = useDisableNFTRoutes()

return (
  <Nav>
    {Pages.map(({ title, loggingElementName, key }, index) => {
      // ✅ UI 级别检查：隐藏 NFT 标签页
      if (shouldDisableNFTRoutes && loggingElementName.includes('nft')) {
        return null // 不渲染 NFT 标签页
      }
      // ... 渲染其他标签页
    })}
  </Nav>
)
```

**工作原理**：

- 在账户抽屉的导航栏中，检查 `shouldDisableNFTRoutes`
- 如果为 `true`，NFT 标签页不会被渲染
- 用户无法通过 UI 访问 NFT 功能

**效果**：

- ✅ 用户界面中完全隐藏 NFT 标签页
- ✅ 即使路由可用，用户也无法通过 UI 访问

---

## 4. 路径阻止机制：`isPathBlocked`

### 实现

**文件**: `apps/web/src/utils/blockedPaths.ts`

```typescript
export function isPathBlocked(pathname: string) {
  const blockedPaths = document
    .querySelector('meta[property="x:blocked-paths"]')
    ?.getAttribute('content')
    ?.split(',')
  return blockedPaths?.includes(pathname) ?? false
}
```

**配置方式**：

```html
<meta property="x:blocked-paths" content="/nfts,/nfts/profile,/nfts/collection" />
```

### 在 App.tsx 中的应用

**文件**: `apps/web/src/pages/App.tsx`

```typescript
const shouldBlockPath = isPathBlocked(pathname)
if (shouldBlockPath && pathname !== '/swap') {
  return <Navigate to="/swap" replace /> // ✅ 路径级别阻止
}
```

**工作原理**：

- 从 HTML `<meta>` 标签读取被阻止的路径列表
- 如果当前路径在被阻止列表中，重定向到 `/swap`
- 这是**最优先**的检查，在路由匹配之前执行

**效果**：

- ✅ 服务器端或构建时配置
- ✅ 优先级最高，在路由匹配前执行
- ✅ 可以动态配置，无需修改代码

---

## 三层防护机制协同工作

### 执行顺序

```
用户访问 /nfts
    ↓
1. isPathBlocked 检查（最高优先级）
    ├─ 如果被阻止 → 重定向到 /swap ✅
    └─ 如果未阻止 → 继续
    ↓
2. 路由 enabled 检查
    ├─ 如果 disabled → 路由未注册 → 匹配到 * → /not-found ✅
    └─ 如果 enabled → 路由已注册 → 继续
    ↓
3. 页面组件内部检查
    ├─ 如果 disabled → 重定向到 /swap ✅
    └─ 如果 enabled → 正常渲染
    ↓
4. UI 组件检查（账户抽屉）
    ├─ 如果 disabled → NFT 标签页不显示 ✅
    └─ 如果 enabled → 正常显示
```

### 防护层级

| 层级 | 机制 | 优先级 | 作用范围 | 配置方式 |
|------|------|--------|---------|---------|
| **1. 路径阻止** | `isPathBlocked` | ⭐⭐⭐ 最高 | 所有 NFT 路径 | HTML meta 标签 |
| **2. 路由禁用** | `enabled: isNFTRoutesEnabled` | ⭐⭐ 高 | 路由注册 | sessionStorage + URL 参数 |
| **3. 页面重定向** | 组件内部检查 | ⭐ 中 | 页面渲染 | sessionStorage + URL 参数 |
| **4. UI 隐藏** | MiniPortfolio 检查 | ⭐ 低 | UI 显示 | sessionStorage + URL 参数 |

---

## 使用场景

### 场景 1: App Store 审核

**需求**: 在 App Store 审核时禁用 NFT 功能

**实现**:
```html
<!-- 在 HTML 中添加 -->
<meta property="x:blocked-paths" content="/nfts,/nfts/profile,/nfts/collection" />
```

**效果**:

- ✅ 所有 NFT 路径被阻止
- ✅ 用户无法访问 NFT 页面
- ✅ 无需修改代码

### 场景 2: 临时禁用（会话级别）

**需求**: 在当前会话中临时禁用 NFT 功能

**实现**:
```
访问: https://app.uniswap.org/?disableNFTs=true
```

**效果**:

- ✅ 当前会话中禁用 NFT
- ✅ 关闭浏览器后自动恢复
- ✅ 不影响其他用户

### 场景 3: 永久禁用（需要代码修改）

**需求**: 永久禁用 NFT 功能

**实现**:

```typescript
// 修改 atoms.ts
export const shouldDisableNFTRoutesAtom = atomWithStorage('shouldDisableNFTRoutes', true, storage)
```

**效果**:

- ✅ 默认禁用 NFT
- ✅ 用户无法通过 URL 参数启用
- ✅ 需要代码修改

---

## 当前实现状态

### ✅ 已实现的路由

| 路径 | 组件 | 禁用检查 |
|------|------|---------|
| `/nfts` | `NFTExplore` | ✅ enabled + 组件内部 |
| `/nfts/profile` | `NFTProfile` | ✅ enabled + 组件内部 |
| `/nfts/collection/:contractAddress` | `NFTCollection` | ✅ enabled + 组件内部 |
| `/nfts/collection/:contractAddress/activity` | `NFTCollection` | ✅ enabled + 组件内部 |
| `/nfts/asset/:contractAddress/:tokenId` | `NFTAssetDetails` | ✅ enabled + 组件内部 |

### ✅ 已实现的禁用机制

1. ✅ **路由级别**: `enabled: isNFTRoutesEnabled`
2. ✅ **页面级别**: 组件内部 `useDisableNFTRoutes()` 检查
3. ✅ **UI 级别**: MiniPortfolio 中隐藏 NFT 标签页
4. ✅ **路径阻止**: `isPathBlocked` 检查（如果配置了 meta 标签）

---

## 测试禁用机制

### 测试路由级别禁用

```bash
# 1. 访问应用并添加参数
https://app.uniswap.org/?disableNFTs=true

# 2. 尝试访问 NFT 路由
https://app.uniswap.org/nfts
# 预期: 重定向到 /not-found（因为路由未注册）

# 3. 检查 sessionStorage
sessionStorage.getItem('shouldDisableNFTRoutes')
# 预期: "true"
```

### 测试页面级别禁用

```bash
# 1. 手动设置 sessionStorage（绕过路由检查）
sessionStorage.setItem('shouldDisableNFTRoutes', 'true')

# 2. 如果路由被注册，访问页面
https://app.uniswap.org/nfts/profile
# 预期: 重定向到 /swap（页面组件检查）
```

### 测试路径阻止

```html
<!-- 在 HTML 中添加 -->
<meta property="x:blocked-paths" content="/nfts" />
```

```bash
# 访问被阻止的路径
https://app.uniswap.org/nfts
# 预期: 重定向到 /swap（isPathBlocked 检查）
```

---

## 总结

### 三层防护机制

1. **路径阻止** (`isPathBlocked`) - 最高优先级，服务器端配置
2. **路由禁用** (`enabled` 函数) - 路由级别，sessionStorage 控制
3. **页面重定向** (组件内部) - 页面级别，双重保护
4. **UI 隐藏** (MiniPortfolio) - UI 级别，用户体验优化

### 设计优势

- ✅ **多层防护**: 即使一层失效，其他层仍能保护
- ✅ **灵活配置**: 支持 URL 参数、meta 标签、代码配置
- ✅ **用户体验**: 快速重定向，不会显示错误页面
- ✅ **审核友好**: 满足 App Store 审核要求
- ✅ **代码保持**: 无需删除 NFT 代码，只需禁用

### 实际应用

- **开发环境**: 默认启用，方便开发测试
- **生产环境**: 可通过 meta 标签或 URL 参数控制
- **App Store 审核**: 使用 meta 标签或 URL 参数禁用
- **特定用户**: 通过 URL 参数为特定用户禁用

---

## 架构说明

### 前端功能开关架构

```
用户访问 /nfts
    ↓
前端功能开关检查（shouldDisableNFTRoutesAtom）
    ├─ 存储在 sessionStorage
    ├─ 通过 URL 参数 ?disableNFTs=true 控制
    └─ 完全由前端控制，无需后端参与
    ↓
路由/页面/UI 三层防护机制
    ├─ 路由级别：enabled 函数检查
    ├─ 页面级别：组件内部检查
    └─ UI 级别：MiniPortfolio 隐藏
```

### 后端不参与的原因

1. **性能**: 前端检查更快，无需等待网络请求
2. **灵活性**: 可以快速切换，无需后端部署
3. **审核要求**: App Store 审核需要快速响应，前端控制更合适
4. **用户体验**: 前端重定向更流畅，不会出现加载延迟

### Statsig 功能开关对比

| 功能 | Statsig 功能开关 | NFT 路由禁用 |
|------|----------------|-------------|
| **控制范围** | 功能特性（如 UniswapX、EmbeddedWallet） | NFT 路由访问 |
| **配置方式** | Statsig 平台配置 | sessionStorage + URL 参数 |
| **后端参与** | ✅ 后端代理 Statsig API | ❌ 纯前端控制 |
| **使用场景** | 功能灰度发布、A/B 测试 | App Store 审核、临时禁用 |
| **响应速度** | 需要网络请求 | 即时响应 |

**注意**: Statsig 中有 `SelfReportSpamNFTs` 功能开关，但这是用于"报告垃圾 NFT"的功能，不是用于控制 NFT 路由的。

---

## 相关文件

- `apps/web/src/state/application/atoms.ts` - Atom 定义（前端功能开关）
- `apps/web/src/pages/App.tsx` - URL 参数处理和路径阻止
- `apps/web/src/pages/RouteDefinitions.tsx` - 路由定义和 enabled 检查
- `apps/web/src/pages/NFTs/**/index.tsx` - 页面组件内部检查
- `apps/web/src/components/AccountDrawer/MiniPortfolio/MiniPortfolio.tsx` - UI 级别隐藏
- `apps/web/src/utils/blockedPaths.ts` - 路径阻止实现
- `apps/web/src/hooks/useDisableNFTRoutes.ts` - Hook 封装

### 后端文件（不参与 NFT 路由控制）

- `server/src/graphql/resolvers/QueryResolver.ts` - NFT GraphQL 查询（不检查路由禁用）
- `server/src/routes/statsig.ts` - Statsig 功能开关代理（不包含 NFT 路由开关）
