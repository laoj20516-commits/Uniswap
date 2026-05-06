import type { StorybookConfig } from '@storybook/react-webpack5'
import { DefinePlugin } from 'webpack'

import { dirname, join, resolve } from 'path'

// Keep Storybook env resolution aligned with CRA dev/test pipeline.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('../../../scripts/load-env-defaults.cjs')()

const isDev = process.env.NODE_ENV === 'development'

function buildStorybookClientEnv(): Record<string, string> {
  const passthrough = Object.entries(process.env).filter(([key, value]) => key.startsWith('REACT_APP_') && value)
  return {
    NODE_ENV: process.env.NODE_ENV ?? 'development',
    PUBLIC_URL: process.env.PUBLIC_URL ?? '',
    STORYBOOK: '1',
    ...(Object.fromEntries(passthrough) as Record<string, string>),
  }
}

// Same webpack pipeline as `craco start` / `craco build` (RN Reanimated, Expo packages with JSX
// in `.js`, Tamagui, monorepo aliases). `@storybook/preset-create-react-app` only loads CRA rules.
// eslint-disable-next-line @typescript-eslint/no-require-imports -- craco is CommonJS
const cracoWebpack = require('../craco.config.cjs').webpack as {
  configure: (config: any, ctx: Record<string, unknown>) => any
}

/**
 * This function is used to resolve the absolute path of a package.
 * It is needed in projects that use Yarn PnP or are set up within a monorepo.
 */
function getAbsolutePath(value: string): any {
  return dirname(require.resolve(join(value, 'package.json')))
}
const config: StorybookConfig = {
  stories: [
    './*.mdx',
    '../src/**/*.stories.?(ts|tsx)',
    '../../../packages/ui/**/*.stories.?(ts|tsx)',
    '../../../packages/ui/**/*.mdx',
    '../../../packages/uniswap/src/**/*.stories.?(ts|tsx|js|jsx)',
    '../../../packages/uniswap/**/*.mdx',
  ],
  // Default `react-docgen` is weaker on TS; use the TS plugin for prop tables. No per-file exclude:
  // `walletConnect.ts` avoids top-level `throw` so docgen parsers are less likely to choke.
  typescript: {
    reactDocgen: 'react-docgen-typescript',
    reactDocgenTypescriptOptions: {
      shouldExtractLiteralValuesFromEnum: true,
    },
  },
  addons: [
    getAbsolutePath('@storybook/preset-create-react-app'),
    getAbsolutePath('@storybook/addon-essentials'),
    getAbsolutePath('@chromatic-com/storybook'),
    getAbsolutePath('@storybook/addon-interactions'),
    getAbsolutePath('storybook-addon-pseudo-states'),
  ],
  framework: {
    name: getAbsolutePath('@storybook/react-webpack5'),
    options: {},
  },
  staticDirs: ['../public'],
  webpackFinal: (webpackConfig) => {
    process.env.STORYBOOK = '1'

    if (!webpackConfig.plugins) {
      webpackConfig.plugins = []
    }

    webpackConfig.plugins = webpackConfig.plugins.filter(
      (plugin) =>
        plugin?.constructor.name !== 'ESLintWebpackPlugin' &&
        plugin?.constructor.name !== 'ForkTsCheckerWebpackPlugin',
    )

    const merged = cracoWebpack.configure(webpackConfig, {})
    const storybookClientEnv = buildStorybookClientEnv()

    merged.plugins ??= []
    merged.plugins.push(
      new DefinePlugin({
        __DEV__: isDev,
        __RUNTIME_REACT_APP_ENV__: JSON.stringify(storybookClientEnv),
      }),
    )

    // This modifies the existing image rule to exclude `.svg` files
    // since we handle those with `@svgr/webpack`.
    const imageRule =
      merged?.module?.rules &&
      merged.module.rules.find((rule: { test?: RegExp } | string) => {
        if (rule && typeof rule !== 'string' && rule.test instanceof RegExp) {
          return rule.test.test('.svg')
        }

        return
      })

    if (imageRule && typeof imageRule !== 'string') {
      imageRule.exclude = /\.svg$/i
    }

    merged?.module?.rules &&
      merged.module.rules.push({
        test: /\.svg$/i,
        use: ['@svgr/webpack'],
      })

    merged.resolve ??= {}

    merged.resolve.fallback = {
      ...(merged.resolve.fallback || {}),
      os: false,
    }

    merged.resolve.modules = [resolve(__dirname, '../src'), 'node_modules']

    // Storybook + Tamagui preview bundles are multi‑MB by design; keep hints but raise limits so
    // only pathological regressions (e.g. accidental 50MB chunk) surface as warnings.
    merged.performance = {
      ...(merged.performance || {}),
      // Measured preview: main iframe chunk ~14 MiB, entrypoint ~22 MiB (Tamagui + app graph).
      maxAssetSize: 20 * 1024 * 1024,
      maxEntrypointSize: 32 * 1024 * 1024,
      hints: 'warning',
    }

    return merged
  },
}
export default config
