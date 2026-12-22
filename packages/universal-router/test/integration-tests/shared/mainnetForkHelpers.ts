import { TransactionResponse } from '@ethersproject/abstract-provider'
import { Pair } from '@laotl5342/v2-sdk'
import { MethodParameters } from '@laotl5342/v3-sdk'
import type { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import { Currency, Token, WETH9 } from '@uniswap/sdk-core'
import { BigNumber, constants } from 'ethers'
import hre, { ethers } from 'hardhat'
import { ERC20, ERC20__factory, INonfungiblePositionManager, IPermit2 } from '../../typechain'
import { INonfungiblePositionManager_ABI, PERMIT2_ABI, TOKEN_ABI, V2_PAIR_ABI, WETH_ABI } from './abis'
import { MAINNET_FORK_BLOCK, PERMIT2_ADDRESS, V3_NFT_POSITION_MANAGER_MAINNET } from './constants'

export { INonfungiblePositionManager_ABI, PERMIT2_ABI, TOKEN_ABI, V2_PAIR_ABI }

export const WETH = WETH9[1]
export const DAI = new Token(1, '0x6B175474E89094C44Da98b954EedeAC495271d0F', 18, 'DAI', 'Dai Stablecoin')
export const USDC = new Token(1, '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 6, 'USDC', 'USD//C')
export const USDT = new Token(1, '0xdAC17F958D2ee523a2206206994597C13D831ec7', 6, 'USDT', 'Tether USD')
export const GALA = new Token(1, '0x15D4c048F83bd7e37d49eA4C83a07267Ec4203dA', 8, 'GALA', 'Gala')
export const SWAP_ROUTER_V2 = '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45'
export const V2_FACTORY = '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f'

export const approveSwapRouter02 = async (
  alice: SignerWithAddress,
  currency: Currency,
  overrideSwapRouter02Address?: string
) => {
  if (currency.isToken) {
    const aliceTokenIn: ERC20 = ERC20__factory.connect(currency.address, alice)

    if (currency.symbol == 'USDT') {
      await (await aliceTokenIn.approve(overrideSwapRouter02Address ?? SWAP_ROUTER_V2, 0)).wait()
    }

    return await (
      await aliceTokenIn.approve(overrideSwapRouter02Address ?? SWAP_ROUTER_V2, constants.MaxUint256)
    ).wait()
  }
}

type Reserves = {
  reserve0: BigNumber
  reserve1: BigNumber
}

export const getV2PoolReserves = async (alice: SignerWithAddress, tokenA: Token, tokenB: Token): Promise<Reserves> => {
  const contractAddress = Pair.getAddress(tokenA, tokenB)
  const contract = new ethers.Contract(contractAddress, V2_PAIR_ABI, alice)

  const { reserve0, reserve1 } = await contract.getReserves()
  return { reserve0, reserve1 }
}

export const approveAndExecuteSwapRouter02 = async (
  methodParameters: MethodParameters,
  tokenIn: Currency,
  tokenOut: Currency,
  alice: SignerWithAddress
): Promise<TransactionResponse> => {
  if (tokenIn.symbol == tokenOut.symbol) throw 'Cannot trade token for itself'
  await approveSwapRouter02(alice, tokenIn)

  const transaction = {
    data: methodParameters.calldata,
    to: SWAP_ROUTER_V2,
    value: BigNumber.from(methodParameters.value),
    from: alice.address,
    gasPrice: BigNumber.from(2000000000000),
    type: 1,
  }

  const transactionResponse = await alice.sendTransaction(transaction)
  return transactionResponse
}

export const executeSwapRouter02Swap = async (
  methodParameters: MethodParameters,
  alice: SignerWithAddress
): Promise<TransactionResponse> => {
  const transaction = {
    data: methodParameters.calldata,
    to: SWAP_ROUTER_V2,
    value: BigNumber.from(methodParameters.value),
    from: alice.address,
    gasPrice: BigNumber.from(2000000000000),
    type: 1,
  }

  const transactionResponse = await alice.sendTransaction(transaction)
  return transactionResponse
}

function forkRpcUrl(): string {
  if (process.env.FORK_URL) {
    return process.env.FORK_URL
  }
  const infuraKey = process.env.INFURA_API_KEY || process.env.INFURA_KEY || process.env.REACT_APP_INFURA_KEY
  if (infuraKey) {
    return `https://mainnet.infura.io/v3/${infuraKey}`
  }
  return (
    process.env.ETH_RPC_URL ||
    process.env.MAINNET_RPC_URL ||
    process.env.RPC_URL_1 ||
    process.env.REACT_APP_RPC_URL_1 ||
    process.env.REACT_APP_MAINNET_RPC_URL ||
    ''
  )
}

export const resetFork = async () => {
  const jsonRpcUrl = forkRpcUrl()
  if (!jsonRpcUrl) {
    throw new Error(
      'resetFork requires FORK_URL or an archive MAINNET_RPC_URL / INFURA_API_KEY (see scripts/resolve-hardhat-env.cjs)'
    )
  }
  const maxAttempts = process.env.CI ? 5 : 3
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await hre.network.provider.request({
        method: 'hardhat_reset',
        params: [
          {
            forking: {
              jsonRpcUrl,
              blockNumber: MAINNET_FORK_BLOCK,
            },
          },
        ],
      })
      return
    } catch (error) {
      lastError = error
      const message = error instanceof Error ? error.message : String(error)
      const retryable = /429|Too Many Requests|rate.?limit|Timeout|ETIMEDOUT|ECONNRESET|GenericFailure/i.test(
        message
      )
      if (!retryable || attempt === maxAttempts) {
        throw error
      }
      const delayMs = 2_000 * attempt
      console.warn(`[resetFork] attempt ${attempt}/${maxAttempts} failed (${message.slice(0, 120)}); retry in ${delayMs}ms`)
      await new Promise((resolve) => setTimeout(resolve, delayMs))
    }
  }
  throw lastError
}

