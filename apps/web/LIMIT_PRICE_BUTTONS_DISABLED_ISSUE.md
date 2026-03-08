# Limit 价格百分比按钮无法选择问题分析

## 🔍 问题描述

在 Limit 订单页面，百分比按钮（"+1%", "+5%", "+10%"）无法点击选择。

## 📍 问题位置

**文件**: `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`

**代码位置**: Line 284

```typescript
disabled={!isLimitSupportedChain || !baseCurrency || !quoteCurrency || !marketPrice}
```

## 🔎 原因分析

百分比按钮被禁用的条件包括：

1. ✅ `!isLimitSupportedChain` - 当前链不支持限价单（仅主网支持）
2. ✅ `!baseCurrency` - 没有输入货币（如 ETH）
3. ✅ `!quoteCurrency` - 没有输出货币（如 USDC）
4. ❌ **`!marketPrice`** - **没有市场价格** ← **最可能的原因**

### marketPrice 的获取逻辑

**文件**: `apps/web/src/state/limit/hooks.ts` (Line 246-361)

`marketPrice` 通过 `useMarketPriceAndFee` hook 获取，依赖于：

1. **路由 API 交易查询** (`useRoutingAPITrade`)
   - 需要查询 `tradeA` 和 `tradeB`
   - 如果交易还在加载中 → `marketPrice = undefined`
   - 如果交易查询失败 → `marketPrice = undefined`

2. **交易对象验证**

   ```typescript
   if (!tradeA || !tradeB || !isClassicTrade(tradeA) || !isClassicTrade(tradeB)) {
     return undefined
   }
   ```

3. **路由价格验证**

   ```typescript
   const priceA = tradeA.routes[0]?.midPrice
   const priceB = tradeB.routes[0]?.midPrice
   if (!priceA || !priceB) {
     return undefined
   }
   ```

## 🐛 可能的原因

### 1. 交易路由 API 还在加载中

**症状**:

- 用户刚选择货币对
- 网络请求还在进行中
- `tradeA` 或 `tradeB` 为 `undefined`

**解决方案**:

- 等待 API 响应完成
- 检查网络连接
- 查看浏览器控制台的网络请求

### 2. 交易路由 API 返回失败

**症状**:

- API 返回错误
- 交易对象不存在
- `marketPrice` 始终为 `undefined`

**检查方法**:

```javascript
// 在浏览器控制台检查
console.log('marketPrice:', marketPrice)
console.log('tradeA:', tradeA)
console.log('tradeB:', tradeB)
```

### 3. 交易对象不是 ClassicTrade 类型

**症状**:

- 交易对象存在但不是 `ClassicTrade`
- 可能是 `DutchOrderTrade` 或其他类型

**代码位置**: `apps/web/src/state/limit/hooks.ts` Line 314

```typescript
if (!tradeA || !tradeB || !isClassicTrade(tradeA) || !isClassicTrade(tradeB)) {
  return undefined
}
```

### 4. 路由不存在或没有 midPrice

**症状**:

- 交易对象存在但没有路由
- 路由存在但没有 `midPrice`

**代码位置**: `apps/web/src/state/limit/hooks.ts` Line 318-322

```typescript
const priceA = tradeA.routes[0]?.midPrice
const priceB = tradeB.routes[0]?.midPrice
if (!priceA || !priceB) {
  return undefined
}
```

## 🔧 调试步骤

### 步骤 1: 检查按钮禁用状态

在浏览器开发者工具中检查按钮元素：

```javascript
// 检查按钮的 disabled 属性
document.querySelectorAll('[class*="limit-price"]').forEach(btn => {
  console.log(btn.textContent, btn.disabled)
})
```

### 步骤 2: 检查 marketPrice

在 React DevTools 中检查组件状态：

1. 打开 React DevTools
2. 找到 `LimitPriceInputPanel` 组件
3. 检查 `marketPrice` 的值

### 步骤 3: 检查网络请求

1. 打开浏览器开发者工具 → Network 标签
2. 筛选 `/v1/quote` 请求
3. 检查请求是否成功
4. 检查响应数据

### 步骤 4: 检查控制台错误

查看浏览器控制台是否有错误信息：

- API 请求失败
- 交易对象解析错误
- 价格计算错误

## 💡 解决方案

