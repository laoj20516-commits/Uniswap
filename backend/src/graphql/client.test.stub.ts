// Jest 测试环境下使用的 GraphQL client stub，避免执行真实的 Apollo Client 和网络请求
// 只提供 validation 等模块需要的最小导出集合

// 使用 any 简化类型要求，避免在测试环境中引入额外依赖

export const CHAIN_TO_CHAIN_ID: Record<string, number> = {}
export const CHAIN_ID_TO_CHAIN: Record<number, string> = {}

export function getChainId(_chain: any): any {
  // 简单返回一个固定的主网 chainId，占位即可
  return 1
}

export function isValidChainId(_chainId: any, _chain?: any): boolean {
  // 在测试环境中统一认为是合法，具体验证逻辑由单元测试覆盖
  return true
}

export function isTestnetChain(_chain: any): boolean {
  return false
}

export function isTestnetChainId(_chainId: any): boolean {
  return false
}

export function createChainApolloClient(_chain: any, _protocolVersion?: any, _options?: any): any {
  return {
    query: async () => ({ data: null }),
  }
}

// 默认导出一个空对象，避免被误用时抛错
export default {}


