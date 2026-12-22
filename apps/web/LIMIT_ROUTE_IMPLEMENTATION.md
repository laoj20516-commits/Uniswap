# /limit 路径前端实现详解

本文档详细说明 `/limit` 路径的前端实现，包括路由定义、组件结构和数据流。

---

## 📍 路由定义

### 路径定义

**文件**: `apps/web/src/pages/paths.ts`

```19:20:apps/web/src/pages/paths.ts
  '/limit',
  '/limits',
```

### 路由配置

**文件**: `apps/web/src/pages/RouteDefinitions.tsx`

```221:230:apps/web/src/pages/RouteDefinitions.tsx
  createRouteDefinition({
    path: '/limits',
    getElement: () => <Navigate to="/limit" replace />,
    getTitle: () => i18n.t('title.placeLimit'),
  }),
  createRouteDefinition({
    path: '/limit',
    getElement: () => <Swap />,
    getTitle: () => i18n.t('title.placeLimit'),
  }),
```

**说明**:

- ✅ `/limit` → 渲染 `<Swap />` 组件
- ✅ `/limits` → 重定向到 `/limit`（兼容旧路径）

---

## 🔄 组件结构

### 组件层次

```
/limit 路径
    ↓
RouteDefinitions.tsx
    ↓ 渲染
<Swap /> 组件 (pages/Swap/index.tsx)
    ↓ 根据路径选择 Tab
UniversalSwapFlow
    ↓ 当前 Tab = SwapTab.Limit
<LimitFormWrapper /> (pages/Swap/Limit/LimitForm.tsx)
    ↓
<LimitForm /> 组件
```

---

## 📂 核心文件

### 1. Swap 主组件

**文件**: `apps/web/src/pages/Swap/index.tsx`

**路径到 Tab 的映射**:

```192:197:apps/web/src/pages/Swap/index.tsx
const PATHNAME_TO_TAB: { [key: string]: SwapTab } = {
  '/swap': SwapTab.Swap,
  '/send': SwapTab.Send,
  '/limit': SwapTab.Limit,
  '/buy': SwapTab.Buy,
}
```

**Tab 选择逻辑**:

```225:233:apps/web/src/pages/Swap/index.tsx
  useEffect(() => {
    if (pathname === '/send' && isIFramed()) {
      // Redirect to swap if send tab is iFramed (we do not allow the send tab to be iFramed due to clickjacking protections)
      // https://www.notion.so/uniswaplabs/What-is-not-allowed-to-be-iFramed-Clickjacking-protections-874f85f066c648afa0eb3480b3f47b5c#d0ebf1846c83475a86342a594f77eae5
      setCurrentTab(SwapTab.Swap)
    } else {
      setCurrentTab(PATHNAME_TO_TAB[pathname] ?? SwapTab.Swap)
    }
  }, [pathname, setCurrentTab])
```

**渲染 Limit 表单**:

```298:298:apps/web/src/pages/Swap/index.tsx
      {currentTab === SwapTab.Limit && <LimitFormWrapper onCurrencyChange={onCurrencyChange} />}
```

---

### 2. LimitForm 组件

**文件**: `apps/web/src/pages/Swap/Limit/LimitForm.tsx`

**组件签名**:

```85:89:apps/web/src/pages/Swap/Limit/LimitForm.tsx
type LimitFormProps = {
  onCurrencyChange?: (selected: CurrencyState) => void
}

function LimitForm({ onCurrencyChange }: LimitFormProps) {
```

**核心功能**:

- ✅ 限价单表单输入
- ✅ 价格调整和验证
- ✅ 限价单交易创建
- ✅ 过期时间设置

**支持的链**:

```62:62:apps/web/src/pages/Swap/Limit/LimitForm.tsx
const LIMIT_SUPPORTED_CHAINS = [UniverseChainId.Mainnet]
```

**状态管理**:

```99:101:apps/web/src/pages/Swap/Limit/LimitForm.tsx
  const { limitState, setLimitState, derivedLimitInfo } = useLimitContext()
  const { currencyBalances, parsedAmounts, parsedLimitPrice, limitOrderTrade, marketPrice } =
    derivedLimitInfo
```

---

### 3. LimitContext

**文件**: `apps/web/src/state/limit/LimitContext.tsx`

**作用**: 提供限价单相关的状态管理

---

## 🧭 导航栏集成

### NavBar Tabs

**文件**: `apps/web/src/components/NavBar/Tabs/TabsContent.tsx`

**Tab 激活逻辑**:

```30:34:apps/web/src/components/NavBar/Tabs/TabsContent.tsx
      isActive:
        pathname.startsWith('/swap') ||
        pathname.startsWith('/limit') ||
        pathname.startsWith('/send'),
```

**Limit Tab 配置**:

```42:47:apps/web/src/components/NavBar/Tabs/TabsContent.tsx
        {
          label: t('swap.limit'),
          icon: <Limit fill={theme.neutral2} />,
          href: '/limit',
          internal: true,
        },
```

---

## 🔍 路径检查 Hook

### useIsPage Hook

**文件**: `apps/web/src/hooks/useIsPage.ts`

**PageType 定义**:

```7:7:apps/web/src/hooks/useIsPage.ts
  LIMIT = '/limit',
```