### 方案 1: 添加加载状态提示

**文件**: `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`

```typescript
// 添加加载状态
const isMarketPriceLoading = !marketPrice && baseCurrency && quoteCurrency

// 在按钮区域显示加载提示
{isMarketPriceLoading && (
  <Text variant="body3" color="$neutral2">
    Loading market price...
  </Text>
)}
```

### 方案 2: 改进禁用逻辑

**当前代码**:

```typescript
disabled={!isLimitSupportedChain || !baseCurrency || !quoteCurrency || !marketPrice}
```

**改进后**:

```typescript
// 只有在明确失败时才禁用，加载中时显示加载状态
const isMarketPriceAvailable = marketPrice !== undefined
const isMarketPriceLoading = baseCurrency && quoteCurrency && !isMarketPriceAvailable

disabled={!isLimitSupportedChain || !baseCurrency || !quoteCurrency || (!isMarketPriceAvailable && !isMarketPriceLoading)}
```

### 方案 3: 添加错误处理

**文件**: `apps/web/src/state/limit/hooks.ts`

```typescript
// 添加错误状态
const [marketPriceError, setMarketPriceError] = useState<Error | null>(null)

// 在 useMarketPriceAndFee 中捕获错误
try {
  // ... 现有逻辑
} catch (error) {
  setMarketPriceError(error)
  return { marketPrice: undefined, fee: undefined }
}
```

### 方案 4: 添加重试机制

如果 `marketPrice` 获取失败，添加重试按钮：

```typescript
const retryMarketPrice = useCallback(() => {
  // 重新触发交易查询
  refetch()
}, [refetch])
```

## 📊 相关代码位置

### 核心文件

1. **按钮组件**:
   - `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx` (Line 277-289)
   - `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceButton.tsx` (Line 76-103)

2. **市场价格获取**:
   - `apps/web/src/state/limit/hooks.ts` (Line 246-361)
   - `useMarketPriceAndFee` hook

3. **交易路由查询**:
   - `apps/web/src/state/routing/useRoutingAPITrade.ts`
   - `useRoutingAPITrade` hook

### 禁用条件检查

```typescript
// LimitPriceInputPanel.tsx Line 284
disabled={!isLimitSupportedChain || !baseCurrency || !quoteCurrency || !marketPrice}

// 其中：
// - isLimitSupportedChain: 检查是否在主网
// - baseCurrency: 输入货币（如 ETH）
// - quoteCurrency: 输出货币（如 USDC）
// - marketPrice: 市场价格（Price 对象）
```

## 🧪 测试场景

### 测试 1: 正常情况

1. 选择 ETH/USDC 货币对
2. 等待市场价格加载完成
3. 百分比按钮应该可以点击

### 测试 2: 加载中

1. 选择货币对
2. 立即尝试点击百分比按钮
3. 按钮应该被禁用（如果 marketPrice 还未加载）

### 测试 3: API 失败

1. 模拟 API 请求失败
2. 检查按钮状态
3. 应该显示错误提示

### 测试 4: 不支持的链

1. 切换到非主网链
2. 检查按钮状态
3. 应该显示"不支持"提示

## 📝 建议的修复

### 优先级 1: 添加加载状态

用户应该知道为什么按钮被禁用：

- 如果正在加载 → 显示"加载中..."
- 如果加载失败 → 显示"获取价格失败，请重试"

### 优先级 2: 改进错误处理

捕获并显示具体的错误信息：

- API 请求失败
- 交易对象解析错误
- 价格计算错误

### 优先级 3: 添加重试机制

如果价格获取失败，允许用户手动重试。

## 🔗 相关 Issue

如果这是已知问题，可能需要：

1. 检查是否有相关的 GitHub Issue
2. 查看是否有修复计划
3. 提交新的 Issue（如果不存在）

## 总结

**问题**: 百分比按钮无法选择

**根本原因**: `marketPrice` 未定义，导致按钮被禁用

**可能原因**:

1. 交易路由 API 还在加载中
2. 交易路由 API 返回失败
3. 交易对象不是 ClassicTrade 类型
4. 路由不存在或没有 midPrice

**解决方案**:

1. 添加加载状态提示
2. 改进禁用逻辑
3. 添加错误处理
4. 添加重试机制
