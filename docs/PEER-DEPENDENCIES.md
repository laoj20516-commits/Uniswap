# Peer 依赖与 YN0086 处理说明

## 问题来源

执行 `yarn install` 后若出现：

```text
YN0086: Some peer dependencies are incorrectly met by dependencies; run yarn explain peer-requirements for details.
```

说明部分依赖声明的 peer 未被正确满足，可用 `yarn explain peer-requirements` 查看具体条目。

## 我们采用的两种修复方式

### 1. 我们能改的包：「doesn't provide」→ 在对应 workspace 补依赖

- **对象**：我们自己的 workspace（如 `apps/web`、`apps/mobile`、`packages/uniswap`、`backend` 等）。
- **做法**：在对应 workspace 的 `package.json` 的 `dependencies` / `devDependencies` 中**显式声明**缺失的 peer。
- **例子**：`@uniswap/mobile doesn't provide graphql to @apollo/client` → 在 `apps/mobile/package.json` 里添加 `"graphql": "16.11.0"`。

### 2. 第三方包：「doesn't provide」→ 用 packageExtensions 声明 peer

- **对象**：来自 npm 的第三方包（如 `@craco/craco`、`@storybook/*`、`@tamagui/*` 等），我们无法改它们的 package.json。
- **做法**：在**根目录** `.yarnrc.yml` 的 `packageExtensions` 中，为这些包**补声明**缺失的 peer（例如 `peerDependencies: { "react": "*" }`）。Yarn 会从我们依赖树里已有的版本解析这些 peer。
- **前提**：根或某个 workspace 已经依赖了该 peer（例如根或 apps/web 已有 `react`、`typescript` 等），否则需在根 `package.json` 的 `devDependencies` 中补上，以便整棵依赖树能提供该 peer。

### 3. 「provides X (wrong version)」→ 版本不一致

- **含义**：我们的 workspace 或某个依赖**已经提供了**某个 peer，但版本与对方声明的 peer 范围不完全一致。
- **可选做法**：
  - **resolutions**：在根 `package.json` 的 `resolutions` 里固定该包版本，使全仓库统一使用同一版本（需注意兼容性）。
  - **升级/降级**：把我们依赖的版本改成符合对方 peer 范围的版本。
- **注意**：强行改版本可能影响其他包，需跑测试和构建验证。

## 本仓库已做配置

- **根目录**：在 `devDependencies` 中增加了 `postcss`、`@babel/preset-env`、`supports-color`、`react-i18next`、`node-fetch`、`@types/supports-color` 等；在 `dependencies` 中增加了 `webpack`（供 tamagui-loader），供 packageExtensions 与子依赖解析。
- **.yarnrc.yml**：在 `packageExtensions` 中为大量第三方包补声明了缺失的 peer（如 `@craco/craco`、`@storybook/*`、`@tamagui/*`、`@expo/cli`、`@firebase/*-compat`、`@graphql-tools/*`、`@react-native/*`、`expo`、`danger`、`gaxios`、`google-gax`、`react-native`、`moti` 等），减少「doesn't provide」类告警。
- **各 workspace 已补 peer**：
  - `apps/extension`、`apps/mobile`：`@babel/preset-env`（供 react-native）
  - `apps/web`：`postcss`、`react-refresh`（供 @craco/craco、@storybook/preset-create-react-app）
  - `packages/eslint-config`：`supports-color`（供 eslint-import-resolver-typescript）
  - `packages/uniswap`：`@react-native-async-storage/async-storage`（供 @statsig/react-native-bindings）
  - `packages/uniswap-v4-subgraph`：`@types/node`（供 @graphprotocol/graph-cli）
  - `backend`：`@types/supports-color`（供 https-proxy-agent）
  - `config/jest-presets`：`@babel/preset-env`（供 react-native）
- **packageExtensions 已覆盖**：expo / react-native（supports-color）、@graphql-codegen/cli、babel-preset-expo、@react-native/metro-babel-transformer、Google Cloud / gaxios / debug / hardhat 等（@types/supports-color）、ipfs-*/ multiaddr（node-fetch）、大量 @tamagui/* 子包（react / react-dom / react-native）、tamagui-loader（react-native）、@walletconnect/keyvaluestorage（async-storage）等。

## 如何验证

安装完成后执行：

```bash
yarn explain peer-requirements
```

- 若仍有 ✘：可根据输出区分是「doesn't provide」（可再在对应 workspace 补依赖或在 `.yarnrc.yml` 的 `packageExtensions` 中补声明）还是「provides wrong version」（一般需版本对齐或 `resolutions`，可能影响构建/测试，可暂不处理）。多数「provides wrong version」来自我们 workspace 提供的 react/typescript/jest 等与子依赖期望的版本不完全一致，运行时通常仍可用。
- 若希望只看到我们仓库相关的行，可过滤 workspace 名，例如（PowerShell）：

```powershell
yarn explain peer-requirements 2>&1 | Select-String "workspace:"
```

## 其他常见问题

### canvas / cpu-features 构建失败 (YN0009)

依赖图与官方 install 路径：

- **canvas** ← `backend`（OG；官方 `prebuild-install -r napi || node-gyp rebuild`）
- **cpu-features** ← `ssh2` ← `@datadog/datadog-ci`（optional；`node-gyp rebuild`）

**canvas（GitHub timeout → cairo.h）：** Yarn patch `canvas@3.1.2`：prebuild + mirror；Windows 跳过无效 GTK gyp；`yarn ensure:native-deps` 装官方 napi 资产。

**cpu-features / MSBuild `undefined`（MSB1009）：**  
根 `resolutions.glob=8.1.0` 覆盖了 `node-gyp@10` 所需的 `glob@^10.3.10`。Yarn patch `node-gyp@10.0.1` 在非数组结果时 `fs.readdir` 回退。

详见 [TROUBLESHOOTING.md](./TROUBLESHOOTING.md)。

### uniswap postinstall：OpenAPI codegen 报错 "api.json is not a valid JSON Schema"

若出现 `SyntaxError: "...api.json" is not a valid JSON Schema`（来自 `@apidevtools/json-schema-ref-parser`）：

- **原因**：codegen 把 api.json 的**路径**传给 ref-parser 时，ref-parser 按路径读文件并做校验，会把 OpenAPI 文档误判为非 JSON Schema 而报错。
- **处理**：已在 `packages/uniswap/scripts/generate-openapi-wrapper.cjs` 中改为先读取并解析 `api.json`，再以**对象**形式传入 `generate({ input: parsedObject })`，避免按路径解析导致的校验问题。若仍报错，请确认 `api.json` 存在且为合法 JSON，并执行 `yarn workspace uniswap tradingapi:schema` 后重试。

### uniswap postinstall 中 tradingapi:add-local-types 报错

若出现 `FileNotFoundError: ... ApprovalRequest.ts`：

- **原因**：`tradingapi:add-local-types` 在 `tradingapi:generate:openapi` 尚未生成完文件时运行，或工作目录不是 `packages/uniswap`。
- **处理**：脚本已改为基于脚本路径解析 `__generated__/models`，并在文件缺失时给出明确提示。若仍报错，在仓库根目录执行一次 `yarn workspace uniswap tradingapi:generate` 再重试 `yarn install`。

## 参考

- [Yarn - packageExtensions](https://yarnpkg.com/configuration/yarnrc#packageExtensions)
- [Yarn - resolutions](https://yarnpkg.com/configuration/manifest#resolutions)
