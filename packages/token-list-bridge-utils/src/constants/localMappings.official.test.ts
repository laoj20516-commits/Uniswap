import { readdirSync } from 'fs'
import { join } from 'path'
import {
  CHAINIFY_L2_CHAIN_IDS,
  CHAINS_WITH_MAPPING_PROVIDERS,
  OFFICIAL_LOCAL_MAPPING_BASENAMES,
} from './chainId.js'

const localMappingsDir = join(__dirname, '..', 'local_mappings')

const FORBIDDEN_BASENAMES = [
  'blast',
  'zora',
  'zksync',
  'worldchain',
  'linea',
  'xlayer',
  'tempo',
] as const

describe('local_mappings (official only)', () => {
  it('should only contain json/mappings for OFFICIAL_LOCAL_MAPPING_BASENAMES', () => {
    const files = readdirSync(localMappingsDir)
    const jsonBasenames = files
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''))
      .sort()
    expect(jsonBasenames).toEqual([...OFFICIAL_LOCAL_MAPPING_BASENAMES].sort())
    for (const forbidden of FORBIDDEN_BASENAMES) {
      expect(files).not.toContain(`${forbidden}.json`)
      expect(files).not.toContain(`${forbidden}.mappings.ts`)
    }
  })

  it('should keep CHAINS_WITH_MAPPING_PROVIDERS aligned with CHAINIFY_L2_CHAIN_IDS', () => {
    expect(new Set(CHAINS_WITH_MAPPING_PROVIDERS)).toEqual(new Set(CHAINIFY_L2_CHAIN_IDS))
  })
})
