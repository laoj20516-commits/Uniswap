/**
 * Run tokenProjects locally without HTTP :4000 (same service as GraphQL resolver).
 */
import { config } from 'dotenv'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { queryTokenProjects } from '../../src/graphql/services/tokenProjectsService.js'
import type { ContractInput } from '../../src/types/graphql.inputs.js'
import type { Chain } from '../../src/types/graphql.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
config({ path: join(__dirname, '../../../.env.defaults'), override: false })

if (process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD == null) {
  process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD = '1'
}

export type TokenProjectsWireContract = {
  chain: string
  address: string | null
}

export async function queryTokenProjectsInProcess(
  contractsWire: TokenProjectsWireContract[],
): Promise<Array<unknown>> {
  const contracts: ContractInput[] = contractsWire.map((c) => ({
    chain: c.chain as Chain,
    address: c.address ?? undefined,
  }))
  const projects = await queryTokenProjects(contracts, { enableCache: false })
  return projects as Array<unknown>
}
