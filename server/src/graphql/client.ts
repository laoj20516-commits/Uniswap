import { ApolloClient, InMemoryCache, createHttpLink } from '@apollo/client/core/index.js';
import { setContext } from '@apollo/client/link/context/index.js';
import { graphQLConfig } from '../config/graphql.js';

// 创建 HTTP 链接
const httpLink = createHttpLink({
  uri: graphQLConfig.UNISWAP_V3_SUBGRAPH_URL,
});

// 添加认证头（如果需要）
const authLink = setContext((_, { headers }) => {
  const token = graphQLConfig.THEGRAPH_API_KEY;
  return {
    headers: {
      ...headers,
      ...(token && { authorization: `Bearer ${token}` }),
    }
  };
});

// 创建 Apollo Client 实例
const apolloClient = new ApolloClient({
  link: authLink.concat(httpLink),
  cache: new InMemoryCache(),
  defaultOptions: {
    watchQuery: {
      errorPolicy: 'all',
    },
    query: {
      errorPolicy: 'all',
    },
  },
});

export default apolloClient;