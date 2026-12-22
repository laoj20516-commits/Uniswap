/**
 * 阻断向上解析到盘符根目录的 ESLint 配置；与 `packages/eslint-config/node`（CLI / Node）对齐。
 * `src`、`scripts`、`infra` 分属不同 `tsconfig`，需在 `parserOptions.project` 中拆开（typed rules 如 local-rules/prevent-this-method-destructure）。
 */
require('@uniswap/eslint-config/load')

module.exports = {
  root: true,
  extends: ['@uniswap/eslint-config/node'],
  ignorePatterns: [
    'node_modules',
    'dist',
    '.turbo',
    '.eslintrc.cjs',
    // Build tooling only — not in src/scripts/infra tsconfig programs (typed rules need project)
    'tsup.config.ts',
    'infra/cdk.out.*/**',
    'infra/cdk.out/**',
  ],
  overrides: [
    {
      files: ['src/**/*.ts'],
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
      },
    },
    {
      // AWS CDK app — own program (`infra/tsconfig.json`); typed rules need parserOptions.project
      files: ['infra/**/*.ts'],
      parserOptions: {
        project: './infra/tsconfig.json',
        tsconfigRootDir: __dirname,
      },
      rules: {
        // CDK entry / construct factories: console & index filenames are conventional
        'no-console': 'off',
        'check-file/no-index': 'off',
      },
    },
    {
      files: ['scripts/**/*.ts'],
      parserOptions: {
        project: './tsconfig.scripts.json',
        tsconfigRootDir: __dirname,
      },
      rules: {
        // CLI 工具输出；与 packages/eslint-config/base 中全局 `**/backend/scripts/**` 对齐
        'no-console': 'off',
        'react/forbid-elements': 'off',
        'local-rules/prevent-this-method-destructure': 'off',
        'guard-for-in': 'off',
      },
    },
    {
      files: [
        'src/scripts/**/*.ts',
        'src/worker/**/*.ts',
        'src/services/playwrightExploreWarmup/generateLocalFixtures.ts',
        'src/services/playwrightExploreWarmup/runWorkerEntry.ts',
      ],
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: __dirname,
      },
      rules: {
        'no-console': 'off',
        'guard-for-in': 'off',
      },
    },
    {
      // 后端惯例：入口 `src/index.ts`、路由/graphql 等 barrel `**/index.ts`；重命名会破坏 import 路径与 package.json
      files: ['src/**/index.ts'],
      rules: {
        'check-file/no-index': 'off',
      },
    },
    {
      // 子图/上游探测脚本式日志较多；与 scripts 一致关闭 no-console
      files: ['src/proxy-gateway.ts'],
      rules: {
        'no-console': 'off',
      },
    },
    {
      // Jest / 动态 require：集成与单测里常见，不必与生产源码同一套约束
      files: [
        'src/graphql/**/*.test.ts',
        'src/routes/**/*.test.ts',
        'src/services/**/*.test.ts',
        'src/utils/**/*.test.ts',
        'src/test/**/*.test.ts',
      ],
      rules: {
        'jest/no-export': 'off',
        'jest/no-conditional-expect': 'off',
        'jest/no-standalone-expect': 'off',
        'jest/expect-expect': 'off',
        '@typescript-eslint/no-require-imports': 'off',
      },
    },
    {
      // 解析器聚合文件名为 index.test.ts；check-file 仍视为禁止的 index
      files: ['src/graphql/resolvers/index.test.ts'],
      rules: {
        'check-file/no-index': 'off',
      },
    },
    {
      // graphql-ws 的 useServer 非 React；规则误报
      files: ['src/graphql/websocketServer.ts'],
      rules: {
        'react-hooks/rules-of-hooks': 'off',
      },
    },
    {
      files: ['src/graphql/utils/graphQLcache.ts'],
      rules: {
        'no-console': 'off',
        'security/detect-non-literal-regexp': 'off',
      },
    },
    {
      files: [
        'src/graphql/services/interfaceDataApiForwarder.ts',
        'src/graphql/services/localDataService.ts',
        'src/graphql/utils/CacheCleanupManager.ts',
        'src/routes/functions/defaultMeta.ts',
      ],
      rules: {
        'security/detect-non-literal-regexp': 'off',
      },
    },
    {
      files: ['src/routes/gatingFlags.ts'],
      rules: {
        '@typescript-eslint/prefer-enum-initializers': 'off',
      },
    },
    {
      files: [
        'src/routes/admin.ts',
        'src/routes/aggregator.ts',
        'src/routes/aptos.ts',
        'src/routes/chart.ts',
        'src/routes/proxy.ts',
        'src/routes/solana.ts',
        'src/routes/tron.ts',
        'src/routes/tokens.ts',
        'src/routes/imageProxy.ts',
        'src/routes/functions/api/image/tokens.ts',
        'src/routes/functions/api/image/pools.ts',
      ],
      rules: {
        'no-console': 'off',
      },
    },
  ],
}
