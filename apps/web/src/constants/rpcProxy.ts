/**
 * 前端链上 RPC 统一走后端代理：浏览器只请求当前 origin 的 /api/rpc?chainId=...，
 * 由后端（QUICKNODE_* / RPC_URL_*）转发，避免 RPC token 暴露在浏览器。
 *
 * - 开发：请求发往 localhost:3000/api/rpc → setupProxy 转发到 4000 → backend rpcProxy 转发到 QuickNode/Fallback
 * - 生产：请求发往当前 origin /api/rpc，需保证该路径被代理到后端。
 */
export function getRpcProxyUrl(chainId: number): string {
  return `/api/rpc?chainId=${chainId}`
}
