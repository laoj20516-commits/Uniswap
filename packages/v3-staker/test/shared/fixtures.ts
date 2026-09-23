import { ContractFactory, constants } from 'ethers'
import { ethers } from 'hardhat'
import type { Fixture } from './fixtureTypes'

import UniswapV3Pool from '@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json'
import UniswapV3FactoryJson from '@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json'
import NFTDescriptorPriceStringJson from '@uniswap/v3-periphery/artifacts/contracts/libraries/NFTDescriptorPriceString.sol/NFTDescriptorPriceString.json'
import NFTDescriptorJson from '@uniswap/v3-periphery/artifacts/contracts/libraries/NFTDescriptor.sol/NFTDescriptor.json'
import NonfungiblePositionManagerJson from '@uniswap/v3-periphery/artifacts/contracts/NonfungiblePositionManager.sol/NonfungiblePositionManager.json'
import NonfungibleTokenPositionDescriptor from '@uniswap/v3-periphery/artifacts/contracts/NonfungibleTokenPositionDescriptor.sol/NonfungibleTokenPositionDescriptor.json'
import SwapRouter from '@uniswap/v3-periphery/artifacts/contracts/SwapRouter.sol/SwapRouter.json'
import WETH9 from './external/WETH9.json'
import { linkLibraries } from './linkLibraries'
import { ISwapRouter } from '../../types/ISwapRouter'
import { IWETH9 } from '../../types/IWETH9'
import {
  UniswapV3Staker,
  TestERC20,
  INonfungiblePositionManager,
  IUniswapV3Factory,
  IUniswapV3Pool,
  TestIncentiveId,
} from '../../typechain'
import { NFTDescriptor } from '../../types/NFTDescriptor'
import { FeeAmount, BigNumber, encodePriceSqrt, MAX_GAS_LIMIT } from '../shared'
import { ActorFixture } from './actors'

type WETH9Fixture = { weth9: IWETH9 }

export const wethFixture: Fixture<WETH9Fixture> = async () => {
  const [wallet] = await ethers.getSigners()
  const factory = new ContractFactory(WETH9.abi, WETH9.bytecode, wallet)
  const weth9 = (await factory.deploy()) as IWETH9
  return { weth9 }
}

const v3CoreFactoryFixture: Fixture<IUniswapV3Factory> = async () => {
  const [wallet] = await ethers.getSigners()
  const factory = new ContractFactory(UniswapV3FactoryJson.abi, UniswapV3FactoryJson.bytecode, wallet)
  return (await factory.deploy()) as IUniswapV3Factory
}

export const v3RouterFixture: Fixture<{
  weth9: IWETH9
  factory: IUniswapV3Factory
  router: ISwapRouter
}> = async () => {
  const { weth9 } = await wethFixture()
  const factory = await v3CoreFactoryFixture()
  const [wallet] = await ethers.getSigners()
  const routerFactory = new ContractFactory(SwapRouter.abi, SwapRouter.bytecode, wallet)
  const router = (await routerFactory.deploy(factory.address, weth9.address)) as ISwapRouter
  return { factory, weth9, router }
}

type ArtifactWithLinkReferences = {
  bytecode: string
  linkReferences: {
    [fileName: string]: {
      [contractName: string]: { length: number; start: number }[]
    }
  }
}

const nftDescriptorLibraryFixture: Fixture<NFTDescriptor> = async () => {
  const [wallet] = await ethers.getSigners()
  const priceStringFactory = new ContractFactory(
    NFTDescriptorPriceStringJson.abi,
    NFTDescriptorPriceStringJson.bytecode,
    wallet
  )
  const priceString = await priceStringFactory.deploy()

  const linkedNftDescriptorBytecode = linkLibraries(
    {
      bytecode: NFTDescriptorJson.bytecode,
      linkReferences: (NFTDescriptorJson as typeof NFTDescriptorJson & ArtifactWithLinkReferences).linkReferences,
    },
    {
      NFTDescriptorPriceString: priceString.address,
    }
  )

  const factory = new ContractFactory(NFTDescriptorJson.abi, linkedNftDescriptorBytecode, wallet)
  return (await factory.deploy()) as NFTDescriptor
}

type UniswapFactoryFixture = {
  weth9: IWETH9
  factory: IUniswapV3Factory
  router: ISwapRouter
  nft: INonfungiblePositionManager
  tokens: [TestERC20, TestERC20, TestERC20]
}

