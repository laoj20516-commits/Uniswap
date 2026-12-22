# Uniswap Labs Web 界面

## 访问 Uniswap 界面

要访问 Uniswap 界面，请使用 [最新发布版本](https://github.com/Uniswap/uniswap-interface/releases/latest) 中的 IPFS 网关链接，或访问 [app.uniswap.org](https://app.uniswap.org)。

## 本地运行界面

```bash
yarn
yarn web start
```

开发服务器为 **HTTP**。请在浏览器打开 **`http://localhost:3000`**（不要用 `https://`），否则会出现 `net::ERR_SSL_PROTOCOL_ERROR`、图片与 `/api/*` 代理异常。**不要混用** `http://127.0.0.1:3000` 与 `http://localhost:3000`（浏览器视为不同站点，易导致 Chunk 加载失败、缓存错乱、ConnectRPC/CORS 异常）。

WalletConnect 本地默认 **直连** `wss://relay.walletconnect.org`（不传 `relayUrl`）。若把浏览器 relay 指到同源 `/wc-relay`，SDK 签发的 JWT `aud` 与官方 relay 校验不一致，会出现 **WebSocket 3000：JWT validation error: Invalid audience** 并重连失败。仅在明确需要实验时设置 `REACT_APP_WALLETCONNECT_RELAY_PROXY=1`（仍可能与当前 SDK 行为不兼容）。

## 手机无 Tailscale 访问（Funnel）

本机开发服务器仍是 **HTTP** `http://localhost:3000`。要把界面暴露给**未安装 Tailscale** 的手机，用 Tailscale **Funnel**（公网 HTTPS 由 Tailscale 终止，本机仍代理到 `http://127.0.0.1:3000`）。

```bash
# 推荐：Funnel + 正确的 HMR WebSocket（wss 跟浏览器地址走；避免 “The operation is insecure.”）
yarn workspace @uniswap/interface start:funnel

# 或分两步（第二步必须带 Funnel 环境变量，否则手机 HTTPS 仍会去连 ws://0.0.0.0:3000）
yarn workspace @uniswap/interface funnel:web:on
cross-env REACT_APP_TAILSCALE_FUNNEL=1 WDS_SOCKET_FROM_LOCATION=1 WDS_SOCKET_ALLOW_MISMATCH=1 yarn web start

yarn workspace @uniswap/interface funnel:web:status
yarn workspace @uniswap/interface funnel:web:off
```

手机浏览器打开脚本打印的地址（默认 **`https://syncnode.tail99c1b6.ts.net:10000`**）。不要用 `:3000` 作手机入口——本机 curl 可能通，但蜂窝网常拦非 443/8443/10000 端口。

环境变量：`REACT_APP_TAILSCALE_FUNNEL_HOST`（主机名）、`PORT`（本地 CRA，默认 3000）、`FUNNEL_HTTPS_PORT`（公网 Funnel，默认 10000）、`REACT_APP_TAILSCALE_FUNNEL=1` / `WDS_SOCKET_FROM_LOCATION=1`（HMR 用页面 origin 的 wss）。

**边界：**

- **不要**把 [`packages/syncnode-v2.4/certs`](../../packages/syncnode-v2.4/certs) 挂到 Funnel 域名上（证书 SAN 仅 `localhost` / `127.0.0.1` / `10.0.2.2`）。
- SyncNode 手机入口仍是 Funnel **`:8443`**（如 `/pwa/`）；本脚本默认只管理 **`:10000`**，不会执行 `tailscale funnel reset`。
- 手机「登入」请用 **WalletConnect / 钱包 App**。Passkey 本地 stub（`EMBEDDED_WALLET_LOCAL_STUB`）仍只保证本机 `http://localhost:3000`。

## 环境变量配置

本项目使用自动化环境变量管理系统：

1. **主配置**：在 `.env.defaults` 中设置 `DOMAIN`；本地开发前端端口为 `PORT`（默认 3000），后端为 `BACKEND_PORT`（默认 4000）
2. **自动同步**：运行 `yarn sync-env` 自动同步到所有子项目
3. **敏感信息**：在 `.env.local` 中配置 API 密钥等敏感数据

```bash
# 设置主域名
DOMAIN=https://yourdomain.com
PORT=3000
BACKEND_PORT=4000

# 自动同步环境变量
yarn sync-env
```

### 开发流程

1. **克隆项目**：`git clone <repository>`
2. **安装依赖**：`yarn install`（自动同步环境变量）
3. **配置敏感信息**：在 `.env.local` 中添加 API 密钥
4. **启动开发服务器**：`yarn web start`

### 构建和部署

```bash
# 开发构建
yarn web build:development

# 生产构建
yarn web build:production
```

## 翻译设置

要让翻译功能正常工作，你需要设置 1Password，然后：

```bash
eval $(op signin)
```

登录 1Password 后：

```bash
yarn mobile env:local:download
```

这会在根目录下载一个 `.env.defaults.local` 文件。最后：

```bash
yarn web i18n:download
```

这会将翻译文件下载到 `./apps/web/src/i18n/locales/translations`。

## 访问 Uniswap V2

Uniswap 界面支持 Uniswap 协议 V2 的交换、添加流动性、移除流动性和迁移流动性。

- 在 Uniswap V2 上交换：<https://app.uniswap.org/swap?use=v2>
- 查看 V2 流动性：<https://app.uniswap.org/pools/v2>
- 添加 V2 流动性：<https://app.uniswap.org/add/v2>
- 将 V2 流动性迁移到 V3：<https://app.uniswap.org/migrate/v2>

## 访问 Uniswap V1

Uniswap V1 界面（主网和测试网）可通过 [v1.0.0 发布版本](https://github.com/Uniswap/uniswap-interface/releases/tag/v1.0.0) 链接的 IPFS 网关访问。

## 故障排除

### 环境变量问题

如果遇到环境变量问题：

1. **检查 `.env.defaults`**：确保 `DOMAIN` 和 `PORT` 设置正确
2. **运行同步**：执行 `yarn sync-env` 同步所有变量
3. **验证文件**：检查所有 `.env` 文件是否正确生成
4. **查看日志**：查看同步脚本输出是否有错误

### 常用命令

```bash
# 同步环境变量
yarn sync-env

# 自动补齐缺失变量
yarn auto-fill-env-defaults

# 检查环境变量状态
yarn postinstall
```

## Web 子工程 Typecheck 防回退规范

为避免 `functions/cypress` 子工程再次回退到“宽 include + 混合类型图”导致误报，`apps/web` 统一遵循以下规则：

1. **只跑子工程命令**
   - `yarn workspace @uniswap/interface typecheck:cloud`
   - `yarn workspace @uniswap/interface typecheck:cypress`
2. **不要把 `functions/cypress` 的 `include` 扩成全量 `../src/**`**
   - `apps/web/functions/tsconfig.json` 与 `apps/web/cypress/tsconfig.json` 仅保留“运行必需”的最小文件集合。
   - 如需新增引用，按需把具体文件/目录加入 `include`，不要使用宽泛通配。
3. **`cypress` 必须排除 Jest 测试文件**
   - 保持 `exclude` 包含 `../src/**/*.test.ts` 与 `../src/**/*.integration.test.ts`，避免 Cypress(Chai) 与 Jest 断言类型冲突。
4. **路径映射必须命中 `src/*` 导入**
   - 保持 `uniswap/src/*`、`utilities/src/*` 显式映射到 `dist/out-tsc`，避免回退解析到包源码产生跨端类型污染。
5. **资产声明**
   - `apps/web/cypress/types/assets.d.ts` 提供 `*.svg` 声明，避免 E2E 类型检查出现模块缺失。

对应 CI 防回退工作流：

- `.github/workflows/web-subproject-typecheck.yml`

该工作流固定执行上述两条子工程 typecheck。任何变更若导致规则退化，应以 CI 失败为准并修复配置，而不是放宽检查。

## Jest 与 `moduleNameMapper`（短路径必须锚定）

Jest 会把 `package.json` 里 `jest.moduleNameMapper` 的每个 key 当成**正则表达式**。若把 monorepo 里的裸路径（例如 `hooks/useConnect`）写成**未锚定**的 pattern，它会匹配**任意包含该子串**的模块路径，而不只是应用里的 `import 'hooks/useConnect'`。

后果：`node_modules` 里真实包的路径也可能被误映射。例如 `wagmi/dist/esm/hooks/useConnect.js` 曾被错误改写到本仓库的 `src/hooks/useConnect.tsx`，导致 `import { useConnect } from 'wagmi'` 在测试里拿到的是**应用层**的 `useConnect`，进而出现 `useConnect must be used within a ConnectionProvider` 等异常。

**约定：** 为应用内短路径（如 `hooks/…`、`@/hooks/…`）配置映射时，务必使用首尾锚定：`^hooks/useConnect$`、`^@/hooks/useConnect$` 等。当前配置见本目录 `package.json` 的 `jest.moduleNameMapper`。

更完整的说明与 checklist 见仓库根目录 **`.cursor/rules/writing-tests.mdc`** 中的「Jest `moduleNameMapper` short paths (`apps/web`)」；`craco.config.cjs` 的 Jest 配置处与 `src/setupTests.ts` 内 Web3/wagmi 注释块也有简要提醒。

### Token / 探索页图标（开发环境）

若已执行 **`yarn copy-token-logos`**（或 `backend/src/web` → `public/web` 同步完成），可在 `.env` 中设置 **`REACT_APP_USE_LOCAL_WEB_IMAGES=true`**，让 `getProxiedImageUrl` 优先走本地 `/web/{host}/…` 静态文件。

未同步时，**development** 下默认会把 `raw.githubusercontent.com`、`assets.coingecko.com` 等已知镜像路径改为走 **`/api/image-proxy`**，避免大量「Image load failed」与列表骨架一直等图标 404。符号命名的 `/web/token-logos/cbbtc.webp` 等仍依赖 `copy-token-logos` 或后端提供的静态文件。

### Token List（不走后端 `/api/lists/default`）

在 `public/web` 下已放好 `constants/lists.ts` 中 **`LOCAL_WEB_TOKEN_LIST_PATHS`** 对应的三份 JSON（及可选的 `/web/tokenlist.json`）时，在 `.env` / `.env.defaults` 中设置 **`REACT_APP_USE_LOCAL_TOKEN_LISTS=true`**。此时列表只从静态路径拉取，**不再请求** `GET /api/lists/default`；`REACT_APP_BACKEND_BASE_URL` 仍可给报价等其它 API 使用。未设或为 `false` 时，只要配置了后端 base，仍会走合并列表接口。
