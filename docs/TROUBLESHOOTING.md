# 故障排查 (Troubleshooting)

## Windows: `canvas` YN0009（prebuild 超时 → GTK gyp）

`build.log` 典型片段：

```text
prebuild-install warn install Request timed out
… Missing input files: C:\GTK\bin\libcairo-2.dll …
error C1083: 无法打开包括文件: "cairo.h"
```

官方脚本是 `prebuild-install -r napi || node-gyp rebuild`。GitHub release 超时后回退 gyp，Windows 无 GTK/cairo 必败。

**生产修复：** Yarn patch `canvas@3.1.2`（`.yarn/patches/canvas-npm-3.1.2-ddfe50b741.patch`）将 `install` 换成 `install-prebuild.js`：

1. 优先调用仓库 `scripts/ensure-native-deps.cjs`（同一 Automattic napi 官方包 + 镜像缓存）
2. 再按 prebuild-install 契约试 `canvas_binary_host_mirror`（win32 镜像优先，避免 GitHub 超时）
3. Windows **不再**回退 `node-gyp`（避免 GTK/`cairo.h` 假失败 YN0009；必要时 exit 0，由 postinstall 补齐）
4. 根/backend `postinstall` → `yarn ensure:native-deps`（幂等兜底）

## Windows: `cpu-features` MSBuild `undefined` / YN0009

`build.log` 典型片段：

```text
gyp info spawn args undefined,
MSBUILD : error MSB1009: 项目文件不存在。
开关:undefined
```

根因：根 `resolutions.glob=8.1.0` 覆盖了 `node-gyp@10` 所需的 `glob@^10.3.10`；`await glob('build/*.sln')` 得到 Glob 对象而非路径数组。

修复：已用 Yarn patch 打在 `node-gyp@10.0.1`（见 `.yarn/patches/node-gyp-npm-10.0.1-*.patch`）。重新 `yarn install` 后官方 `node-gyp rebuild` 应能编过 `cpu-features`。

## Jest `.jest-cache` 被 TypeScript 报 TS1351

这不是测试失败。Jest transform 缓存文件首行是 **hex digest**（如 `9b3248…`），被当成 TS/JS 打开时会报 *identifier cannot immediately follow a numeric literal*（TS1351）。

正确处理（本仓已配置）：

- 不要打开 / 编辑 `**/.jest-cache/**`
- `.vscode/settings.json`：`files.exclude` / `search.exclude` / `watcherExclude` + `files.associations` → `plaintext`
- `apps/web/tsconfig.json` `exclude` 含 `.jest-cache`

若 Problems 里仍有旧诊断：关掉该缓存文件标签页即可。

## `yarn install` 进度监控（Yarn + postinstall `turbo prepare`）

**不要**只用 `Select-String 'YN0066|…|Done'` 过滤：`turbo prepare` 没有 Yarn `YN*` 码，管道会像挂死。

生产做法（本仓）：

1. postinstall 通过 `scripts/run-postinstall-prepare.cjs` 跑 Turbo，官方日志友好参数：`--ui=stream --log-order=stream`
2. 阶段横幅统一前缀：`[install-progress] phase=…`（与 `YN*` / `[ensure-native-deps]` 同一套 pattern）
3. 本地监控用：

```powershell
yarn install:progress
# 完整日志默认写入 .tmp-yarn-install-out.txt；终端只刷进度行
```

共享 pattern：`scripts/install-progress-pattern.cjs`（`yarn test:install-progress`）。

若仍手写 PowerShell 过滤，至少用：

```powershell
$pat = (node -e "process.stdout.write(require('./scripts/install-progress-pattern.cjs').INSTALL_PROGRESS_PATTERN_SOURCE)")
yarn install 2>&1 | Tee-Object .tmp-yarn-install-out.txt | Select-String -Pattern $pat
```

## Windows: `canvas` / `cpu-features` 原生依赖 (YN0009)

### 官方依赖图与安装路径

```text
backend ──(required)──► canvas@*
                         install: prebuild-install -r napi || node-gyp rebuild
                         prebuild: GitHub Automattic/node-canvas releases (N-API)

apps/mobile ──► @datadog/datadog-ci ──► ssh2 ──(optionalDependencies)──► cpu-features
                         install: node-gyp rebuild
```

这与生产一致：优先 **官方 prebuild**，失败才本地 gyp。

### 典型失败原因

1. **`canvas`**：`prebuild-install` 拉 GitHub release **超时** → 回退 `node-gyp` → 缺 GTK/`cairo.h`。
2. **`cpu-features`**：部分 Windows 上 `node-gyp rebuild` 把 MSBuild 工程路径传成 `undefined`（MSB1009），尽管 `build/binding.sln` 已生成。属 optionalDependency，失败不阻断 ssh2。

### 生产闭环（本仓库，对齐现有 postinstall 门闩）

顺序（与 `verify:yarn-patches` 同类）：

1. `yarn install` 触发包内官方 `install` 脚本
2. 根 `postinstall` → `yarn ensure:native-deps`（backend `postinstall` 也会再跑一次，幂等）
3. 脚本策略：
   - 已可 `require` → 跳过
   - 再跑 **`prebuild-install -r napi`**（官方 GitHub）
   - 再带 **`npm_config_canvas_binary_host_mirror`** / `CANVAS_BINARY_HOST_MIRROR` 重试（[prebuild-install 契约](https://github.com/prebuild/prebuild-install#github-private-releases)）
   - 最后下载同一 release 资产并解压到 `build/Release`
   - `cpu-features`：官方 `node-gyp rebuild`；Windows 失败则 MSBuild 已生成的 `.sln`

```powershell
yarn ensure:native-deps
yarn ensure:native-deps --force
yarn workspace backend ensure:native
yarn test:ensure-native-deps
```

脚本：`scripts/ensure-native-deps.cjs`。缓存：`.native-prebuilds/`（gitignore）。

可选（受限网络，安装阶段就走镜像）：在环境或本机 `.npmrc` 设置（**不要**把第三方镜像硬编码进仓库默认配置）：

```ini
canvas_binary_host_mirror=https://ghfast.top/https://github.com/Automattic/node-canvas/releases/download
```

或：

```powershell
$env:CANVAS_BINARY_HOST_MIRROR = 'https://ghfast.top/https://github.com/Automattic/node-canvas/releases/download'
yarn install
```

Windows 工具链：`yarn env:windows:node-native`（清理非法 `npm_config_*`、设置 `PYTHON`）。

### 仍失败时

1. 安装 **VS 2022 Build Tools**（C++）：<https://visualstudio.microsoft.com/visual-cpp-build-tools/>
2. 确认能访问 GitHub releases，或配置上述 mirror / 依赖 `ensure:native-deps` 镜像回退。
3. 不要关掉 `canvas`：backend OG / 本地图片生成依赖真实模块。

## @apollo/client 类型不兼容

若出现 `ApolloClient` 类型在不同 workspace 间不兼容的错误，请确认 `@apollo/client` 仅由根目录声明，各 workspace 不再单独依赖。详见根目录 `package.json` 的 dependencies。
