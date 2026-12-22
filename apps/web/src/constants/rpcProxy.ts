/**
 * 浏览器 JSON-RPC 地址解析（Web 专用）。
 * 具体顺序与逻辑由 `packages/uniswap` 共享实现统一维护，避免 wagmi 与其它 ethers Provider 路径分叉。
 */
export {
  getOrderedJsonRpcHttpUrls,
  getRpcProxyUrl,
  isBackendRpcProxyEnabled,
} from 'uniswap/src/features/providers/rpcUrls'
