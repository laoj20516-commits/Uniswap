/**
 * Runtime factories for Hardhat/Mocha tests — loaded from Hardhat artifact JSON
 * via absolute paths (never import typechain paths containing .sol segments).
 *
 * Types are Contract aliases so this module does not depend on generated typechain
 * files existing on disk (CI has historically failed to materialize *.sol/ factories).
 */
import { Contract, ContractFactory, Signer, providers } from 'ethers'
import fs from 'fs'
import path from 'path'

/** Minimal PoolKey shape used by v4Helpers (matches IPoolManager.PoolKey). */
export type PoolKeyStruct = {
  currency0: string
  currency1: string
  fee: number | string
  tickSpacing: number | string
  hooks: string
}

export type UniversalRouter = Contract
export type ERC20 = Contract
export type IPermit2 = Contract
export type INonfungiblePositionManager = Contract
export type PositionManager = Contract
export type IPoolManager = Contract
export type PoolManager = Contract
export type IWETH9 = Contract


type ArtifactJson = {
  abi: unknown[]
  bytecode?: string
}

const artifactsRoot = path.join(__dirname, '../artifacts')

function readArtifact(relativePath: string): ArtifactJson {
  const full = path.join(artifactsRoot, relativePath)
  if (!fs.existsSync(full)) {
    throw new Error(`Missing Hardhat artifact: ${relativePath} (run yarn compile)`)
  }
  return JSON.parse(fs.readFileSync(full, 'utf8')) as ArtifactJson
}

type SignerOrProvider = Signer | providers.Provider

function makeDeployableFactory(relativePath: string) {
  const artifact = readArtifact(relativePath)
  if (!artifact.bytecode || artifact.bytecode === '0x') {
    throw new Error(`Artifact has no bytecode: ${relativePath}`)
  }
  return class ArtifactContractFactory {
    static readonly abi = artifact.abi
    static readonly bytecode = artifact.bytecode

    constructor(private readonly signer: Signer) {}

    deploy(...args: unknown[]): Promise<Contract> {
      return new ContractFactory(artifact.abi, artifact.bytecode as string, this.signer).deploy(
        ...(args as never[]),
      )
    }

    static connect(address: string, signerOrProvider: SignerOrProvider): Contract {
      return new Contract(address, artifact.abi, signerOrProvider)
    }
  }
}

function makeConnectOnlyFactory(relativePath: string) {
  const artifact = readArtifact(relativePath)
  return class ArtifactInterfaceFactory {
    static readonly abi = artifact.abi

    static connect(address: string, signerOrProvider: SignerOrProvider): Contract {
      return new Contract(address, artifact.abi, signerOrProvider)
    }
  }
}

export const UniversalRouter__factory = makeDeployableFactory(
  'contracts/UniversalRouter.sol/UniversalRouter.json',
)
export const ERC20__factory = makeConnectOnlyFactory('lib/solmate/src/tokens/ERC20.sol/ERC20.json')
export const IPermit2__factory = makeConnectOnlyFactory(
  'lib/permit2/src/interfaces/IPermit2.sol/IPermit2.json',
)
export const INonfungiblePositionManager__factory = makeConnectOnlyFactory(
  'lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager.json',
)
export const PositionManager__factory = makeDeployableFactory(
  'lib/v4-periphery/src/PositionManager.sol/PositionManager.json',
)
export const IPoolManager__factory = makeConnectOnlyFactory(
  'lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager.json',
)
export const PoolManager__factory = makeDeployableFactory(
  'lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager.json',
)
export const IWETH9__factory = makeConnectOnlyFactory(
  'lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9.json',
)
