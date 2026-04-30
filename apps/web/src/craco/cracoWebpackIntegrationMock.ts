/**
 * Minimal CRA-shaped `webpack.Configuration` for exercising `craco.config.cjs` → `webpack.configure`
 * without running react-scripts or webpack. Not a full CRA clone — only what `configure()` reads/mutates.
 */
import { IgnorePlugin } from 'webpack'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- no bundled types for CJS plugin
const CaseSensitivePathsPlugin = require('case-sensitive-paths-webpack-plugin')

/**
 * Builds a fresh config object (call per test so `configure()` mutations do not leak).
 */
export function createMinimalCraWebpackConfigForCracoIntegration(): Record<string, unknown> {
  const babelOneOfRule = {
    test: /\.(j|t)sx?$/,
    loader: 'babel-loader',
    options: { cacheDirectory: true },
    include: () => true,
  }

  function MiniCssExtractPlugin(this: { options: Record<string, unknown> }, opts?: { options?: unknown }) {
    this.options = (opts as { options?: Record<string, unknown> })?.options ?? { ignoreOrder: false }
  }
  Object.defineProperty(MiniCssExtractPlugin, 'name', { value: 'MiniCssExtractPlugin' })

  function ForkTsCheckerWebpackPlugin(this: { options: { typescript: Record<string, unknown> } }, opts?: {
    typescript?: Record<string, unknown>
  }) {
    this.options = {
      typescript: {
        configOverwrite: { compilerOptions: {} },
        build: false,
        ...(opts?.typescript ?? {}),
      },
    }
  }
  Object.defineProperty(ForkTsCheckerWebpackPlugin, 'name', { value: 'ForkTsCheckerWebpackPlugin' })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mini = new (MiniCssExtractPlugin as any)({})
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fork = new (ForkTsCheckerWebpackPlugin as any)({})

  return {
    output: { publicPath: undefined },
    resolve: {
      extensions: ['.js', '.json'],
      alias: {},
      plugins: [
        { constructor: { name: 'ModuleScopePlugin' }, apply: () => undefined },
      ],
    },
    module: {
      rules: [
        { test: /\.svg$/, loader: 'file-loader' },
        {
          oneOf: [babelOneOfRule],
        },
      ],
    },
    plugins: [
      mini,
      fork,
      new CaseSensitivePathsPlugin(),
      new IgnorePlugin({ resourceRegExp: /^\.\/locale$/, contextRegExp: /moment$/ }),
    ],
    optimization: {},
    externals: {},
  }
}
