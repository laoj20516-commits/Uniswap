'use strict'

const path = require('path')
const { getMonorepoSdkWebpackAliases } = require('../../../config/monorepo-webpack-sdk-aliases.cjs')

const cypressDir = __dirname
const repoRoot = path.resolve(cypressDir, '..', '..', '..')
const packagesDir = path.join(repoRoot, 'packages')
const webSrcDir = path.join(repoRoot, 'apps', 'web', 'src')
const uiSrcDir = path.join(packagesDir, 'ui', 'src')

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
    extensions: ['.tsx', '.ts', '.jsx', '.js', '.json'],
    extensionAlias: {
      '.js': ['.ts', '.tsx', '.js'],
    },
    symlinks: true,
    alias: {
      ...monorepoAliases,
      // Workspace `ui` package — same resolution strategy as apps/web (tsconfig paths + bundler).
      ui: path.join(uiSrcDir, 'index.ts'),
      'ui/src': uiSrcDir,
      // Match apps/web `tsconfig` baseUrl `src` (specs or fixtures may import `constants/*`, `state/*`).
      constants: path.join(webSrcDir, 'constants'),
      state: path.join(webSrcDir, 'state'),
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
        test: /\.(png|jpe?g|gif|svg|webp|ico|woff2?|eot|ttf|otf)$/i,
        type: 'asset/source',
      },
    ],
  },
}
