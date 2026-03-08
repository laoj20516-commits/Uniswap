# Limit 价格加载状态和错误处理实现

## ✅ 已实现的功能

### 1. 添加加载状态提示

**实现位置**: `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`

**功能**:

- ✅ 当市场价格正在加载时，显示 "Loading market price..." 提示
- ✅ 提示显示在百分比按钮下方

**代码**:

```typescript
{isMarketPriceLoading && baseCurrency && quoteCurrency && (
  <Text variant="body3" color="$neutral2" mt="$spacing4">
    {t('swap.limit.loadingMarketPrice') || 'Loading market price...'}
  </Text>
)}
```

### 2. 改进禁用逻辑

**实现位置**: `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`

**改进**:

- ✅ 区分加载中与失败状态
- ✅ 加载中时按钮不禁用（允许用户看到加载提示）
- ✅ 只有在明确失败时才禁用按钮

**原逻辑**:

```typescript
disabled={!isLimitSupportedChain || !baseCurrency || !quoteCurrency || !marketPrice}
```

**新逻辑**:

```typescript
disabled={
  !isLimitSupportedChain ||
  !baseCurrency ||
  !quoteCurrency ||
  (!marketPrice && !isMarketPriceLoading)  // 只有在非加载状态下才禁用
}
```

### 3. 添加错误处理

**实现位置**:

- `apps/web/src/state/limit/hooks.ts` - 错误检测逻辑
- `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx` - 错误显示

**功能**:

- ✅ 检测多种错误情况：
  - API 请求失败 (`TradeState.INVALID`)
  - 未找到路由 (`TradeState.NO_ROUTE_FOUND`)
  - 不支持的交易类型
  - 缺少价格数据
- ✅ 显示具体的错误信息

**错误显示**:

```typescript
{marketPriceError && !isMarketPriceLoading && baseCurrency && quoteCurrency && (
  <Text variant="body3" color="$critical" mt="$spacing4">
    {marketPriceError}
  </Text>
)}
```

## 📝 代码更改详情

### 1. Hook 层更改 (`apps/web/src/state/limit/hooks.ts`)

#### 添加 TradeState 导入

```typescript
import {
  LimitOrderTrade,
  RouterPreference,
  SubmittableTrade,
  SwapFeeInfo,
  TradeState,  // ✅ 新增
  WrapInfo,
} from 'state/routing/types'
```

#### 更新 useMarketPriceAndFee 返回类型

```typescript
function useMarketPriceAndFee(
  inputCurrency: Currency | undefined,
  outputCurrency: Currency | undefined,
): {
  marketPrice?: Price<Currency, Currency>
  fee?: SwapFeeInfo
  isLoading: boolean      // ✅ 新增
  error?: string         // ✅ 新增
}
```

#### 添加加载状态检测

```typescript
const isLoading = useMemo(() => {
  if (skip) {
    return false
  }
  return (
    stateA === TradeState.LOADING ||
    stateB === TradeState.LOADING ||
    (!tradeA && stateA !== TradeState.NO_ROUTE_FOUND && stateA !== TradeState.INVALID) ||
    (!tradeB && stateB !== TradeState.NO_ROUTE_FOUND && stateB !== TradeState.INVALID)
  )
}, [skip, stateA, stateB, tradeA, tradeB])
```

#### 添加错误检测

```typescript
const error = useMemo(() => {
  if (skip) {
    return undefined
  }
  // Check for errors in trade states
  if (stateA === TradeState.INVALID || stateB === TradeState.INVALID) {
    return 'Failed to fetch market price'
  }
  if (stateA === TradeState.NO_ROUTE_FOUND || stateB === TradeState.NO_ROUTE_FOUND) {
    return 'No route found for this currency pair'
  }
  // ... 更多错误检测逻辑
  return undefined
}, [skip, stateA, stateB, tradeA, tradeB, inputCurrency, outputCurrency])
```

#### 更新 LimitInfo 类型

```typescript
export type LimitInfo = {
  currencyBalances: { [field in CurrencyField]?: CurrencyAmount<Currency> }
  parsedAmounts: { [field in CurrencyField]?: CurrencyAmount<Currency> }
  parsedLimitPrice?: Price<Currency, Currency>
  limitOrderTrade?: LimitOrderTrade
  marketPrice?: Price<Currency, Currency>
  fee?: SwapFeeInfo
  isMarketPriceLoading?: boolean  // ✅ 新增
  marketPriceError?: string       // ✅ 新增
}
```