**匹配类型**:

```27:27:apps/web/src/hooks/useIsPage.ts
  [PageType.LIMIT]: MatchType.ENDS_WITH,
```

**说明**: `/limit` 路径使用 `ENDS_WITH` 匹配类型，意味着 `/limit` 和 `/limit/...` 都会匹配。

---

## 📊 数据流

### 1. 路由匹配

```
用户访问 /limit
    ↓
RouteDefinitions.tsx 匹配路径
    ↓
渲染 <Swap /> 组件
```

### 2. Tab 选择

```
<Swap /> 组件
    ↓
UniversalSwapFlow
    ↓
useEffect 监听 pathname
    ↓
PATHNAME_TO_TAB['/limit'] → SwapTab.Limit
    ↓
setCurrentTab(SwapTab.Limit)
```

### 3. 表单渲染

```
currentTab === SwapTab.Limit
    ↓
渲染 <LimitFormWrapper />
    ↓
<LimitForm /> 组件
    ↓
使用 LimitContext 管理状态
```

---

## 🎯 关键特性

### 1. URL 同步

**Tab 切换时同步 URL**:

```235:245:apps/web/src/pages/Swap/index.tsx
  const onTabClick = useCallback(
    (tab: SwapTab) => {
      sendAnalyticsEvent(InterfaceEventNameLocal.SwapTabClicked, { tab })
      if (syncTabToUrl) {
        navigate(`/${tab}`, { replace: true })
      } else {
        setCurrentTab(tab)
      }
    },
    [navigate, syncTabToUrl, setCurrentTab],
  )
```

**说明**:

- ✅ 点击 Limit Tab → 导航到 `/limit`
- ✅ 访问 `/limit` → 自动选择 Limit Tab

### 2. 路径兼容性

- ✅ `/limit` → 主路径
- ✅ `/limits` → 重定向到 `/limit`（兼容旧路径）

### 3. 链支持

- ✅ 当前仅支持主网（Mainnet）
- ✅ `LIMIT_SUPPORTED_CHAINS = [UniverseChainId.Mainnet]`

---

## 📝 相关组件

### Limit 相关组件列表

| 组件 | 文件路径 | 说明 |
| ------ | --------- | ------ |
| `LimitForm` | `pages/Swap/Limit/LimitForm.tsx` | 限价单主表单 |
| `LimitFormWrapper` | `pages/Swap/Limit/LimitForm.tsx` | LimitForm 的包装器（带 Context） |
| `LimitExpirySection` | `pages/Swap/Limit/LimitExpirySection.tsx` | 过期时间设置 |
| `LimitPriceError` | `pages/Swap/Limit/LimitPriceError.tsx` | 价格错误提示 |
| `LimitOrdersNotSupportedBanner` | `pages/Swap/Limit/LimitOrdersNotSupportedBanner.tsx` | 不支持链的提示 |
| `LimitPriceInputPanel` | `components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.tsx` | 限价输入面板 |
| `LimitContext` | `state/limit/LimitContext.tsx` | 限价单状态管理 |

---

## 🔗 相关状态管理

### LimitContext

**文件**: `apps/web/src/state/limit/LimitContext.tsx`

**提供**:

- `limitState` - 限价单状态
- `setLimitState` - 更新状态
- `derivedLimitInfo` - 派生信息（余额、价格、交易等）

### SwapAndLimitContext

**文件**: `apps/web/src/state/swap/SwapContext.tsx`

**提供**:

- `currencyState` - 货币选择状态（输入/输出）
- `setCurrencyState` - 更新货币状态

---

## 🧪 测试

### 路径测试

**文件**: `apps/web/src/pages/__snapshots__/routes.test.ts.snap`

包含 `/limit` 路径的路由测试快照。

### 组件测试

- `pages/Swap/Limit/LimitPriceError.test.tsx`
- `pages/Swap/Limit/LimitExpirySection.test.tsx`
- `components/CurrencyInputPanel/LimitPriceInputPanel/LimitPriceInputPanel.test.tsx`

---

## 📚 相关文档

- [Swap 组件文档](../pages/Swap/README.md)
- [Limit Order 功能文档](../../docs/limit-orders.md)

---

## 总结

### 路由流程

```
/limit 路径
    ↓
RouteDefinitions.tsx → <Swap />
    ↓
UniversalSwapFlow → 根据路径选择 Tab
    ↓
SwapTab.Limit → <LimitFormWrapper />
    ↓
<LimitForm /> → 限价单表单
```

### 关键文件

1. ✅ **路由定义**: `apps/web/src/pages/RouteDefinitions.tsx`
2. ✅ **主组件**: `apps/web/src/pages/Swap/index.tsx`
3. ✅ **Limit 表单**: `apps/web/src/pages/Swap/Limit/LimitForm.tsx`
4. ✅ **状态管理**: `apps/web/src/state/limit/LimitContext.tsx`
5. ✅ **导航栏**: `apps/web/src/components/NavBar/Tabs/TabsContent.tsx`

### 特性

- ✅ URL 同步（Tab ↔ 路径）
- ✅ 路径兼容性（/limits → /limit）
- ✅ 链支持检查（仅主网）
- ✅ 状态管理（LimitContext）
- ✅ 表单验证和错误处理
