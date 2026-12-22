/* eslint-env node */
// CRA 环境加载：由 Yarn patch（.yarn/patches/react-scripts-*.patch）改写 config/env.js，仅加载 monorepo 根 .env.defaults

const CaseSensitivePathsPlugin = require('case-sensitive-paths-webpack-plugin')
const { readFileSync } = require('fs')
const path = require('path')
const { resolveDevGraphqlHttpMountPath } = require('./src/setupProxy.utils.js')
const { resolveWebJestCacheDirectory } = require('../../config/jest-presets/jest/web-jest-cache-directory.cjs')
const { getTamaguiWebJestModuleNameMapper } = require('../../config/jest-presets/jest/tamagui-web-jest-moduleNameMapper.cjs')
const { getPlaywrightAppJestModuleNameMapper } = require('../../config/jest-presets/jest/playwright-app-jest-moduleNameMapper.cjs')
const { getJestGlobalsInner } = require('../../config/jest-presets/jest/with-jest-globals.cjs')
const {
  REPO_PACKAGES_DIR,
  getMonorepoSdkWebpackAliases,
  getMonorepoSdkJestModuleNameMapper,
  isNonTamaguiMonorepoSdkSource,
} = require('../../config/monorepo-webpack-sdk-aliases.cjs')
const { IgnorePlugin, ProvidePlugin, DefinePlugin } = require('webpack')
const { RetryChunkLoadPlugin } = require('webpack-retry-chunk-load-plugin')
const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer')
const {
  getProductionWebpackPublicPathFromPublicUrl,
  resolveCraOneOfContainer,
  prependAppSrcToWebpackResolveModules,
  shouldExcludeUniswapSrcFromRnBabel,
} = require('./craco.config.utils.cjs')
const { createCracoNodeEnvContext, applyMonorepoEnvFileOverridesToProcessEnv, applyReactAppEnvDefinePluginContract, resolveReactAppGitCommitHash, syncReactAppGitCommitHashToProcessEnv, isNodeDevelopmentEnv, isNodeProductionEnv, isStorybookWebpackBuild, EXPO_OS_WEB_DEFINE_PLUGIN_VALUE, readNodeProcessEnv } = require('./cracoNodeEnv.cjs')

// Node 侧合并读取（与浏览器 `readReactAppEnvVar` 分离）；`envDefaults` 供 DefinePlugin 遍历。
const { envDefaults, getEnvValue } = createCracoNodeEnvContext()

/**
 * CRA / monorepo 根 .env.defaults：根路径部署时空 PUBLIC_URL 须配合绝对 publicPath（/），
 * 否则深链（/explore/...）下 <script src="./static/..."> 会请求到错误 URL，得到 HTML → Unexpected token '<'。
 * 子路径部署设 PUBLIC_URL=/my-app；需相对路径（如 file://）可设 PUBLIC_URL=.
 */
function getProductionWebpackPublicPath() {
  return getProductionWebpackPublicPathFromPublicUrl(getEnvValue('PUBLIC_URL'))
}

const commitHash = resolveReactAppGitCommitHash(getEnvValue)
const isProduction = isNodeProductionEnv()
const isDev = isNodeDevelopmentEnv()
/** Playwright 起的 dev server：关闭 error overlay，避免拦截点击（eslint 警告也会挡交互） */
const isPlaywrightE2E =
  process.env.PLAYWRIGHT_E2E === '1' || process.env.PLAYWRIGHT_E2E === 'true'

/**
 * CRA（react-scripts）把 WDS_SOCKET_* 注入 HMR 客户端；若机器上误设了 WDS_SOCKET_PORT（常见 9997），
 * 浏览器会去连 ws://127.0.0.1:9997/ws，而 dev server 实际只在 PORT 上监听 → WebSocket 失败。
 * 这里强制 HMR 与当前 dev server 监听端口一致（与 PORT / Playwright 注入的 PORT 对齐）。
 * 与 GraphQL 订阅的 WebSocket（`resolveDevGraphqlHttpMountPath()`）无关；后者由 setupProxy(ws:true) + 下方 upgrade 转发处理。
 *
 * Tailscale Funnel / Serve（手机 HTTPS :10000 → 本机 :3000）：页面是 https，若注入 ws://0.0.0.0:3000
 * 会触发 “The operation is insecure.”。因此默认用 `auto://0.0.0.0:0/ws`，协议/主机/端口取自
 * window.location（localhost:3000 → ws://localhost:3000/ws；Funnel → wss://…:10000/ws）。
 * 仅当显式设置 WDS_SOCKET_HOST，或 WDS_SOCKET_FROM_LOCATION=0 时才钉死到本地 PORT。
 */
const devServerListenPort =
  Number.parseInt(String(getEnvValue('PORT') || process.env.PORT || '3000'), 10) || 3000
const wdsSocketHost = getEnvValue('WDS_SOCKET_HOST') || process.env.WDS_SOCKET_HOST
const wdsSocketPath = getEnvValue('WDS_SOCKET_PATH') || process.env.WDS_SOCKET_PATH || '/ws'
const wdsSocketFromLocation =
  !wdsSocketHost &&
  !['0', 'false'].includes(
    String(getEnvValue('WDS_SOCKET_FROM_LOCATION') || process.env.WDS_SOCKET_FROM_LOCATION || '').toLowerCase(),
  )

