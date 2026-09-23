'use strict'

const path = require('path')
const webpack = require('webpack')
const { getMonorepoSdkWebpackAliases } = require('../../../config/monorepo-webpack-sdk-aliases.cjs')

const cypressDir = __dirname
const repoRoot = path.resolve(cypressDir, '..', '..', '..')
const packagesDir = path.join(repoRoot, 'packages')
const webSrcDir = path.join(repoRoot, 'apps', 'web', 'src')
const packagesUiSrc = path.join(packagesDir, 'ui', 'src')
const packagesUniswapSrc = path.join(packagesDir, 'uniswap', 'src')
const packagesUtilitiesSrc = path.join(packagesDir, 'utilities', 'src')
const packagesWalletSrc = path.join(packagesDir, 'wallet', 'src')
const reactNativeDotenvStub = path.join(cypressDir, 'test-utils', 'reactNativeDotenv.stub.cjs')

const monorepoAliases = getMonorepoSdkWebpackAliases(packagesDir)

/**
 * Webpack options for @cypress/webpack-preprocessor (Cypress 15 + monorepo TS6059 fix).
 * - rootDir/baseUrl live in cypress/tsconfig.json (repo root).
 * - Asset modules avoid "parse failed" on PNG/SVG/fonts pulled from packages.
 */
module.exports = {
  mode: 'development',
  devtool: false,
  context: repoRoot,
  resolve: {
    // Match apps/web craco: prefer `.web.ts(x)` so Cypress spec bundles resolve platform splits
    // (e.g. `utilities/src/environment/env` → `env.web.ts`, not the all-stub `env.ts`).
    extensions: ['.web.tsx', '.web.ts', '.tsx', '.ts', '.jsx', '.js', '.json'],
    extensionAlias: {
      '.js': ['.ts', '.tsx', '.js'],
    },
    symlinks: true,
    alias: {
      ...monorepoAliases,
      // Anchor `$` on bare `ui` — otherwise `ui/src/assets` wrongly maps to `index.ts/src/assets`.
      ui$: path.join(packagesUiSrc, 'index.ts'),
      'ui/src/assets$': path.join(packagesUiSrc, 'assets', 'index.ts'),
      'ui/src/': `${packagesUiSrc}${path.sep}`,
      uniswap$: path.join(packagesUniswapSrc, 'index.ts'),
      'uniswap/src/': `${packagesUniswapSrc}${path.sep}`,
      utilities$: path.join(packagesUtilitiesSrc, 'index.ts'),
      'utilities/src/': `${packagesUtilitiesSrc}${path.sep}`,
      wallet$: path.join(packagesWalletSrc, 'index.ts'),
      'wallet/src/': `${packagesWalletSrc}${path.sep}`,
      'react-native-dotenv': reactNativeDotenvStub,
      // Match apps/web `tsconfig` baseUrl `src` (specs or fixtures may import `constants/*`, `state/*`).
      constants: path.join(webSrcDir, 'constants'),
      state: path.join(webSrcDir, 'state'),
    },
    fallback: {
      path: require.resolve('path-browserify'),
      fs: require.resolve('browserify-fs'),
      os: require.resolve('os-browserify/browser'),
      stream: require.resolve('stream-browserify'),
    },
  },
  module: {
    rules: [
      {
        test: /\.(tsx?|jsx?)$/,
        exclude: [/node_modules\/(?!(@ethersproject|@uniswap|@laotl5342|uuid)\/).*/],
        use: [
          {
            loader: require.resolve('ts-loader'),
            options: {
              transpileOnly: true,
              configFile: path.join(cypressDir, 'tsconfig.json'),
              onlyCompileBundledFiles: true,
            },
          },
        ],
      },
      {
        test: /\.(png|jpe?g|gif|svg|webp|ico|woff2?|eot|ttf|otf|mp4|webm)$/i,
        type: 'asset/source',
      },
    ],
  },
  plugins: [
    // cypress-hardhat pulls in `assert` / `util` which expect `process` (Webpack 5 no longer polyfills Node globals).
    new webpack.ProvidePlugin({
      process: 'process/browser.js',
      Buffer: ['buffer', 'Buffer'],
    }),
  ],
}
