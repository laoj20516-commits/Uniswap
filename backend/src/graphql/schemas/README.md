# Backend GraphQL schemas

- **backend/src/types/graphql.ts**, **graphql.queries.ts**, **graphql.inputs.ts**, **graphql.resolvers.ts**  
  来自前端 uniswap-data-api 的 codegen，经 `yarn sync:graphql-types` 同步，是 backend **对外 API** 的类型定义。

- **backend/src/graphql/schemas/subgraph-api.graphql**  
  供 **IDE（GraphQL 扩展）** 校验 `backend/src/graphql/queries/*.ts` 用的 schema，描述的是 **subgraph/网关** 的 API（`pool`, `pairs`, `tokens`, `chains` 等），与对外 API（`v2Pair`, `v3Pool`, `token(chain, contract)` 等）不是同一套。  
  queries 里的文档是发给外部 subgraph/网关的，必须与 subgraph-api.graphql 中定义一致；解析结果在 resolver 里再映射成 graphql.ts 的类型。  
  若 IDE 仍用前端 schema 报错，可尝试 **重新加载窗口**（Developer: Reload Window）或重启 GraphQL 扩展，使 backend 项目生效。
