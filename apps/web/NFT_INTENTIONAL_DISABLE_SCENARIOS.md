# NFT 路由故意禁止的场景

本文档说明哪些 NFT 功能是**故意被禁止**的，以及禁止的原因。

---

## 🎯 故意禁止的核心原因

### 1. **App Store 审核要求**（主要原因）

**代码位置**: `apps/web/src/state/application/atoms.ts`

```typescript
// Motivation:
// some dapp browsers need to be able to disable the NFT portion of the app 
// in order to pass Apple's app store review
```

**原因说明**:

- ✅ **Apple App Store 审核要求**: 某些 dapp 浏览器需要禁用 NFT 功能才能通过审核
- ✅ **合规性要求**: 满足不同地区的应用商店政策
- ✅ **灵活控制**: 可以通过 URL 参数快速启用/禁用

---

## 🚫 故意禁止的 NFT 路由

当 `shouldDisableNFTRoutesAtom` 为 `true` 时，以下**所有 NFT 路由**都会被禁止：

### 被禁止的路由列表

| 路由路径 | 组件 | 禁止方式 |
|---------|------|---------|
| `/nfts` | `NFTExplore` | ✅ 路由未注册 + 页面重定向 |
| `/nfts/profile` | `NFTProfile` | ✅ 路由未注册 + 页面重定向 |
| `/nfts/collection/:contractAddress` | `NFTCollection` | ✅ 路由未注册 + 页面重定向 |
| `/nfts/collection/:contractAddress/activity` | `NFTCollection` | ✅ 路由未注册 + 页面重定向 |
| `/nfts/asset/:contractAddress/:tokenId` | `NFTAssetDetails` | ✅ 路由未注册 + 页面重定向 |

### 禁止机制

1. **路由级别禁止** (`RouteDefinitions.tsx`)

   ```typescript
   enabled: isNFTRoutesEnabled  // 返回 false 时路由不注册
   ```

2. **页面级别禁止** (所有 NFT 页面组件)

   ```typescript
   if (shouldDisableNFTRoutes) {
     return <Navigate to="/swap" replace />  // 重定向到 /swap
   }
   ```

3. **UI 级别禁止** (`MiniPortfolio.tsx`)

   ```typescript
   if (shouldDisableNFTRoutes && loggingElementName.includes('nft')) {
     return null  // NFT 标签页不渲染
   }
   ```

---

## 🔒 通过 Meta 标签故意禁止的路径

### 路径阻止机制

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

### 使用场景

**服务器端或构建时配置**:
```html
<meta property="x:blocked-paths" content="/nfts,/nfts/profile,/nfts/collection" />
```

**禁止逻辑** (`App.tsx`):

```typescript
const shouldBlockPath = isPathBlocked(pathname)
if (shouldBlockPath && pathname !== '/swap') {
  return <Navigate to="/swap" replace />  // 重定向到 /swap
}
```

**特点**:

- ✅ **最高优先级**: 在路由匹配之前执行
- ✅ **服务器端配置**: 可以通过 HTML meta 标签配置
- ✅ **批量禁止**: 可以一次禁止多个路径

---

## 📋 故意禁止的 UI 元素

### 账户抽屉中的 NFT 标签页

**文件**: `apps/web/src/components/AccountDrawer/MiniPortfolio/MiniPortfolio.tsx`

```typescript
{Pages.map(({ title, loggingElementName, key }, index) => {
  // ✅ 故意禁止：NFT 标签页不显示
  if (shouldDisableNFTRoutes && loggingElementName.includes('nft')) {
    return null
  }
  // ... 其他标签页正常显示
})}
```

**效果**:

- ✅ NFT 标签页完全隐藏
- ✅ 用户无法通过 UI 访问 NFT 功能
- ✅ 即使路由可用，用户也无法通过账户抽屉访问

---

## 🎛️ 禁止的控制方式

### 方式 1: URL 参数控制（会话级别）

```
?disableNFTs=true   → 禁止所有 NFT 路由
?disableNFTs=false  → 允许所有 NFT 路由
```

**特点**:

- ✅ 会话级别（关闭浏览器后清除）
- ✅ 快速切换
- ✅ 适合 App Store 审核场景

