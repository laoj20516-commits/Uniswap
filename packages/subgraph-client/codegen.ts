import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CodegenConfig } from '@graphql-codegen/cli'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * Schema 组合：
 * - **存在** `introspection/schema-v{2,3,4}.graphql` 时，以该 SDL 为基线，并 **合并**「introspection 补丁」+ **`query-root-v*-protocol-query-extend.graphql`**。
 *   graphql-tools 的 schema merge 会将与托管端 **同名** 的 Query 字段合并参数/类型；若某部署缺少某根字段，extend 会补上，保证与 `src/operations/v2|v3|v4/protocol.ts` 校验一致。
 * - V2 另合并：`schema-extensions-v2.graphql`、`schema-extensions-v2-protocol-entity-extensions.graphql`、`schema-extensions-v2-token-batch-filters.graphql`（pair_in 批量）。
 * - **不存在** introspection 时，回退为 repo 实体 SDL + `query-root-v*` + `*-protocol-query-extend.graphql` +
 *   `schema-extensions-v2-protocol-local-types.graphql`（Factory / LaunchedToken，仅 V2 回退）。
 * - V3 另合并：`schema-extensions-v3-token-query.graphql`（tokens、tokenDayDatas、feeData 与按 token 筛选 swap/mint/burn）。
 * - V4 另合并：`schema-extensions-v4-token-filters.graphql`（按 token 筛选 swap、modifyLiquidity）。
 *
 * **Volume Mainnet（Curve）：** `introspection/schema-volume-mainnet.graphql` 若存在则用之，否则 `volume-subgraphs/.../volume/schema.graphql` + `query-root-volume-mainnet.graphql`。
 *
 * 拉取 SDL：`yarn workspace @laotl5342/subgraph-client fetch-introspection`，再 `yarn subgraph-client:codegen`。
 */
function introFile(name: string): string {
  return path.join(__dirname, 'introspection', name)
}

function useIntrospection(name: string): boolean {
  try {
    return fs.statSync(introFile(name)).isFile()
  } catch {
    return false
  }
}

/** 与 schema-v2.graphql 合并：Token/PairDayData 补丁 + 协议实体 extend + 协议 Query extend */
const schemaV2IntrospectionSupplements = [
  path.join(__dirname, 'schema-extensions-v2.graphql'),
  path.join(__dirname, 'schema-extensions-v2-protocol-entity-extensions.graphql'),
  path.join(__dirname, 'query-root-v2-protocol-query-extend.graphql'),
  path.join(__dirname, 'schema-extensions-v2-token-batch-filters.graphql'),
]

const schemaV2 = useIntrospection('schema-v2.graphql')
  ? [introFile('schema-v2.graphql'), ...schemaV2IntrospectionSupplements]
  : [
      path.join(__dirname, 'the-graph-scalars.graphql'),
      path.join(__dirname, '../uniswap-v2-subgraph/src/v2-tokens/schema.graphql'),
      path.join(__dirname, 'schema-extensions-v2.graphql'),
      path.join(__dirname, 'schema-extensions-v2-entities.graphql'),
      path.join(__dirname, 'schema-extensions-v2-token-batch-filters.graphql'),
      path.join(__dirname, 'schema-extensions-v2-protocol-entity-extensions.graphql'),
      path.join(__dirname, 'schema-extensions-v2-protocol-local-types.graphql'),
      path.join(__dirname, 'query-root-v2.graphql'),
      path.join(__dirname, 'query-root-v2-protocol-query-extend.graphql'),
    ]

/** V3：introspection + token Query extend + 协议 Query extend */
const schemaV3IntrospectionSupplements = [
  path.join(__dirname, 'schema-extensions-v3-token-query.graphql'),
  path.join(__dirname, 'query-root-v3-protocol-query-extend.graphql'),
]

const schemaV3 = useIntrospection('schema-v3.graphql')
  ? [introFile('schema-v3.graphql'), ...schemaV3IntrospectionSupplements]
  : [
      path.join(__dirname, 'the-graph-scalars.graphql'),
      path.join(__dirname, '../uniswap-v3-subgraph/src/v3/schema.graphql'),
      path.join(__dirname, 'query-root-v3.graphql'),
      path.join(__dirname, 'schema-extensions-v3-token-query.graphql'),
      path.join(__dirname, 'query-root-v3-protocol-query-extend.graphql'),
    ]

/** V4：introspection + 实体扩展 + 协议 Query extend */
const schemaV4IntrospectionSupplements = [
  path.join(__dirname, 'schema-extensions-v4.graphql'),
  path.join(__dirname, 'schema-extensions-v4-token-filters.graphql'),
  path.join(__dirname, 'query-root-v4-protocol-query-extend.graphql'),
]

const schemaV4 = useIntrospection('schema-v4.graphql')
  ? [introFile('schema-v4.graphql'), ...schemaV4IntrospectionSupplements]
  : [
      path.join(__dirname, 'the-graph-scalars.graphql'),
      path.join(__dirname, '../uniswap-v4-subgraph/schema.graphql'),
      path.join(__dirname, 'query-root-v4.graphql'),
      path.join(__dirname, 'schema-extensions-v4-token-filters.graphql'),
      path.join(__dirname, 'query-root-v4-protocol-query-extend.graphql'),
      path.join(__dirname, 'schema-extensions-v4.graphql'),
    ]

/** Curve volume mainnet：实体见 `packages/volume-subgraphs`；Query 根见 `query-root-volume-mainnet.graphql` */
const schemaVolumeMainnet = useIntrospection('schema-volume-mainnet.graphql')
  ? [introFile('schema-volume-mainnet.graphql')]
  : [
      path.join(__dirname, 'the-graph-scalars.graphql'),
      path.join(__dirname, '../volume-subgraphs/subgraphs/volume/schema.graphql'),
      path.join(__dirname, 'query-root-volume-mainnet.graphql'),
    ]

const config: CodegenConfig = {
  ignoreNoDocuments: true,
  generates: {
    'src/generated/types-v2.ts': {
      schema: schemaV2,
      documents: ['src/operations/v2/**/*.ts'],
      plugins: ['typescript', 'typescript-operations'],
      config: {
        useTypeImports: true,
        skipTypename: false,
        enumsAsTypes: true,
      },
    },
    'src/generated/types-v3.ts': {
      schema: schemaV3,
      documents: ['src/operations/v3/**/*.ts'],
      plugins: ['typescript', 'typescript-operations'],
      config: {
        useTypeImports: true,
        skipTypename: false,
        enumsAsTypes: true,
      },
    },
    'src/generated/types-v4.ts': {
      schema: schemaV4,
      documents: ['src/operations/v4/**/*.ts'],
      plugins: ['typescript', 'typescript-operations'],
      config: {
        useTypeImports: true,
        skipTypename: false,
        enumsAsTypes: true,
      },
    },
    'src/generated/types-volume-mainnet.ts': {
      schema: schemaVolumeMainnet,
      documents: ['src/operations/volumeMainnet/**/*.ts'],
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