// WDS_SOCKET_PORT 的根因修复在 Yarn patch 的 `react-scripts/config/env.js`（load .env.defaults 后强制与 PORT 对齐）。
// 此处再写一次，保证在 craco 早于/晚于 env 的边界情况下仍与 devServerListenPort 一致。
// Funnel / FROM_LOCATION：禁止把客户端钉死在本地 PORT（否则 HTTPS 页去连 ws://*:3000）。
if (isDev) {
  if (wdsSocketFromLocation) {
    process.env.WDS_SOCKET_ALLOW_MISMATCH = '1'
    delete process.env.WDS_SOCKET_PORT
  } else {
    process.env.WDS_SOCKET_PORT = String(devServerListenPort)
  }
}

syncReactAppGitCommitHashToProcessEnv(commitHash)

// Static analyses (linting and type check) are only necessary as part of local development.
// E2E 自起 dev server 时一并关掉：避免与 CRA 的 DISABLE_ESLINT_PLUGIN 打架（控制台 “Cannot find ESLint plugin”），并加快编译。
const enableStaticAnalysis = !process.env.CI && !isProduction && !isPlaywrightE2E

// Our .swcrc wasn't being picked up in the monorepo, so we load it directly.
// Use __dirname (not cwd) so Jest/Craco can load this file from the repo root via `projects`.
const swcrc = JSON.parse(readFileSync(path.join(__dirname, '.swcrc'), 'utf-8'))

// Add all node modules that have to be compiled
const compileNodeModules = [
  // These libraries export JSX code from files with .js extension, which aren't transpiled
  // in the library to code that doesn't use JSX syntax. This file extension is not automatically
  // recognized as extension for files containing JSX, so we have to manually add them to
  // the build process (to the appropriate loader) and don't exclude them with other node_modules
  'expo-clipboard',
  'expo-blur',
  'expo-linear-gradient',
  'expo-modules-core',
  '@shopify/flash-list',
]

/** Monorepo `packages/` — shared with extension webpack via `config/monorepo-webpack-sdk-aliases.cjs`. */
const packagesDir = REPO_PACKAGES_DIR
const monorepoSdkWebpackAliases = getMonorepoSdkWebpackAliases(packagesDir)

/** Same as `jest.config.cjs`: `craco test` does not load that file; Jest may not resolve `msw/node` via `package.json` exports. */
const mswNodePath = path.join(path.dirname(require.resolve('msw/package.json')), 'lib', 'node', 'index.js')
const mswInterceptorsNodeDir = path.join(
  path.dirname(mswNodePath),
  '..',
  '..',
  '..',
  '@mswjs',
  'interceptors',
  'lib',
  'node',
  'interceptors',
)

function getCacheDirectory(cacheName) {
  // Include the trailing slash to denote that this is a directory.
  return `${path.join(__dirname, 'node_modules/.cache/', cacheName)}/`
}