### 方式 2: Meta 标签配置（服务器端）

```html
<meta property="x:blocked-paths" content="/nfts,/nfts/profile" />
```

**特点**:

- ✅ 服务器端配置
- ✅ 优先级最高
- ✅ 适合批量禁止

### 方式 3: 代码默认值（永久）

```typescript
// 修改 atoms.ts 中的默认值
export const shouldDisableNFTRoutesAtom = atomWithStorage('shouldDisableNFTRoutes', true, storage)
```

**特点**:

- ✅ 永久禁用
- ✅ 需要代码修改
- ✅ 适合完全移除 NFT 功能

---

## ✅ 默认行为（不禁用）

### 默认配置

```typescript
// atoms.ts
export const shouldDisableNFTRoutesAtom = atomWithStorage('shouldDisableNFTRoutes', false, storage)
//                                                                                    ^^^^^ 默认不禁用
```

**默认状态**:

- ✅ **所有 NFT 路由默认启用**
- ✅ **NFT 标签页默认显示**
- ✅ **用户可以正常访问 NFT 功能**

---

## 📊 禁止场景总结

| 场景 | 禁止方式 | 优先级 | 持久化 |
|------|---------|--------|--------|
| **App Store 审核** | URL 参数 `?disableNFTs=true` | ⭐⭐ | sessionStorage |
| **服务器端配置** | Meta 标签 `x:blocked-paths` | ⭐⭐⭐ 最高 | HTML 配置 |
| **永久禁用** | 代码默认值 `true` | ⭐ | 代码修改 |
| **临时测试** | URL 参数（会话级别） | ⭐⭐ | sessionStorage |

---

## 🔍 代码中的禁止逻辑位置

### 核心文件

1. **Atom 定义**: `apps/web/src/state/application/atoms.ts`
   - `shouldDisableNFTRoutesAtom` 定义

2. **URL 参数处理**: `apps/web/src/pages/App.tsx`
   - 读取 `?disableNFTs` 参数
   - 设置 Atom 值
   - 路径阻止检查

3. **路由定义**: `apps/web/src/pages/RouteDefinitions.tsx`
   - `isNFTRoutesEnabled()` 函数
   - 路由 `enabled` 检查

4. **页面组件**: `apps/web/src/pages/NFTs/**/index.tsx`
   - 所有 NFT 页面组件内部检查

5. **UI 组件**: `apps/web/src/components/AccountDrawer/MiniPortfolio/MiniPortfolio.tsx`
   - NFT 标签页隐藏逻辑

6. **路径阻止**: `apps/web/src/utils/blockedPaths.ts`
   - `isPathBlocked()` 函数

---

## 💡 设计意图

### 为什么需要"故意禁止"？

1. **合规性**: 满足不同地区的应用商店审核要求
2. **灵活性**: 可以快速启用/禁用，无需代码部署
3. **用户体验**: 某些用户可能不需要 NFT 功能
4. **测试**: 方便测试禁用场景

### 禁止机制的设计原则

- ✅ **多层防护**: 路由、页面、UI 三层检查
- ✅ **优先级明确**: Meta 标签 > 路由检查 > 页面检查
- ✅ **默认启用**: 默认不禁用，需要时才禁用
- ✅ **快速响应**: 前端检查，无需等待后端

---

## 📝 总结

### 故意禁止的内容

1. ✅ **所有 NFT 路由** (`/nfts/*`)
2. ✅ **账户抽屉中的 NFT 标签页**
3. ✅ **通过 Meta 标签配置的路径**

### 禁止的原因

1. ✅ **App Store 审核要求**（主要原因）
2. ✅ **合规性要求**
3. ✅ **灵活的功能控制**

### 禁止的控制方式

1. ✅ **URL 参数** (`?disableNFTs=true`)
2. ✅ **Meta 标签** (`x:blocked-paths`)
3. ✅ **代码默认值**（永久禁用）

### 默认行为

- ✅ **默认不禁用**（`shouldDisableNFTRoutesAtom` 默认值为 `false`）
- ✅ **所有 NFT 功能默认可用**