### 2. 组件层更改 (`apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`)

#### 添加导入

```typescript
import { useTranslation } from 'react-i18next'  // ✅ 新增
import { Flex, Text } from 'ui/src'              // ✅ 新增
```

#### 获取加载和错误状态

```typescript
const {
  derivedLimitInfo: {
    parsedLimitPrice,
    marketPrice: tradeMarketPrice,
    isMarketPriceLoading,  // ✅ 新增
    marketPriceError,      // ✅ 新增
  },
  setLimitState,
  limitState: { limitPrice, limitPriceInverted },
} = useLimitContext()
```

#### 更新禁用逻辑

```typescript
disabled={
  !isLimitSupportedChain ||
  !baseCurrency ||
  !quoteCurrency ||
  (!marketPrice && !isMarketPriceLoading)  // ✅ 改进：加载中不禁用
}
```

#### 添加 UI 提示

```typescript
<Flex flexDirection="column" gap="$spacing4" flex={1}>
  <Row gap="sm">
    {/* 按钮 */}
  </Row>
  {/* ✅ 加载状态提示 */}
  {isMarketPriceLoading && baseCurrency && quoteCurrency && (
    <Text variant="body3" color="$neutral2" mt="$spacing4">
      {t('swap.limit.loadingMarketPrice') || 'Loading market price...'}
    </Text>
  )}
  {/* ✅ 错误状态提示 */}
  {marketPriceError && !isMarketPriceLoading && baseCurrency && quoteCurrency && (
    <Text variant="body3" color="$critical" mt="$spacing4">
      {marketPriceError}
    </Text>
  )}
</Flex>
```

## 🎯 用户体验改进

### 之前

- ❌ 按钮在加载时被禁用，用户不知道为什么
- ❌ 没有加载提示
- ❌ 错误时没有具体信息

### 之后

- ✅ 加载时显示 "Loading market price..." 提示
- ✅ 按钮在加载中不禁用（但实际功能仍需要 marketPrice）
- ✅ 错误时显示具体错误信息
- ✅ 用户可以清楚地知道当前状态

## 🧪 测试场景

### 测试 1: 正常加载

1. 选择货币对（如 ETH/USDC）
2. **预期**: 显示 "Loading market price..." 提示
3. **预期**: 按钮在加载中不禁用
4. **预期**: 价格加载完成后，提示消失，按钮可用

### 测试 2: 加载失败

1. 模拟 API 请求失败
2. **预期**: 显示错误信息 "Failed to fetch market price"
3. **预期**: 按钮被禁用

### 测试 3: 无路由

1. 选择没有交易路由的货币对
2. **预期**: 显示错误信息 "No route found for this currency pair"
3. **预期**: 按钮被禁用

### 测试 4: 不支持的链

1. 切换到非主网链
2. **预期**: 按钮被禁用（因为 `!isLimitSupportedChain`）
3. **预期**: 不显示加载/错误提示（因为链不支持）

## 📊 错误类型

| 错误类型 | 错误消息 | 触发条件 |
| API 失败 | "Failed to fetch market price" | `TradeState.INVALID` |
| 无路由 | "No route found for this currency pair" | `TradeState.NO_ROUTE_FOUND` |
| 不支持类型 | "Unsupported trade type" | 交易不是 `ClassicTrade` |
| 缺少数据 | "Missing price data" | 路由没有 `midPrice` |

## 🔗 相关文件

1. **Hook 实现**: `apps/web/src/state/limit/hooks.ts`
   - `useMarketPriceAndFee` - 添加加载和错误状态
   - `useDerivedLimitInfo` - 返回新字段

2. **组件实现**: `apps/web/src/components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx`
   - 显示加载提示
   - 显示错误提示
   - 改进禁用逻辑

3. **类型定义**: `apps/web/src/state/limit/hooks.ts`
   - `LimitInfo` - 添加新字段类型

## ✅ 完成状态

- ✅ 添加加载状态提示
- ✅ 改进禁用逻辑（区分加载中与失败）
- ✅ 添加错误处理（显示具体错误信息）
- ✅ 所有 lint 错误已修复
- ✅ 代码已通过类型检查

## 📝 后续优化建议

1. **国际化**: 添加翻译键 `swap.limit.loadingMarketPrice`
2. **重试机制**: 添加重试按钮（当错误发生时）
3. **加载动画**: 考虑添加加载动画（spinner）
4. **错误详情**: 在开发模式下显示更详细的错误信息