module.exports = {
  eslint: {
    enable: enableStaticAnalysis,
    pluginOptions(eslintConfig) {
      return Object.assign(eslintConfig, {
        cache: true,
        cacheLocation: getCacheDirectory('eslint'),
        ignorePath: '.gitignore',
        // Use our own eslint/plugins/config, as overrides interfere with caching.
        // This ensures that `yarn start` and `yarn lint` share one cache.
        eslintPath: require.resolve('eslint'),
        resolvePluginsRelativeTo: null,
        baseConfig: null,
      })
    },
  },
  typescript: {
    enableTypeChecking: enableStaticAnalysis,
  },
  jest: {
    configure(jestConfig) {
      const tamaguiWebMapper = getTamaguiWebJestModuleNameMapper({
        resolveRoots: [__dirname, path.join(__dirname, '..', '..')],
      })
      return Object.assign(jestConfig, {
        globals: {
          ...getJestGlobalsInner(),
          __DEV__: true,
        },
        // Default timeout: set via CLI (`craco test --testTimeout=…`) or `config/jest-presets/jest/web-root.config.cjs`.
        // Not set here — Jest 29 rejects `testTimeout` on **project** configs (repo root `projects`).
        cacheDirectory: resolveWebJestCacheDirectory(__dirname),
        transform: {
          ...Object.entries(jestConfig.transform).reduce((transform, [key, value]) => {
            if (value.match(/babel/)) {return transform}
            return { ...transform, [key]: value }
          }, {}),
          '\\.(t|j)sx?$': ['@swc/jest', swcrc],
        },
        // Use d3-arrays's build directly, as jest does not support its exports.
        transformIgnorePatterns: ['d3-array'],
        // `*.permit2-integration.test.*` → `jest.config.permit2-integration.cjs` + 主 `yarn test` 串联
        // `useRoutingAPITrade.integration.test.tsx` → 需后端：`jest.config.routing-integration.cjs` / `yarn test:routing:integration` / CI job
        testPathIgnorePatterns: [
          'e2e',
          '\\.permit2-integration\\.test\\.',
          '\\.wagmi-connectors\\.test\\.',
          'useRoutingAPITrade\\.integration\\.test',
          // Needs local Anvil fork: `yarn test:position-token-uri:anvil` + `jest.config.position-token-uri-anvil.cjs`.
          'usePositionTokenURI\\.anvil\\.integration\\.test',
          // Needs local Anvil fork: `yarn test:swap-e2e-fork-gas` + `jest.config.swap-e2e-fork-gas.cjs`.
          'swapE2eForkGas\\.integration\\.test',
          // Real local TCP (Node + express + supertest); run via `jest.config.node-http-smoke.cjs` — not with setupTests/nock.
          '\\.smoke\\.test\\.js$',
        ],
        testEnvironmentOptions: {
          url: 'http://localhost/',
        },
        // CRA derives modulePaths from cwd; craco `createJestConfig` leaves it empty when Jest
        // starts from the monorepo root — bare `src/*` imports then fail. Parity with jest.config.cjs.
        modulePaths: [path.join(__dirname, 'src')],
        // 与 package.json 里的 `jest.moduleNameMapper` 合并。monorepo 短路径（如 hooks/foo）必须用 ^...$ 锚定，
        // 否则正则会匹配 node_modules 内任意包含该子串的路径（例：wagmi/.../hooks/useConnect.js → 错指到应用层 hook）。
        // 约定见 .cursor/rules/writing-tests.mdc「Jest moduleNameMapper short paths」。
        // Monorepo 裸 specifier（如 routing-api-hooks-allowlist）：`getMonorepoSdkJestModuleNameMapper` →
        // `config/monorepo-webpack-sdk-aliases.cjs`，与 `config/tsconfig/workspace-packages.json` paths 对齐。
        moduleNameMapper: {
          ...(jestConfig.moduleNameMapper || {}),
          ...getMonorepoSdkJestModuleNameMapper(packagesDir),
          // Upstream web alias: bare `uniswap/src/i18n` → index.web-app (no wallet i18n-setup).
          [`^uniswap/src/i18n$`]: path.join(packagesDir, 'uniswap/src/i18n/index.web-app.ts'),
          // NodeNext `.js` bare imports from packages/utilities (e.g. correlation → jsonObject.js)
          [`^utilities/src/(.+)\\.js$`]: `${path.join(packagesDir, 'utilities', 'src').replace(/\\/g, '/')}/$1.ts`,
          '^react-native-reanimated$': require.resolve(
            '../../config/jest-presets/jest/jest-react-native-reanimated-shim.cjs',
            { paths: [__dirname] },
          ),
          '^~/(.*)$': '<rootDir>/src/$1',
          'd3-array': '<rootDir>/../../node_modules/d3-array/dist/d3-array.min.js',
          '^react-native$': 'react-native-web',
          'react-native-gesture-handler': require.resolve('react-native-gesture-handler'),
          '^backend-statsig-local-init$': path.join(__dirname, '..', '..', 'backend', 'src', 'routes', 'statsig.ts'),
          '^msw/node$': mswNodePath,
          '^@mswjs/interceptors/ClientRequest$': path.join(mswInterceptorsNodeDir, 'ClientRequest', 'index.js'),
          '^@mswjs/interceptors/XMLHttpRequest$': path.join(mswInterceptorsNodeDir, 'XMLHttpRequest', 'index.js'),
          '^@mswjs/interceptors/fetch$': path.join(mswInterceptorsNodeDir, 'fetch', 'index.js'),
          // App-local `playwright/{fixtures,mocks,anvil,utils,selectors}` — same contract as
          // register-module-aliases.cjs (npm `playwright` otherwise shadows baseUrl: src).
          ...getPlaywrightAppJestModuleNameMapper(),
          // Cypress fixture JSON under `apps/web/cypress/fixtures` (tsconfig.paths.json baseUrl is app root).
          '^cypress/fixtures/(.*)$': '<rootDir>/cypress/fixtures/$1',
          ...tamaguiWebMapper,
        },
        // 相对路径 `./foo.js` → `foo.ts` 只能靠 resolver（moduleNameMapper 匹配不到不含包名的 request），见 jest-permit2-resolver.cjs
        resolver: require.resolve('./jest-permit2-resolver.cjs'),
        setupFilesAfterEnv: ['<rootDir>/src/setupTests.ts'],
      })
    },
  },
  webpack: {
    plugins: [
      // REACT_APP_* 在 webpack.configure 中合并进 CRA 的 DefinePlugin（env.js 加载后再注入，避免与 .env.defaults 冲突）
      new DefinePlugin({
        __DEV__: isDev,
        'process.env.EXPO_OS': EXPO_OS_WEB_DEFINE_PLUGIN_VALUE,
      }),
      // Webpack 5 does not polyfill node globals, so we do so for those necessary:
      new ProvidePlugin({
        // - react-markdown requires process.cwd
        process: 'process/browser.js',
        Buffer: ['buffer', 'Buffer'],
        React: 'react',
      }),
      new RetryChunkLoadPlugin({
        cacheBust: `function() {
          return 'cache-bust=' + Date.now();
        }`,
        // start:cloud 时通过 Wrangler 代理，chunk 请求较慢，用更长退避与更多重试
        retryDelay: `function(retryAttempt) {
          var baseMs = (typeof process !== 'undefined' && process.env && process.env.PUBLIC_URL) ? 1000 : 500;
          return Math.min(2 ** (retryAttempt - 1) * baseMs, 15000);
        }`,
        maxRetries: process.env.PUBLIC_URL ? 5 : 3,
        // HMR / 重建后 chunk 哈希变化 → 旧 URL 404；重试带 cache-bust 仍无效时整页刷新一次即可对齐新资源。
        // sessionStorage 防止永久 404 时无限刷新；关闭标签页后重试。
        lastResortScript: `
(function(){
  try {
    var k = '__UNI_WEB_CHUNK_LOAD_RELOAD_ONCE__';
    if (typeof sessionStorage !== 'undefined' && !sessionStorage.getItem(k)) {
      sessionStorage.setItem(k, '1');
      window.location.reload();
    }
  } catch (e) {}
})();`,
      }),
    ],
    configure: (webpackConfig) => {
      // CRA env.js 仅加载 .env.defaults；在此应用 .env.local 后再 patch DefinePlugin，避免重复/冲突注入。
      applyMonorepoEnvFileOverridesToProcessEnv()
      applyReactAppEnvDefinePluginContract(webpackConfig, {
        envDefaults,
        getEnvValue,
        commitHash,
      })

      // 配置 output.publicPath 以确保 chunk 文件正确加载
      // 开发环境：使用相对路径或空字符串（webpack dev server 会自动处理）
      // 生产环境：使用相对路径，确保 chunk 文件可以从正确的位置加载
      if (!webpackConfig.output) {
        webpackConfig.output = {}
      }
      // 只在未设置时配置 publicPath（生产环境遵循 PUBLIC_URL，见 getProductionWebpackPublicPath）
      if (webpackConfig.output.publicPath === undefined) {
        webpackConfig.output.publicPath = isProduction ? getProductionWebpackPublicPath() : '/'
      }

      // Match upstream Vite: `.web-app` before `.web` so web-app-specific modules win.
      webpackConfig.resolve.extensions.unshift('.web.tsx')
      webpackConfig.resolve.extensions.unshift('.web.ts')
      webpackConfig.resolve.extensions.unshift('.web.js')
      webpackConfig.resolve.extensions.unshift('.web-app.tsx')
      webpackConfig.resolve.extensions.unshift('.web-app.ts')
      webpackConfig.resolve.extensions.unshift('.web-app.js')

      // Storybook runs `webpack` in production mode for static output; skip default analyzer noise.
      if (isProduction && !isStorybookWebpackBuild()) {
        // Configure bundle analysis based on environment variable
        const bundleAnalyzeMode = readNodeProcessEnv('UNISWAP_ANALYZE_BUNDLE_SIZE')
        const analyzerMode = bundleAnalyzeMode === 'static' ? 'static' : 'json'
        const analyzerConfig = {
          analyzerMode,
          ...(analyzerMode === 'static' && {
            reportFilename: 'report.html',
            openAnalyzer: true,
            generateStatsFile: true,
            statsFilename: 'webpack-stats.json'
          })
        }

        webpackConfig.plugins.push(new BundleAnalyzerPlugin(analyzerConfig))

        // Only include stats configuration if not in static analyzer mode
        if (bundleAnalyzeMode !== 'static') {
          webpackConfig.profile = true
          webpackConfig.stats = {
            usedExports: true,
            optimizationBailout: true,
            moduleTrace: true,
            reasons: true,
            chunks: true,
            modules: true,
          }
        }
      }

      // Configure webpack plugins:
      webpackConfig.plugins = webpackConfig.plugins
        .map((plugin) => {
          // CSS ordering is mitigated through scoping / naming conventions, so we can ignore order warnings.
          // See https://webpack.js.org/plugins/mini-css-extract-plugin/#remove-order-warnings.
          if (plugin.constructor.name == 'MiniCssExtractPlugin') {
            plugin.options.ignoreOrder = true
          }

          // Disable TypeScript's config overwrite, as it interferes with incremental build caching.
          // This ensures that `yarn start` and `yarn typecheck` share one cache.
          if (plugin.constructor.name == 'ForkTsCheckerWebpackPlugin') {
            delete plugin.options.typescript.configOverwrite
            plugin.options.typescript.build = true
            // 子进程通过 config.typescript.memoryLimit 获得 --max-old-space-size，必须写在 typescript 下。
            // 之前误设为 plugin.options.memoryLimit，插件实际读的是 options.typescript.memoryLimit，导致子进程仍用默认 2048MB → OOM。
            plugin.options.typescript.memoryLimit = 12288
          }

          return plugin
        })
        .filter((plugin) => {
          // Case sensitive paths are already enforced by TypeScript.
          // See https://www.typescriptlang.org/tsconfig#forceConsistentCasingInFileNames.
          if (plugin instanceof CaseSensitivePathsPlugin) {return false}

          // IgnorePlugin is used to tree-shake moment locales, but we do not use moment in this project.
          if (plugin instanceof IgnorePlugin) {return false}

          // Remove ModuleScopePlugin to allow imports from outside src/ directory (e.g., monorepo packages)
          const pluginName = plugin && plugin.constructor ? plugin.constructor.name : 'unknown'
          if (pluginName === 'ModuleScopePlugin') {
            // Intentionally no console.* here: `webpack.configure` runs under Jest (e.g. craco integration test)
            // and `jest-fail-on-console` treats any `console.log` as a failure.
            return false
          }

          return true
        })

      // Node-only Jest helpers (`*.node.ts`, `undici`) must never enter the CRA graph.
      // Babel strips `webpackIgnore` magic comments, so dynamic `require('./foo.node')` still bundles.
      webpackConfig.plugins.push(
        new IgnorePlugin({
          resourceRegExp: /[/\\][^/\\]+\.node\.tsx?$/,
        }),
        new IgnorePlugin({
          checkResource(resource) {
            return resource === 'undici' || resource.startsWith('undici/')
          },
        }),
      )

      // Configure webpack externals to handle react-native-web
      webpackConfig.externals = webpackConfig.externals || {}
      if (typeof webpackConfig.externals === 'object') {
        // Don't externalize react-native-web as it needs React to be available
        // webpackConfig.externals['react-native-web'] = 'react-native-web'
      }

      // Configure webpack resolution:
      // Remove ModuleScopePlugin from resolve.plugins if present
      const resolvePlugins = (webpackConfig.resolve.plugins || []).filter((plugin) => {
        // Remove ModuleScopePlugin to allow imports from outside src/ directory
        const pluginName = plugin && plugin.constructor ? plugin.constructor.name : 'unknown'
        if (pluginName === 'ModuleScopePlugin') {
          // See plugins.filter above — avoid `console.log` in code paths exercised by Jest.
          return false
        }
        return true
      })

      // TypeScript ESM 源码常用 `import './x.js'`，磁盘上实为 `x.ts`。不配置则 webpack 找不到模块，
      // 会表现为整包 “module has no exports”（v3-sdk 等仍 alias 到 src 时必现）。
      // permit2：官方 Uniswap/sdks 布局 dist/esm/src（与 package exports.import 一致）。
      //
      // **顺序必须是 `.js` 优先**：若写成 `['.ts', '.tsx', '.js']`，在同时存在 `dist/foo.js` 与 `src/foo.ts`
      //（例如 `@tamagui/static`）时会错误命中源码，`tamagui-loader` → `@tamagui/static` 会走到 `src/*.ts` + esbuild-register 崩。
      // 先找同名 `.js`（构建产物），没有再回退 `.ts` / `.tsx`（仅 TS 的模块仍可用）。
      webpackConfig.resolve.extensionAlias = {
        ...(webpackConfig.resolve.extensionAlias || {}),
        '.js': ['.js', '.ts', '.tsx'],
      }

      const tamaguiCorePkg = path.dirname(require.resolve('@tamagui/core/package.json'))
      const tamaguiWebPkg = path.dirname(require.resolve('@tamagui/web/package.json'))

      webpackConfig.resolve = Object.assign(webpackConfig.resolve, {
        alias: {
          ...webpackConfig.resolve.alias,
          // Match Uniswap/interface `~/` → `src/` for features/Liquidity chart sync.
          '~': path.resolve(__dirname, 'src'),
          // Upstream: exact alias so web does not import wallet `i18n-setup` (mobile/extension keep default index.ts).
          'uniswap/src/i18n$': path.resolve(__dirname, '../../packages/uniswap/src/i18n/index.web-app.ts'),
          // Webpack: package `types` is index.d.mts re-exporting missing ./index.js (Tamagui extractor avoids the package via Button Trans detection).
          'react-i18next$': path.join(
            path.dirname(require.resolve('react-i18next/package.json')),
            'dist',
            'es',
            'index.js',
          ),
          // Userland punycode (align with idna-uts46-hx patch). Vite/Rspack: config/bundler-punycode-alias.examples.md
          punycode: require.resolve('punycode/punycode.js'),
          /** 与根 resolutions 一致，强制单一物理包，避免控制台 “Detected multiple Jotai instances” */
          jotai: path.dirname(require.resolve('jotai/package.json')),
          '@web3-react/core': path.resolve(__dirname, 'src/connection/web3reactShim.ts'),
          'hooks/useConnect': path.resolve(__dirname, 'src/hooks/useConnect.tsx'),
          '@/hooks/useConnect': path.resolve(__dirname, 'src/hooks/useConnect.tsx'),
          [path.resolve(__dirname, 'src/hooks/useConnect.tsx')]: path.resolve(__dirname, 'src/hooks/useConnect.tsx'),
          ...monorepoSdkWebpackAliases,
          crypto: require.resolve('expo-crypto'),
          'react-native-gesture-handler$': require.resolve('react-native-gesture-handler'),
          'react-native$': 'react-native-web',
        },
        plugins: resolvePlugins,
        // Webpack 5 does not resolve node modules, so we do so for those necessary:
        fallback: {
          // - react-markdown requires path
          path: require.resolve('path-browserify'),
          fs: require.resolve('browserify-fs'),
          os: require.resolve('os-browserify/browser'),
          stream: require.resolve('stream-browserify'),
        },
      })

      /**
       * 全局把 `@tamagui/core$` / `@tamagui/web$` 指到 `dist/esm/index.mjs` 时，`require()`（CommonJS，如
       * `@tamagui/static` / `react-native-web-internals`）会去加载 ESM → `Unexpected token 'export'`。
       * 按依赖类型拆分：`esm` 用 ESM 产物（与原先顶层 alias 一致，避免 star re-export 塌缩）；
       * `commonjs` 用 `dist/cjs/index.cjs`（与 package.json exports.require 一致）。
       * @see https://webpack.js.org/configuration/resolve/#resolvebydependency
       */
      webpackConfig.resolve.byDependency = {
        ...(webpackConfig.resolve.byDependency || {}),
        esm: {
          ...(webpackConfig.resolve.byDependency?.esm || {}),
          alias: {
            ...(webpackConfig.resolve.byDependency?.esm?.alias || {}),
            '@tamagui/core$': path.join(tamaguiCorePkg, 'dist/esm/index.mjs'),
            '@tamagui/web$': path.join(tamaguiWebPkg, 'dist/esm/index.mjs'),
          },
        },
        commonjs: {
          ...(webpackConfig.resolve.byDependency?.commonjs || {}),
          alias: {
            ...(webpackConfig.resolve.byDependency?.commonjs?.alias || {}),
            '@tamagui/core$': path.join(tamaguiCorePkg, 'dist/cjs/index.cjs'),
            '@tamagui/web$': path.join(tamaguiWebPkg, 'dist/cjs/index.cjs'),
          },
        },
      }

      const craOneOfContainer = resolveCraOneOfContainer(webpackConfig)
      if (!craOneOfContainer || !Array.isArray(craOneOfContainer.oneOf)) {
        throw new Error(
          '[CRACO] Could not find webpack `module.rules` entry with `oneOf`. Expected CRA or Storybook with @storybook/preset-create-react-app.',
        )
      }

      // Retain source maps for node_modules packages:
      if (webpackConfig.module.rules[0]) {
        webpackConfig.module.rules[0] = {
          ...webpackConfig.module.rules[0],
          exclude: /node_modules/,
        }
      }

      // Configure webpack transpilation (create-react-app specifies transpilation rules in a oneOf):
      craOneOfContainer.oneOf = craOneOfContainer.oneOf.map((rule) => {
        if (rule.loader && rule.loader.match(/babel-loader/)) {
          rule.loader = 'swc-loader'
          rule.options = swcrc

          rule.include = (inPath) => {
            // if not a node_module (except for the ones we want to compile)
            // we parse with SWC (so other packages in monorepo are importable)
            if (inPath.match(/node_modules/)) {
              return compileNodeModules.some((nodeModule) => inPath.includes(nodeModule))
            }
            return true
          }
        }
        return rule
      })

      const tamaguiLoaderOptions = {
        config: '../../packages/ui/src/tamagui.config.ts',
        components: ['ui'],
        // add files here that should be parsed by the compiler from within any of the apps/*
        importsWhitelist: ['constants.js'],
        disableExtraction: isDev,
      }

      /** Reanimated Babel plugin entry — must stay last in any `plugins` array that includes other plugins. */
      const reanimatedBabelPluginEntry = [
        'react-native-reanimated/plugin',
        { globals: ['__scanCodes', '__scanOCR'] },
      ]

      function isUnderAppsWebSrc(absPath) {
        const n = absPath.replace(/\\/g, '/')
        return n.includes('/apps/web/src/') && !n.includes('node_modules')
      }

      // add tamagui compiler for web files
      // it does three stages (loaders run last to first):
      //   1. esbuild-loader just to strip types
      //   2. tamagui-loader optimizes and adds helpful dev data- attributes
      //   3. then swc finishes using our options
      craOneOfContainer.oneOf.unshift({
        test: /.tsx?$/,
        exclude: (file) => file.includes('node_modules'),
        use: [
          // one after to remove the jsx
          {
            loader: 'swc-loader',
            options: swcrc
          },

          // tamagui optimizes the jsx
          {
            loader: 'tamagui-loader',
            options: tamaguiLoaderOptions,
          },

          // one before just to remove types
          {
            loader: 'esbuild-loader',
            options: {
              target: 'es2022',
              jsx: 'preserve',
              minify: false,
            },
          },
        ],
      })

      // since wallet package uses react-native-dotenv and that needs a babel plugin
      // adding this before the swc loader
      craOneOfContainer.oneOf.unshift({
        loader: 'babel-loader',
        // Normalize slashes: on Windows webpack paths use `\`, so `/uniswap\/src/` never matched and
        // Reanimated's Babel plugin never ran → "not a worklet" for hooks in packages/uniswap.
        include: (absPath) => {
          const n = absPath.replace(/\\/g, '/')
          return n.includes('/uniswap/src/') && /\.(jsx?|tsx?)$/.test(n)
        },
        // Babel transpiles to cjs so any code that requires tree-shaking of it's dependencies
        // must be excluded here and processed by swc instead.
        // The downstream dependency that we need to be tree-shaken is listed next to each exclude.
        exclude: shouldExcludeUniswapSrcFromRnBabel,
        options: {
          presets: ['module:@react-native/babel-preset'],
          plugins: [
            [
              'module:react-native-dotenv',
              {
                // ideally use envName here to add a mobile namespace but this doesn't work when sharing with dotenv-webpack
                moduleName: 'react-native-dotenv',
                path: '../../.env.defaults', // must use this path so this file can be shared with web since dotenv-webpack is less flexible
                safe: true,
                allowUndefined: false,
              },
            ],
            // Must be last: https://github.com/software-mansion/react-native-reanimated/issues/3364
            reanimatedBabelPluginEntry,
          ],
        },
      })

      // Reanimated ships JSX in .js under lib/module; default oneOf skips most node_modules.
      // Use ecmascript+jsx parser (main .swcrc is typescript-oriented).
      craOneOfContainer.oneOf.unshift({
        test: /\.js$/,
        include: (absPath) => absPath.replace(/\\/g, '/').includes('/react-native-reanimated/'),
        resolve: { fullySpecified: false },
        use: {
          loader: 'swc-loader',
          options: {
            jsc: {
              ...swcrc.jsc,
              parser: { syntax: 'ecmascript', jsx: true },
            },
            env: swcrc.env,
          },
        },
      })

      // apps/web/src: same esbuild → tamagui → swc pipeline, plus Babel pass for Reanimated worklets.
      // No emit presets here — only parse TS/JSX and run `react-native-reanimated/plugin` so tamagui still sees JSX.
      // Loaders run bottom-to-top: esbuild → babel → tamagui → swc.
      craOneOfContainer.oneOf.unshift({
        test: /\.tsx?$/,
        include: isUnderAppsWebSrc,
        use: [
          { loader: 'swc-loader', options: swcrc },
          { loader: 'tamagui-loader', options: tamaguiLoaderOptions },
          {
            loader: 'babel-loader',
            options: {
              parserOpts: {
                sourceType: 'module',
                plugins: [
                  ['typescript', { isTSX: true }],
                  'jsx',
                ],
              },
              plugins: [reanimatedBabelPluginEntry],
              cacheDirectory: getCacheDirectory('babel-web-reanimated'),
              cacheCompression: false,
            },
          },
          {
            loader: 'esbuild-loader',
            options: {
              target: 'es2022',
              jsx: 'preserve',
              minify: false,
            },
          },
        ],
      })

      // 见 isNonTamaguiMonorepoSdkSource：这些 workspace SDK 不可走 tamagui-loader。
      // 必须在 oneOf 最前（先于 tamagui 那条「全部非 node_modules tsx」规则）。
      craOneOfContainer.oneOf.unshift({
        test: /\.tsx?$/,
        include: isNonTamaguiMonorepoSdkSource,
        use: [
          { loader: 'swc-loader', options: swcrc },
          {
            loader: 'esbuild-loader',
            options: {
              target: 'es2022',
              jsx: 'preserve',
              minify: false,
            },
          },
        ],
      })

      // babel-loader 对 uniswap/src 排除了 transactions/swap/types（见下条 exclude），这些 .ts 否则会命中
      // 全局 tamagui 规则 → 破坏 class extends SDK（V2DutchOrderTrade 等 super 非 function）。
      craOneOfContainer.oneOf.unshift({
        test: /\.tsx?$/,
        include: (absPath) => {
          const n = absPath.replace(/\\/g, '/')
          return (
            n.includes('/packages/uniswap/src/features/transactions/swap/types/') &&
            /\.(jsx?|tsx?)$/.test(n)
          )
        },
        use: [
          { loader: 'swc-loader', options: swcrc },
          {
            loader: 'esbuild-loader',
            options: {
              target: 'es2022',
              jsx: 'preserve',
              minify: false,
            },
          },
        ],
      })

      // TODO(WEB-3632): Tamagui linear gradient isn't fully-specified, temporary
      webpackConfig.module.rules.unshift({
        test: /\.m?js$/,
        resolve: {
          fullySpecified: false,
        },
      })

      // Run terser compression on node_modules before tree-shaking, so that tree-shaking is more effective.
      // This works by eliminating dead code, so that webpack can identify unused imports and tree-shake them;
      // it is only necessary for node_modules - it is done through linting for our own source code -
      // see https://medium.com/engineering-housing/dead-code-elimination-and-tree-shaking-at-housing-part-1-307a94b30f23#7e03:
      webpackConfig.module.rules.push({
        enforce: 'post',
        test: /node_modules.*\.(js)$/,
        // Reanimated ships JSX inside .js under lib/module; terser parses JS only and throws on `<`.
        exclude: (absPath) => absPath.replace(/\\/g, '/').includes('/react-native-reanimated/'),
        loader: path.join(__dirname, 'scripts/terser-loader.js'),
        options: {
          compress: true,
          mangle: false,
        },
      })

      // Configure webpack optimization:
      webpackConfig.optimization = Object.assign(
        webpackConfig.optimization,
        isProduction
          ? {
              usedExports: true,
              sideEffects: true,
              // Optimize over all chunks, instead of async chunks (the default), so that initial chunks are also included.
              splitChunks: {
                chunks: 'all',
               },
            }
          : {}
      )

      if (isProduction) {
        webpackConfig.mode = 'production'
      }

      // Configure webpack resolution. webpackConfig.cache is unused with swc-loader, but the resolver can still cache:
      webpackConfig.resolve = Object.assign(webpackConfig.resolve, { unsafeCache: true })

      // App bundle only: drop stories from `craco build`. Storybook applies the same `configure()`
      // hook — must not ignore stories there (set `STORYBOOK=1` in `.storybook/main.ts`).
      if (!isStorybookWebpackBuild()) {
        webpackConfig.module.rules.push({
          test: /\.stories\.[tj]sx?$|\.mdx$/,
          use: 'ignore-loader',
        })
      }

      const bundleAnalyzeMode = readNodeProcessEnv('UNISWAP_ANALYZE_BUNDLE_SIZE')
      if (bundleAnalyzeMode) {
        webpackConfig.plugins.push(
          new BundleAnalyzerPlugin({
            analyzerMode: bundleAnalyzeMode,
            openAnalyzer: true,
            reportFilename: 'bundle-report.html',
          })
        );
      }

      // Last: `baseUrl: "."` must not strip CRA-style `src/` short imports. ESM graph uses
      // `resolve.byDependency.esm` (see overlay: only node_modules). Keep baseUrl as app root.
      const resolveModules = prependAppSrcToWebpackResolveModules(webpackConfig, __dirname)
      if (isDev) {
        // Prove cold start picked up craco resolve (HMR does not reload this file).
        // eslint-disable-next-line no-console -- intentional one-shot boot signal
        console.log('[CRACO] resolve.modules[0] (app src):', resolveModules[0])
      }

      return webpackConfig
    },
  },
  devServer: {
    allowedHosts: "all",
    client: {
      // Funnel HTTPS: derive wss + host + public port from the browser location (not local PORT).
      webSocketURL: wdsSocketFromLocation
        ? `auto://0.0.0.0:0${wdsSocketPath.startsWith('/') ? wdsSocketPath : `/${wdsSocketPath}`}`
        : {
            ...(wdsSocketHost ? { hostname: wdsSocketHost } : {}),
            pathname: wdsSocketPath,
            port: devServerListenPort,
          },
      // Playwright: disable overlay so it does not intercept clicks. Otherwise CRA default overlay plus a
      // runtime-error filter. `runtimeErrors` is serialized with Function#toString and rebuilt in the
      // browser, so it must not reference anything outside its own body.
      overlay: isPlaywrightE2E
        ? false
        : {
            errors: true,
            warnings: false,
            runtimeErrors: (error) => {
              // eslint-disable-next-line no-undef -- body runs in the browser after webpack-dev-server serializes it
              const filter = typeof window === 'undefined' ? undefined : window.__UNISWAP_DEV_OVERLAY_RUNTIME_ERROR_FILTER__
              return typeof filter === 'function' ? filter(error) : true
            },
          },
    },
    // 配置 devMiddleware.publicPath 以确保 chunk 文件正确加载
    // 开发环境中，webpack dev server 会自动处理 chunk 路径
    devMiddleware: {
      publicPath: '/',
    },
    // SPA fallback 必须指向 webpack 内存中的入口（`/`），不能写 `/index.html`：
    // 否则会直出 public/index.html 模板，EJS / %PUBLIC_URL% 未替换 → 页面白屏。
    historyApiFallback: {
      disableDotRule: true,
      index: '/',
      rewrites: [
        { from: /^(?!\/v2\/|\/v1\/|\/api\/|\/wc-relay).*$/, to: '/' },
      ],
    },
    // GraphQL 订阅：graphql-ws 走 ws://localhost:PORT/v1/graphql，须把 HTTP upgrade 转到后端（与 setupProxy 同一代理实例）。
    // 顺序：webpack-dev-server 先执行 onBeforeSetupMiddleware（CRA 加载 setupProxy），再执行本 setupMiddlewares，故 require(setupProxy) 时 graphqlWsUpgrade 已就绪。详见 PROXY_IMPLEMENTATION.md「GraphQL 订阅（WebSocket）与 craco / setupProxy 顺序」。
    setupMiddlewares: (middlewares, devServer) => {
      if (!devServer) {
        return middlewares
      }
      const setupProxyPath = path.resolve(__dirname, 'src/setupProxy.js')
      const graphqlHttpPath = resolveDevGraphqlHttpMountPath()
      if (isDev && devServer.httpServer) {
        try {
          // eslint-disable-next-line import/no-dynamic-require, global-require
          const setupProxyModule = require(setupProxyPath)
          const graphqlUpgrade = setupProxyModule.graphqlWsUpgrade
          const walletConnectRelayUpgrade = setupProxyModule.walletConnectRelayWsUpgrade
          if (typeof graphqlUpgrade === 'function') {
            devServer.httpServer.on('upgrade', (req, socket, head) => {
              const pathname = (req.url || '').split('?')[0] || ''
              if (pathname === graphqlHttpPath) {
                graphqlUpgrade(req, socket, head)
                return
              }
              if (pathname === '/wc-relay' || pathname.startsWith('/wc-relay/')) {
                if (typeof walletConnectRelayUpgrade === 'function') {
                  walletConnectRelayUpgrade(req, socket, head)
                } else {
                  console.warn(
                    '[CRACO] setupProxy.walletConnectRelayWsUpgrade missing; restart dev server after pulling setupProxy changes',
                  )
                }
              }
            })
            console.log(
              `[CRACO] GraphQL WebSocket upgrade: ${graphqlHttpPath} → backend (same origin as dev server)`,
            )
            if (typeof walletConnectRelayUpgrade === 'function') {
              console.log('[CRACO] WalletConnect relay WebSocket upgrade: /wc-relay → relay.walletconnect.org')
            }
          } else {
            console.warn(
              '[CRACO] setupProxy.graphqlWsUpgrade missing; ensure onBeforeSetupMiddleware ran before setupMiddlewares',
            )
          }
        } catch (e) {
          console.warn('[CRACO] Failed to attach GraphQL WS upgrade proxy:', e.message)
        }
      }
      return middlewares
    },
  },
}
