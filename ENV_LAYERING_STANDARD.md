# 环境变量分层规范（Monorepo）

本规范用于统一“变量放哪一层、由谁读取、在哪注入”，避免再出现“文件里有值但运行时拿不到”的争议。

## 0. 总原则

- 单一默认源：默认配置统一放仓库根 `/.env.defaults`。
- 读取与注入分离：`*.d.ts` 只做类型声明，不做运行时注入。
- 运行时优先：平台识别与环境判断优先基于运行时事实（web/extension/mobile），env 仅做增强或覆盖。
- 入口负责注入：谁启动进程，谁保证该进程拿到 env（web dev、storybook、jest、cypress、backend）。
- 严禁“静默兜底到错误值”：关键变量缺失应明确报错或在入口层显式注入。

## 1. 分层模型

### A. 源配置层（Source of Truth）

- 位置：仓库根 `/.env.defaults`（以及本地未提交覆盖）。
- 职责：定义默认值与跨包共享值。
- 不负责：业务代码读取、浏览器 bundle 注入。

### B. 入口注入层（Runtime Injection）

- 位置：各运行入口脚本与构建配置（如 `apps/web/package.json`、`.storybook/main.ts`、测试启动脚本、backend 启动脚本）。
- **CRA / craco（Node 配置进程）**：`apps/web/cracoNodeEnv.cjs` 在 **不** 引用 `utilities` / 浏览器 `readReactAppEnvVar` 的前提下，合并根 `.env.defaults` 与 `process.env`（`createCracoNodeEnvContext` → `getEnvValue`），经 **`applyReactAppEnvDefinePluginContract`**（`buildReactAppEnvProcessEnvPatch` + `buildRuntimeReactAppEnvDefineValue` + DefinePlugin）注入。
- **Storybook**：`.storybook/main.ts` **必须**调用同一 `applyReactAppEnvDefinePluginContract`（在 `cracoWebpack.configure` 之后可幂等再跑一遍）。禁止并行的 `buildStorybookClientEnv` / 手写 `JSON.stringify` 覆盖 `__RUNTIME_REACT_APP_ENV__`（曾过滤空字符串、并混入 `NODE_ENV` / `PUBLIC_URL` / `STORYBOOK`，与访问层 `REACT_APP_*` 契约不一致）。`__DEV__` 可单独 DefinePlugin，不属于 runtime env 对象。
- 职责：把 Source 层变量注入到“当前进程/构建产物”。
- 判定标准：如果页面运行时报“变量未定义”，优先检查这一层。

### C. 环境访问层（Environment Access API）

- 位置：`packages/utilities/src/environment/*`。
- **`REACT_APP_*` 统一运行时装入口（推荐 import）**：`packages/utilities/src/environment/reactAppRuntimeEnv.ts`  
  导出 `readReactAppEnvVar`、`readReactAppEnvVarRequired`。
- **浏览器动态键读取契约**：`readReactAppEnvVar(key)` 优先读编译期注入的 `__RUNTIME_REACT_APP_ENV__`，再读 `process.env[key]`。  
  webpack/`DefinePlugin` **不会**重写计算属性 `process.env[key]`，且 `process/browser` 的 `env` 为空，因此 **CRA/craco 与 Storybook 共用** `apps/web/cracoNodeEnv.cjs` 的 **`buildRuntimeReactAppEnvDefineValue`**（经 `applyReactAppEnvDefinePluginContract`）作为 **唯一** DefinePlugin 对象字面量来源。对象仅含 `REACT_APP_*`（及构建约定的 `REACT_APP_GIT_COMMIT_HASH` 等），不含 `NODE_ENV` / `STORYBOOK` / `PUBLIC_URL`。Jest 无该常量时走 `process.env`。
- 其它按场景封装：`getUniswapGatewayDnsUrl`（`gateway.ts`）等。
- 规则：业务代码不要直接散落读取 `process.env.REACT_APP_*`，应优先走上述访问层 API；`DOMAIN` 等非 `REACT_APP_` 前缀变量可继续按需读 `process.env`。

### D. 业务配置聚合层（Feature/App Config）

- 位置：例如 `packages/uniswap/src/config.ts`。
- 职责：将多来源变量聚合成业务可用配置对象。
- 边界：只聚合“本包业务配置”，不要承接全仓环境注入职责。

### E. 类型声明层（Typing Only）

- 位置：例如 `packages/uniswap/src/react-native-dotenv.d.ts`。
- 职责：声明可用变量类型。
- 明确：这里不等于变量已注入；只解决 TS 类型，不解决运行时值。

## 2. 变量该放哪一层（决策表）

- `REACT_APP_*`（web bundle 变量）
  - 默认值：`/.env.defaults`
  - 注入：web/storybook/test 启动入口
  - 读取：`utilities/environment` 访问层
- 后端专用（如 `BACKEND_*`、服务开关）
  - 默认值：`/.env.defaults`
  - 注入：backend 启动入口
  - 读取：backend config/env 模块
- 移动端/扩展端特有变量
  - 默认值：`/.env.defaults`（如适用）
  - 注入：对应端入口（metro/extension build）
  - 读取：对应平台 config 模块
- 类型声明（`react-native-dotenv.d.ts`）
  - 仅声明，不承诺值存在

## 3. 针对本次问题的落地结论

以 `REACT_APP_UNISWAP_GATEWAY_DNS` 为例：

- 应放在 `/.env.defaults`（Source 层）；
- 由 Storybook/Web 启动入口注入到其进程/构建（Injection 层）；
- 通过 `utilities` 环境访问层读取（Access 层）；
- 不应仅靠 `react-native-dotenv.d.ts` 或单独塞进 `uniswap/config.ts` 解决“漏注”。

## 4. 新增变量 Checklist（必须走完）

1. 在 `/.env.defaults` 增加默认值或注释说明。
2. 明确该变量面向哪些运行入口（web/storybook/jest/cypress/backend/mobile/extension）。
3. 在对应入口确认注入（脚本或构建配置）。
4. 在访问层新增/复用读取 API（`REACT_APP_*` 优先走 `reactAppRuntimeEnv.ts`），避免业务代码散读 `process.env`。
5. 若需要类型提示，再补 `*.d.ts`（仅类型）。
6. 运行至少一条真实入口验证（例如 `yarn storybook:run` 或 `yarn start`）。

## 5. 反模式（禁止）

- 把运行时注入问题仅靠 `d.ts` 修复。
- 在业务模块里到处直接读 `process.env.REACT_APP_*`。
- 让平台识别依赖单个可能漏注的 env，导致“未知环境”硬崩。
- 在 Storybook/测试里临时写死大量业务 fallback 并长期保留。

## 6. 例外：不经 webpack / SWC 的 Node 纯脚本

以下文件由 **Node 直接 `require()`**（CommonJS）、不进入带 `__RUNTIME_REACT_APP_ENV__` 的前端 bundle，可继续直接读 `process.env.REACT_APP_*` / `process.env.BACKEND_*`（与访问层语义一致，仅缺「Storybook 式」注入层）：

- `apps/web/src/setupProxy.js`、`apps/web/src/setupProxy.utils.js`（webpack-dev-server 代理）
- `apps/web/hardhat.config.js`（Hardhat）

新增变量若需被上述脚本读取，仍须在根 `.env.defaults` 与启动脚本中注入到 **Node 进程**的 `process.env`。

