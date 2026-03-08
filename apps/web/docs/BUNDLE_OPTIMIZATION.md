# Web Bundle 体积分析与优化建议

基于 `build/report.json` 的分析结果（总 parsed 约 **21.5 MB**，gzip 后主要看首屏与主 chunk）。

## 一、当前体积概况

| 类型 | 说明 |
| **最大 chunk** | `2466.2e50def4.js` ≈ **6.9 MB**（gzip ≈ 2 MB） |
| **主入口** | `main.93b13bc5.js` ≈ **2.4 MB** |
| **总 parsed** | ≈ 21.5 MB（多 chunk 合计） |

## 二、主要占用来源（按 report 树聚合）

1. **@walletconnect / ethereum-provider** — 约 **0.9–1.4 MB**
   - 整包打进主 bundle，首屏不需要时可考虑异步加载。

2. **i18n 翻译文件** — 单语言约 **0.5 MB**，多语言累加很大
   - `el-GR.json`、`ru-RU.json`、`uk-UA.json`、`hi-IN.json`、`ur-PK.json` 等各 470–562 KB。
   - 当前很可能是「所有语言」一起打进 bundle，首屏只需当前语言。

3. **packages/uniswap 与 src/components**
   - 页面与组件较多，适合按路由/功能做 code splitting，减少首屏 JS。

## 三、优化方向与实现思路

### 1. 按需加载语言包（优先、收益大）

- **目标**：只把当前语言（或 1–2 种）打进主 bundle，其余语言在切换语言时再加载。
- **做法**：
  - 使用 `react-i18next` 的 `backend` 或动态 `import()`，按 `lng` 加载对应 JSON。
  - 或把 `translations/*.json` 从主入口依赖里拆出，用 `import()` 懒加载。
- **预期**：首屏可减少数 MB（取决于当前打包进了多少语言）。

### 2. WalletConnect / ethereum-provider 懒加载

- **目标**：仅在需要连接钱包或使用 WC 的流程时再加载。
- **做法**：
  - 将 `@walletconnect/ethereum-provider`（及大块 WC 相关代码）改为动态 `import()`，在「打开钱包连接 UI」或相应路由时加载。
- **预期**：主 chunk 可减少约 0.9–1.4 MB。

### 3. 路由级 Code Splitting

- **目标**：按路由拆分页面，首屏只加载当前路由需要的 JS。
- **做法**：
  - 使用 `React.lazy()` + `Suspense` 包装路由组件（或已有 lazy 路由的再检查是否覆盖主要大页面）。
  - 确保 `main` 或入口只同步引用「首屏路由」所需模块。
- **预期**：首屏 JS 体积明显下降，其余路由按需加载。

### 4. 大组件/弹窗懒加载

- **目标**：如 `WalletOneLinkQR`、复杂弹窗等，在打开时再加载。
- **做法**：
  - 大组件或弹窗内容用 `React.lazy()` 包装，父组件用 `Suspense` 包一层。
- **预期**：主 chunk 再减几百 KB 级别。

### 5. 依赖与 Tree Shaking

- **目标**：减少未使用代码打进 bundle。
- **做法**：
  - 检查 `@amplitude`、图表库、工具库等是否只用了子路径；若支持，改用 `import x from 'lib/esm/...'` 或包内细粒度入口。
  - 确认生产构建开启 Terser 与 tree shaking（通常已开）。
- **预期**：整体体积再降 5–15%，视依赖使用情况而定。

## 四、建议实施顺序

1. **i18n 按需加载** — 改动相对集中，收益高。
2. **WalletConnect 懒加载** — 依赖清晰，易做动态 import。
3. **路由 + 大组件懒加载** — 与现有路由结构配合，逐步覆盖大页面和大组件。
4. **依赖与 tree shaking** — 在以上做完后再做一轮依赖与打包配置检查。

## 五、如何复现与验证

- 生成 report：`yarn build:production:analyze`（或设置 `UNISWAP_ANALYZE_BUNDLE_SIZE=static` 后执行 build）。
- 查看：打开生成的 `bundle-report.html`，或解析 `build/report.json` 对比优化前后各 chunk 的 `parsedSize` / `gzipSize`。
- 关注指标：首屏主 chunk(s) 的 **gzip** 体积、LCP 与 TTI（可配合 Lighthouse）。
