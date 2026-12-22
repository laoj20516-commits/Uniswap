/**
 * 仅 re-export 池子列表相关 API（供 quote multihop 等使用）。
 * ESM + Jest 下可单独 mock 本文件，而无需 stub 整个 localDataService（后者体积大、依赖多）。
 */
export { getLocalPoolsByChainId, getLocalPoolsForTokenPair } from './localDataService.js'
