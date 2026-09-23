'use strict'
/**
 * Backend Jest：需要转译的 node_modules（发布为纯 ESM 的 `.js`，主要为 `@uniswap/client-*` 生成代码）。
 *
 * `@bufbuild/protobuf` **不在**白名单内：对其做 Babel→loose CJS 会在 `experimental-vm-modules` 下
 * 破坏 `import { isMessage } from '@bufbuild/protobuf'` 等命名导出解析；由 Node 按 package exports
 * 加载 `dist/esm` 即可（与生产/开发直连 Node 行为一致）。
 *
 * 用 `.cjs` 扩展名：与 `packages/utilities/jest-package-mocks.cjs` 等一致，保证在
 * `"type": "module"` 的包或 ESM 的 `jest.config` 里仍可用 `require()` 拉取，避免
 * “Must use import to load ES Module”。
 *
 * `transformIgnorePatterns` 默认忽略整个 node_modules；此处用负向前瞻放行白名单。
 * 放行 `@uniswap/v4-sdk` 时配合 `backend/jest.config.js` 中对 `v4-sdk` 的 `.js` 使用
 * `babel-protobuf-cjs-transform.cjs`（与 Buf 生成码同策略：Babel preset-env → loose CJS）。
 * Windows 下路径为 `\node_modules\@scope\pkg\`：scoped 包在 `node_modules` 之后直接是
 * `@uniswap`，不能写成 `[/\\]@uniswap`（会永远放不进白名单 → 不转译 → import 报错）。
 */

/** @type {string} Jest `transform`：见 babel-protobuf-cjs-transform.cjs */
const protobufNodeModulesTransform = require.resolve('./babel-protobuf-cjs-transform.cjs')

/**
 * 与 `backend/jest.config.js` 里对 `.js` 的 transform 键配合：命中白名单路径时才转译。
 * @type {string[]}
 */
const transformIgnorePatterns = [
  // @apollo/client 为 ESM；graphql/client.ts 在 Jest 中需 Babel 转 CJS
  // @uniswap/v4-sdk：部分入口为 ESM `.js`；backend 单测 `jest.requireActual('@uniswap/smart-order-router')` 时需与 babel-protobuf-cjs-transform 一致转 CJS
  '[/\\\\]node_modules[/\\\\](?!(@apollo[/\\\\]client|@uniswap[/\\\\](?:client-pools|client-explore|client-search|client-embeddedwallet|v4-sdk)|lodash-es)([/\\\\]|$))',
]

module.exports = {
  protobufNodeModulesTransform,
  transformIgnorePatterns,
}
