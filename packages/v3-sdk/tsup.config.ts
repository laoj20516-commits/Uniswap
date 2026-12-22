import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['cjs', 'esm'],
  target: 'es2020',
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  // Keep all public static helpers (e.g. NonfungiblePositionManager.getPermitData) —
  // treeshake drops unreferenced class statics from the library entry.
  treeshake: false,
  minify: false,
  // jsbi 不要打进 bundle：其 npm 包不含 lib/jsbi.ts，但内联时 source map 会引用该路径，导致下游 webpack source-map-loader ENOENT
  external: ['@laotl5342/sdk-core', 'jsbi'],
  noExternal: ['@laotl5342/v3-periphery', '@laotl5342/v3-staker']
}) 