export const uniswapFactoryFixture: Fixture<UniswapFactoryFixture> = async () => {
  const wallets = await ethers.getSigners()
  const { weth9, factory, router } = await v3RouterFixture()
  const tokenFactory = await ethers.getContractFactory('TestERC20')
  const tokens = (await Promise.all([
    tokenFactory.deploy(constants.MaxUint256.div(2)), // do not use maxu256 to avoid overflowing
    tokenFactory.deploy(constants.MaxUint256.div(2)),
    tokenFactory.deploy(constants.MaxUint256.div(2)),
  ])) as [TestERC20, TestERC20, TestERC20]

  const nftDescriptorLibrary = await nftDescriptorLibraryFixture()

  const linkedBytecode = linkLibraries(
    {
      bytecode: NonfungibleTokenPositionDescriptor.bytecode,
      linkReferences: (
        NonfungibleTokenPositionDescriptor as typeof NonfungibleTokenPositionDescriptor & {
          linkReferences: {
            [fileName: string]: {
              [contractName: string]: { length: number; start: number }[]
            }
          }
        }
      ).linkReferences,
    },
    {
      NFTDescriptor: nftDescriptorLibrary.address,
    }
  )

  const positionDescriptorFactory = new ContractFactory(
    NonfungibleTokenPositionDescriptor.abi,
    linkedBytecode,
    wallets[0],
  )
  const positionDescriptor = await positionDescriptorFactory.deploy(
    tokens[0].address,
    // 'ETH' as bytes32 (matches v3-periphery test fixture)
    '0x4554480000000000000000000000000000000000000000000000000000000000'
  )

  const nftFactory = new ethers.ContractFactory(
    NonfungiblePositionManagerJson.abi,
    NonfungiblePositionManagerJson.bytecode,
    wallets[0]
  )
  const nft = (await nftFactory.deploy(
    factory.address,
    weth9.address,
    positionDescriptor.address
  )) as INonfungiblePositionManager

  tokens.sort((a, b) => (a.address.toLowerCase() < b.address.toLowerCase() ? -1 : 1))

  return {
    weth9,
    factory,
    router,
    tokens,
    nft,
  }
}

export const mintPosition = async (
  nft: INonfungiblePositionManager,
  mintParams: {
    token0: string
    token1: string
    fee: FeeAmount
    tickLower: number
    tickUpper: number
    recipient: string
    amount0Desired: any
    amount1Desired: any
    amount0Min: number
    amount1Min: number
    deadline: number
  }
): Promise<string> => {
  const transferFilter = nft.filters.Transfer(null, null, null)
  const transferTopic = nft.interface.getEventTopic('Transfer')

  let tokenId: BigNumber | undefined

  const receipt = await (
    await nft.mint(
      {
        token0: mintParams.token0,
        token1: mintParams.token1,
        fee: mintParams.fee,
        tickLower: mintParams.tickLower,
        tickUpper: mintParams.tickUpper,
        recipient: mintParams.recipient,
        amount0Desired: mintParams.amount0Desired,
        amount1Desired: mintParams.amount1Desired,
        amount0Min: mintParams.amount0Min,
        amount1Min: mintParams.amount1Min,
        deadline: mintParams.deadline,
      },
      {
        gasLimit: MAX_GAS_LIMIT,
      }
    )
  ).wait()

  for (let i = 0; i < receipt.logs.length; i++) {
    const log = receipt.logs[i]
    if (log.address === nft.address && log.topics.includes(transferTopic)) {
      // for some reason log.data is 0x so this hack just re-fetches it
      const events = await nft.queryFilter(transferFilter, log.blockHash)
      if (events.length === 1) {
        tokenId = events[0].args?.tokenId
      }
      break
    }
  }

  if (tokenId === undefined) {
    throw 'could not find tokenId after mint'
  } else {
    return tokenId.toString()
  }
}

export type UniswapFixtureType = {
  factory: IUniswapV3Factory
  fee: FeeAmount
  nft: INonfungiblePositionManager
  pool01: string
  pool12: string
  poolObj: IUniswapV3Pool
  router: ISwapRouter
  staker: UniswapV3Staker
  testIncentiveId: TestIncentiveId
  tokens: [TestERC20, TestERC20, TestERC20]
  token0: TestERC20
  token1: TestERC20
  rewardToken: TestERC20
}
export const uniswapFixture: Fixture<UniswapFixtureType> = async () => {
  const wallets = await ethers.getSigners()
  const provider = ethers.provider
  const { tokens, nft, factory, router } = await uniswapFactoryFixture()
  const signer = new ActorFixture(wallets, provider).stakerDeployer()
  const stakerFactory = await ethers.getContractFactory('UniswapV3Staker', signer)
  const staker = (await stakerFactory.deploy(factory.address, nft.address, 2 ** 32, 2 ** 32)) as UniswapV3Staker

  const testIncentiveIdFactory = await ethers.getContractFactory('TestIncentiveId', signer)
  const testIncentiveId = (await testIncentiveIdFactory.deploy()) as TestIncentiveId

  for (const token of tokens) {
    await token.approve(nft.address, constants.MaxUint256)
  }

  const fee = FeeAmount.MEDIUM
  await nft.createAndInitializePoolIfNecessary(tokens[0].address, tokens[1].address, fee, encodePriceSqrt(1, 1))

  await nft.createAndInitializePoolIfNecessary(tokens[1].address, tokens[2].address, fee, encodePriceSqrt(1, 1))

  const pool01 = await factory.getPool(tokens[0].address, tokens[1].address, fee)

  const pool12 = await factory.getPool(tokens[1].address, tokens[2].address, fee)

  const poolObj = poolFactory.attach(pool01) as IUniswapV3Pool

  return {
    nft,
    router,
    tokens,
    staker,
    testIncentiveId,
    factory,
    pool01,
    pool12,
    fee,
    poolObj,
    token0: tokens[0],
    token1: tokens[1],
    rewardToken: tokens[2],
  }
}

export const poolFactory = new ethers.ContractFactory(UniswapV3Pool.abi, UniswapV3Pool.bytecode)
