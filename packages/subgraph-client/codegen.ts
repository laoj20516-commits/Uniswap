import type { CodegenConfig } from '@graphql-codegen/cli'

/**
 * Schema SDL: sibling uniswap-*-subgraph `schema.graphql` files (entities only).
 * `query-root-v*.graphql` adds a minimal `Query` + filter inputs so codegen can validate operations;
 * Graph Node still supplies the real API at runtime.
 *
 * After changing `src/operations/**` or subgraph schemas: run `yarn subgraph-client:check`, commit
 * `src/generated/types-*.ts`. CI runs `yarn subgraph-client:verify` on matching path changes.
 */
const config: CodegenConfig = {
  ignoreNoDocuments: true,
  generates: {
    'src/generated/types-v2.ts': {
      schema: [
        './the-graph-scalars.graphql',
        '../uniswap-v2-subgraph/src/v2-tokens/schema.graphql',
        './schema-extensions-v2.graphql',
        './query-root-v2.graphql',
      ],
      documents: ['src/operations/v2/**/*.ts'],
      plugins: ['typescript', 'typescript-operations'],
      config: {
        useTypeImports: true,
        skipTypename: false,
        enumsAsTypes: true,
      },
    },
    'src/generated/types-v3.ts': {
      schema: [
        './the-graph-scalars.graphql',
        '../uniswap-v3-subgraph/src/v3/schema.graphql',
        './query-root-v3.graphql',
      ],
      documents: ['src/operations/v3/**/*.ts'],
      plugins: ['typescript', 'typescript-operations'],
      config: {
        useTypeImports: true,
        skipTypename: false,
        enumsAsTypes: true,
      },
    },
    'src/generated/types-v4.ts': {
      schema: [
        './the-graph-scalars.graphql',
        '../uniswap-v4-subgraph/schema.graphql',
        './schema-extensions-v4.graphql',
        './query-root-v4.graphql',
      ],
      documents: ['src/operations/v4/**/*.ts'],
      plugins: ['typescript', 'typescript-operations'],
      config: {
        useTypeImports: true,
        skipTypename: false,
        enumsAsTypes: true,
      },
    },
  },
}

export default config