/**
 * Seed WETH by wrapping native ETH. Whale WETH balances are unreliable across
 * fork heights (e.g. Binance hot wallet after v4 launch); deposit is production WETH semantics.
 */
export const seedWeth = async (recipient: SignerWithAddress, amount: BigNumber) => {
  const weth = new ethers.Contract(WETH.address, WETH_ABI, recipient)
  await (await weth.deposit({ value: amount })).wait()
}

/** Ensure an impersonated account can pay gas (and optionally wrap large WETH). */
export const ensureNativeBalance = async (address: string, weiHex = '0x21E19E0C9BAB2400000') => {
  await hre.network.provider.send('hardhat_setBalance', [address, weiHex])
}

const USDC_MINT_ABI = [
  'function masterMinter() view returns (address)',
  'function configureMinter(address minter, uint256 minterAllowedAmount) returns (bool)',
  'function mint(address to, uint256 amount) returns (bool)',
]

/**
 * Seed USDC via Circle's production mint path (masterMinter → configureMinter → mint).
 * Exchange whale balances at post-v4 fork heights are often too low for test amounts.
 */
export const seedUsdc = async (recipient: string, amount: BigNumber) => {
  const usdc = new ethers.Contract(USDC.address, USDC_MINT_ABI, ethers.provider)
  const masterMinterAddr: string = await usdc.masterMinter()
  await ensureNativeBalance(masterMinterAddr)
  await hre.network.provider.request({
    method: 'hardhat_impersonateAccount',
    params: [masterMinterAddr],
  })
  const masterMinter = await ethers.getSigner(masterMinterAddr)
  const [minter] = await ethers.getSigners()
  await (await usdc.connect(masterMinter).configureMinter(minter.address, amount)).wait()
  await (await usdc.connect(minter).mint(recipient, amount)).wait()
}

/**
 * Transfer ERC20 from the first whale that can cover `amount`.
 * Used for DAI (and other tokens without a simple mint path in tests).
 */
export const seedErc20FromWhales = async (token: string, recipient: string, amount: BigNumber, whales: string[]) => {
  const erc20 = new ethers.Contract(token, TOKEN_ABI, ethers.provider)
  let remaining = amount
  for (const whale of whales) {
    if (remaining.isZero()) break
    const bal: BigNumber = await erc20.balanceOf(whale)
    if (bal.isZero()) continue
    await ensureNativeBalance(whale)
    await hre.network.provider.request({
      method: 'hardhat_impersonateAccount',
      params: [whale],
    })
    const signer = await ethers.getSigner(whale)
    const send = bal.gte(remaining) ? remaining : bal
    await (await erc20.connect(signer).transfer(recipient, send)).wait()
    remaining = remaining.sub(send)
  }
  if (!remaining.isZero()) {
    throw new Error(`Insufficient whale liquidity for ${token}: still need ${remaining.toString()}`)
  }
}

/** Binance / CEX wallets commonly used as DAI sources on mainnet forks. */
export const DAI_WHALES = [
  '0x28c6c06298d514db089934071355e5743bf21d60', // Binance 14 (ALICE)
  '0x5d3a536E4D6DbD6114cc1Ead35777bAB948E3643', // Compound cDAI
]

/** USDC whale fallback if mint is unavailable (prefer seedUsdc). */
export const USDC_WHALES = [
  '0xEe7aE85f2Fe2239E27D9c1E23fFFe168D63b4055', // Binance hot
  '0x28c6c06298d514db089934071355e5743bf21d60', // Binance 14
]

/**
 * Seed a local Hardhat signer (conventionally `bob = getSigners()[1]`) with fork test balances.
 * Funds come from mainnet whales / WETH wrap / USDC mint — not from impersonated ALICE.
 * Pair with `getPermitSignature(..., bob, permit2)` (`AllowanceTransfer.getPermitData` + local signer).
 */
export const seedMainnetTestBalances = async (
  bob: SignerWithAddress,
  amounts: { dai?: BigNumber; weth?: BigNumber; usdc?: BigNumber }
) => {
  if (amounts.dai) {
    await seedErc20FromWhales(DAI.address, bob.address, amounts.dai, DAI_WHALES)
  }
  if (amounts.weth) {
    await seedWeth(bob, amounts.weth)
  }
  if (amounts.usdc) {
    await seedUsdc(bob.address, amounts.usdc)
  }
}

export const PERMIT2 = new ethers.Contract(PERMIT2_ADDRESS, PERMIT2_ABI) as IPermit2

export const V3_NFT_POSITION_MANAGER = new ethers.Contract(
  V3_NFT_POSITION_MANAGER_MAINNET,
  INonfungiblePositionManager_ABI
) as INonfungiblePositionManager
