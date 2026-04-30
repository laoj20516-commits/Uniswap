import * as dotenv from 'dotenv'
import fsExtra from 'fs-extra'
import { existsSync } from 'fs'
import { createRequire } from 'module'
import * as path from 'path'
import * as process from 'process'

/** ESM 包无 `require`；从 cwd 向上找 monorepo 根，避免 `import.meta`（tsup 打 CJS 时会清空）。 */
function findResolveRepoEnvDefaultsPath(): string | null {
  let dir = process.cwd()
  for (let i = 0; i < 14; i++) {
    const p = path.join(dir, 'scripts', 'resolve-repo-env-defaults.cjs')
    if (existsSync(p)) {return p}
    const parent = path.dirname(dir)
    if (parent === dir) {break}
    dir = parent
  }
  return null
}

const resolverPath = findResolveRepoEnvDefaultsPath()
if (!resolverPath) {
  throw new Error('[prepareNetwork] scripts/resolve-repo-env-defaults.cjs not found; run from monorepo.')
}
const cjsRequire = createRequire(resolverPath)
const { envDefaultsPathFrom } = cjsRequire(resolverPath) as {
  envDefaultsPathFrom: (startDir: string) => string
}
dotenv.config({ path: envDefaultsPathFrom(process.cwd()), override: false })

/** Package root (when build runs via yarn, cwd is the package dir) */
const PACKAGE_ROOT = process.cwd()

export enum NETWORK {
  ARBITRUM = 'arbitrum-one',
  AVALANCHE = 'avalanche',
  BASE = 'base',
  BLAST = 'blast-mainnet',
  BSC = 'bsc',
  CELO = 'celo',
  ETHEREUM = 'ethereum',
  MATIC = 'matic',
  MONAD = 'monad',
  OPTIMISM = 'optimism',
  SONEIUM = 'soneium-mainnet',
  UNICHAIN = 'unichain-mainnet',
  WORLDCHAIN = 'worldchain-mainnet',
  XLAYER = 'xlayer-mainnet',
  ZORA = 'zora-mainnet',
}

export enum SUBGRAPH_TYPE {
  V2_TOKENS = 'v2-tokens',
  V2 = 'v2',
}

const CHAIN_CONSTANTS_FILE_NAME = 'chain.ts'
const SUBGRAPH_ENV_FILE_NAME = '.subgraph-env'

export function validateNetwork(network: string) {
  if (!network) {
    console.error('no network parameter passed')
    process.exit(-1)
  }

  if (
    !Object.values(NETWORK)
      .map((n) => n.toString())
      .includes(network)
  ) {
    console.error('invalid network parameter passed, pass either: ', ...Object.values(NETWORK))
    process.exit(-1)
  }
}

export function validateSubgraphType(subgraphType: string) {
  if (!subgraphType) {
    console.error('no subgraph name parameter passed')
    process.exit(-1)
  }

  if (
    !Object.values(SUBGRAPH_TYPE)
      .map((n) => n.toString())
      .includes(subgraphType)
  ) {
    console.error('invalid subgraph name parameter passed, pass either: ', ...Object.values(SUBGRAPH_TYPE))
    process.exit(-1)
  }
}

export function getSubgraphVersion(subgraphType: string) {
  if (subgraphType === SUBGRAPH_TYPE.V2_TOKENS) {
    if (!process.env.V2_TOKEN_SUBGRAPH_VERSION) {
      throw new Error('V2_TOKEN_SUBGRAPH_VERSION must be set')
    }
    return process.env.V2_TOKEN_SUBGRAPH_VERSION
  }
  if (!process.env.V2_SUBGRAPH_VERSION) {
    throw new Error('V2_SUBGRAPH_VERSION must be set')
  }
  return process.env.V2_SUBGRAPH_VERSION
}

export function getSubgraphName(subgraphType: string) {
  dotenv.config({ path: '.subgraph-env' })
  if (subgraphType === SUBGRAPH_TYPE.V2_TOKENS) {
    if (!process.env.V2_TOKEN_SUBGRAPH_NAME) {
      throw new Error('V2_TOKEN_SUBGRAPH_NAME must be set')
    }
    return process.env.V2_TOKEN_SUBGRAPH_NAME
  }
  if (!process.env.V2_SUBGRAPH_NAME) {
    throw new Error('V2_SUBGRAPH_NAME must be set')
  }
  return process.env.V2_SUBGRAPH_NAME
}

export function getAlchemyDeploymentParams(): {
  node: string
  ipfs: string
  deployKey: string
} {
  if (!process.env.ALCHEMY_DEPLOY_URL || !process.env.ALCHEMY_IPFS_URL || !process.env.ALCHEMY_DEPLOY_KEY) {
    throw new Error('ALCHEMY_DEPLOY_URL, ALCHEMY_IPFS_URL, and ALCHEMY_DEPLOY_KEY must be set')
  }
  return {
    node: process.env.ALCHEMY_DEPLOY_URL,
    ipfs: process.env.ALCHEMY_IPFS_URL,
    deployKey: process.env.ALCHEMY_DEPLOY_KEY,
  }
}

export async function prepare(network: string, subgraphName: string) {
  try {
    console.log(`preparing config for ${network} ${subgraphName} subgraph`)
    const chainConstantsFilePath = path.join(PACKAGE_ROOT, 'config', network, CHAIN_CONSTANTS_FILE_NAME)
    const subgraphEnvFilePath = path.join(PACKAGE_ROOT, 'config', network, SUBGRAPH_ENV_FILE_NAME)
    const chainConstantsOutputPath = path.join(PACKAGE_ROOT, 'src', 'common', CHAIN_CONSTANTS_FILE_NAME)
    const subgraphEnvOutputPath = path.join(PACKAGE_ROOT, SUBGRAPH_ENV_FILE_NAME)

    console.log('chain constants path:', chainConstantsFilePath, ' to:', chainConstantsOutputPath)

    fsExtra.copySync(chainConstantsFilePath, chainConstantsOutputPath)
    fsExtra.copySync(subgraphEnvFilePath, subgraphEnvOutputPath)
  } catch (error) {
    console.error(error)
  }
}
