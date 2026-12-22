import { validateAndParseAddress } from '@laotl5342/sdk-core'
import { TokenInfo, TokenList } from '@laotl5342/token-lists'
import { readFileSync, existsSync } from 'fs'
import { isAbsolute, resolve } from 'path'
import axios from 'axios'
import Web3 from 'web3'
import { ChainId } from './constants/chainId.js'
import { Contract } from 'web3-eth-contract'
import ERC20_ABI from './abis/erc20.js'

export type TokenListOrFetchableTokenList = TokenList | string

export const DEFAULT_L1_TOKENLIST_URL = 'https://tokens.uniswap.org'

const PACKAGE_ROOT = resolve(process.cwd())
const DEFAULT_OUTPUT_TOKENLIST = resolve(PACKAGE_ROOT, 'output/tokenlist.json')
const WORKSPACE_ROOT = resolve(PACKAGE_ROOT, '../..')

export type ResolveL1TokenListInputResult = {
  source: string
  resolvedFrom: 'INPUT_PATH' | 'INPUT_URL' | 'default_output' | 'default_url'
}

/**
 * Resolves L1 token list source from env (INPUT_PATH, INPUT_URL) or package defaults.
 * Used by generate script and tests; mirrors README resolution order for local path / URL.
 */
export function resolveL1TokenListInput(): ResolveL1TokenListInputResult {
  const inputPath = process.env.INPUT_PATH?.trim()
  if (inputPath) {
    const resolved = isAbsolute(inputPath) ? inputPath : resolve(WORKSPACE_ROOT, inputPath)
    if (!existsSync(resolved)) {
      throw new Error(`INPUT_PATH not found: ${inputPath}`)
    }
    return { source: resolved, resolvedFrom: 'INPUT_PATH' }
  }

  const inputUrl = process.env.INPUT_URL?.trim()
  if (inputUrl) {
    return { source: inputUrl, resolvedFrom: 'INPUT_URL' }
  }

  if (existsSync(DEFAULT_OUTPUT_TOKENLIST)) {
    return { source: DEFAULT_OUTPUT_TOKENLIST, resolvedFrom: 'default_output' }
  }

  return { source: DEFAULT_L1_TOKENLIST_URL, resolvedFrom: 'default_url' }
}

export function compareTokenInfos(t1: TokenInfo, t2: TokenInfo) {
  if (t1.chainId === t2.chainId) {
    return t1.symbol.toLowerCase() < t2.symbol.toLowerCase() ? -1 : 1
  }
  return t1.chainId < t2.chainId ? -1 : 1
}

/** Returns true if string is a valid EVM address (0x + 40 hex chars). */
export function isEvmAddress(address: string): boolean {
  try {
    validateAndParseAddress(address)
    return true
  } catch {
    return false
  }
}

// ref: https://github.com/OffchainLabs/arb-token-lists/blob/master/src/lib/utils.ts

export async function getTokenList(
  l1TokenListOrPathOrUrl: TokenListOrFetchableTokenList
): Promise<TokenList> {
  if (typeof l1TokenListOrPathOrUrl === 'string') {
    return getTokenListObj(l1TokenListOrPathOrUrl)
  } else {
    return l1TokenListOrPathOrUrl
  }
}

export const getTokenListObjFromUrl = async (url: string) => {
  return (await axios.get(url)).data as TokenList
}

export const getTokenListObjFromLocalPath = async (path: string) => {
  return JSON.parse(readFileSync(path).toString()) as TokenList
}

export const getTokenListObj = async (pathOrUrl: string) => {
  const tokenList: TokenList = await (async (pathOrUrl: string) => {
    const localFileExists = existsSync(pathOrUrl)
    const looksLikeUrl = isValidHttpUrl(pathOrUrl)
    if (localFileExists) {
      return getTokenListObjFromLocalPath(pathOrUrl)
    } else if (looksLikeUrl) {
      return await getTokenListObjFromUrl(pathOrUrl)
    } else {
      throw new Error('Could not find token list')
    }
  })(pathOrUrl)
  isTokenList(tokenList)
  return tokenList
}

// https://stackoverflow.com/questions/5717093/check-if-a-javascript-string-is-a-url

function isValidHttpUrl(urlString: string) {
  let url

  try {
    url = new URL(urlString)
  } catch (_) {
    return false
  }

  return url.protocol === 'http:' || url.protocol === 'https:'
}

// typeguard:
export const isTokenList = (obj: any) => {
  const expectedListKeys = ['name', 'timestamp', 'version', 'tokens']
  const actualListKeys = new Set(Object.keys(obj))
  if (!expectedListKeys.every((key) => actualListKeys.has(key))) {
    throw new Error('tokenlist typeguard error: required list key not included')
  }
  const { version, tokens } = obj
  if (
    !['major', 'minor', 'patch'].every((key) => {
      return typeof version[key] === 'number'
    })
  ) {
    throw new Error('tokenlist typeguard error: invalid version')
  }
  if (
    !tokens.every((token: any) => {
      const tokenKeys = new Set(Object.keys(token))
      return ['chainId', 'address', 'name', 'decimals', 'symbol'].every(
        (key) => {
          return tokenKeys.has(key)
        }
      )
    })
  ) {
    throw new Error('tokenlist typeguard error: token missing required key')
  }
}

