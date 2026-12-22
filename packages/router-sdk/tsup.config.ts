import { defineConfig } from 'tsup'

export default defineConfig({
  // 同时构建库入口和所有测试文件，方便在 dist 上跑 Jest
  entry: ['src/index.ts', 'src/**/*.test.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  // 只为库入口生成类型声明，测试文件不参与 DTS 构建
  dts: {
    entry: ['src/index.ts'],
  },
  splitting: false,
  sourcemap: true,
  clean: true,
  treeshake: true,
  minify: true,
  // 不把 Jest 的全局工具打包进测试文件，让 Jest 自己解析
  // jsbi 同 v3-sdk：外置以避免 dist source map 引用 npm 未发布的 lib/jsbi.ts
  external: [
    '@laotl5342/sdk-core',
    '@laotl5342/v2-sdk',
    '@laotl5342/v3-sdk',
    '@uniswap/v4-sdk',
    '@jest/globals',
    'jsbi',
  ],
  noExternal: ['@laotl5342/swap-router-contracts'],
})