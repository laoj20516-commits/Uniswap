/**
 * 与 GraphQL context / server 对齐的可选 Apollo 子图客户端参数（无 Apollo 依赖，单测可直接加载）。
 * createChainApolloClient 仍定义在 client.ts；此处为单一实现源，避免 Jest 将 client 映射为 stub 时丢失命名导出。
 */

/** 可选请求级配置：与 server.ts context 一致，可由 GraphQL variables 传入 */
export interface ChainApolloClientOptions {
  /** 子图查询超时（毫秒）；未传则用 graphQLConfig.SUBGRAPH_QUERY_TIMEOUT */
  queryTimeout?: number
}

/**
 * 从 GraphQL context 提取请求级 client 选项，供 resolvers 传入 createChainApolloClient。
 * 当请求带有 variables.subgraphQueryTimeout 时，返回 { queryTimeout }，否则返回 undefined。
 */
export function getChainApolloClientOptionsFromContext(
  context: { subgraphQueryTimeout?: number } | undefined,
): ChainApolloClientOptions | undefined {
  if (context?.subgraphQueryTimeout != null && context.subgraphQueryTimeout > 0) {
    return { queryTimeout: context.subgraphQueryTimeout }
  }
  return undefined
}