export function getRpcUrl(chainId: ChainId): string {
  switch (chainId) {
    case ChainId.MAINNET:
      return 'https://ethereum-rpc.publicnode.com'
    case ChainId.OPTIMISM:
      return 'https://mainnet.optimism.io'
    case ChainId.ARBITRUM_ONE:
      return 'https://arb1.arbitrum.io/rpc'
    case ChainId.POLYGON:
      return 'https://polygon-rpc.com/'
    case ChainId.POLYGON_MUMBAI:
      return 'https://rpc-endpoints.superfluid.dev/mumbai'
    case ChainId.BNB:
      return 'https://bsc-dataseed1.binance.org'
    case ChainId.AVALANCHE:
      return 'https://api.avax.network/ext/bc/C/rpc'
    case ChainId.CELO:
      return 'https://forno.celo.org/'
    case ChainId.CELO_ALFAJORES:
      return 'https://alfajores-forno.celo-testnet.org/'
    case ChainId.BASE:
      return 'https://mainnet.base.org'
    case ChainId.SONEIUM:
      return 'https://soneium.drpc.org'
    default:
  }
  throw new Error('Unsupported ChainId')
}

/**
 * Calls the ERC20 symbol() on the contract and returns the symbol string.
 * Uses the contract method directly (no Promise.all); result is the string, not an array.
 */
export async function getTokenSymbolFromContract(tokenContract: Contract): Promise<string> {
  const symbol = await tokenContract.methods.symbol().call()
  return typeof symbol === 'string' ? symbol : String(symbol)
}

/**
 * Calls the ERC20 decimals() on the contract and returns the number.
 */
export async function getTokenDecimalsFromContract(tokenContract: Contract): Promise<number> {
  const d = await tokenContract.methods.decimals().call()
  if (typeof d === 'number') return d
  if (typeof d === 'string') return parseInt(d, 10)
  const n = (d as { toNumber?: () => number }).toNumber?.()
  return typeof n === 'number' ? n : 18
}

/**
 * Calls the ERC20 name() on the contract and returns the name string.
 */
export async function getTokenNameFromContract(tokenContract: Contract): Promise<string> {
  const name = await tokenContract.methods.name().call()
  return typeof name === 'string' ? name : String(name ?? '')
}

/**
 * Returns symbol, decimals, and name from a web3 ERC20 contract (same ABI as getTokenSymbolFromContract).
 * Use with web3 Contract instance; for RPC URL + address use getTokenInfoFromRpcUrl.
 */
export async function getTokenInfoFromContract(tokenContract: Contract): Promise<{
  symbol: string
  decimals: number
  name: string
}> {
  const [symbol, decimals, name] = await Promise.all([
    getTokenSymbolFromContract(tokenContract),
    getTokenDecimalsFromContract(tokenContract),
    getTokenNameFromContract(tokenContract),
  ])
  return {
    symbol: (symbol ?? '').toString().trim() || '',
    decimals,
    name: (name ?? 'Unknown Token').toString().trim() || 'Unknown Token',
  }
}

/**
 * Fetches token symbol, decimals, and name from chain via web3 + ERC20 ABI (getTokenSymbolFromContract etc.).
 * Creates Web3 and Contract internally; use when you only have rpcUrl and token address.
 * Returns null on error or when decimals is 0 (invalid ERC20).
 * @param timeoutMs - optional timeout in ms; on timeout returns null
 */
export async function getTokenInfoFromRpcUrl(
  rpcUrl: string,
  tokenAddress: string,
  timeoutMs?: number,
): Promise<{ symbol: string; decimals: number; name: string } | null> {
  const run = async (): Promise<{ symbol: string; decimals: number; name: string } | null> => {
    // Some TS/interop setups treat the imported `Web3` value as a module namespace rather than a constructor.
    // Cast to `any` here to avoid "Web3 is not constructable" during compilation.
    const web3 = new (Web3 as any)(rpcUrl)
    const contract = new web3.eth.Contract(ERC20_ABI as never[], tokenAddress) as unknown as Contract
    const info = await getTokenInfoFromContract(contract)
    if (info.decimals === 0) return null
    return info
  }
  try {
    if (timeoutMs != null && timeoutMs > 0) {
      const timeoutPromise = new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('Token info request timeout')), timeoutMs)
      )
      return await Promise.race([run(), timeoutPromise])
    }
    return await run()
  } catch {
    return null
  }
}
