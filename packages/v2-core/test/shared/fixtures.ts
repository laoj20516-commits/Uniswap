import { Contract } from 'ethers'
import hre from 'hardhat'

const ethers = hre.ethers

import { expandTo18Decimals } from './utilities'

interface FactoryFixture {
  factory: Contract
}

export async function factoryFixture(): Promise<FactoryFixture> {
  const [wallet] = await ethers.getSigners()
  const Factory = await ethers.getContractFactory('UniswapV2Factory')
  const factory = await Factory.deploy(wallet.address)
  await factory.deployed()
  return { factory }
}

interface PairFixture extends FactoryFixture {
  token0: Contract
  token1: Contract
  pair: Contract
}

export async function pairFixture(): Promise<PairFixture> {
  const [wallet] = await ethers.getSigners()
  const { factory } = await factoryFixture()
  const ERC20 = await ethers.getContractFactory('ERC20')
  const supply = expandTo18Decimals(10000)
  const tokenA = await ERC20.deploy(supply)
  const tokenB = await ERC20.deploy(supply)
  await tokenA.deployed()
  await tokenB.deployed()
  await (await factory.createPair(tokenA.address, tokenB.address)).wait()
  const pairAddress = await factory.getPair(tokenA.address, tokenB.address)
  const Pair = await ethers.getContractFactory('UniswapV2Pair')
  const pair = Pair.attach(pairAddress).connect(wallet)
  const token0Address = await pair.token0()
  const token0 = tokenA.address === token0Address ? tokenA : tokenB
  const token1 = tokenA.address === token0Address ? tokenB : tokenA
  return { factory, token0, token1, pair }
}
