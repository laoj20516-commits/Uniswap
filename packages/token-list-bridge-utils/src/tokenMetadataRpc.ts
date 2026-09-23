import { Contract } from 'web3-eth-contract'
import type { EthContractJsonInterface } from './abis/ethContractAbi.js'
import ERC20_ABI from './abis/erc20.js'
import ERC20_BYTES32_ABI from './abis/erc20_bytes32.js'
import { createWeb3RpcClient } from './web3RpcClient.js'
import type { Web3EthClient } from './web3RpcClient.js'

export type TokenMetadataTriple = {
  symbol: string
  decimals: number
  name: string
}

export type TokenMetadataRpcContext = {
  web3: Web3EthClient
  tokenAddress: string
}

/** web3.eth.Contract(jsonInterface, address) — 与 providers/index.ts hasExistingTokenContract 一致。 */
function createMetadataContract(
  web3: Web3EthClient,
  jsonInterface: EthContractJsonInterface,
  tokenAddress: string,
): Contract {
  return new web3.eth.Contract(jsonInterface, tokenAddress)
}

/**
 * Decode bytes32-encoded ASCII (right-padded with zeros) from RPC hex or Buffer-like values.
 */
export function decodeBytes32String(value: unknown): string {
  if (value == null) {
    return ''
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed.startsWith('0x')) {
      return trimmed.replace(/\0/g, '').trim()
    }
    const hex = trimmed.slice(2)
    if (!hex) {
      return ''
    }
    const buf = Buffer.from(hex.padEnd(64, '0').slice(0, 64), 'hex')
    return buf.toString('utf8').replace(/\0/g, '').trim()
  }
  return String(value).replace(/\0/g, '').trim()
}

function coerceCallResultToNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }
  if (typeof value === 'string') {
    const parsed = parseInt(value, 10)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  if (value != null && typeof value === 'object' && 'toNumber' in value) {
    const n = (value as { toNumber: () => number }).toNumber()
    return typeof n === 'number' && Number.isFinite(n) ? n : undefined
  }
  return undefined
}

export async function getTokenSymbolFromContract(tokenContract: Contract): Promise<string> {
  const symbol = await tokenContract.methods.symbol().call()
  return typeof symbol === 'string' ? symbol : String(symbol)
}

export async function getTokenDecimalsFromContract(tokenContract: Contract): Promise<number> {
  const d = await tokenContract.methods.decimals().call()
  return coerceCallResultToNumber(d) ?? 18
}

export async function getTokenNameFromContract(tokenContract: Contract): Promise<string> {
  const name = await tokenContract.methods.name().call()
  return typeof name === 'string' ? name : String(name ?? '')
}

async function getTokenSymbolFromBytes32Contract(web3: Web3EthClient, tokenAddress: string): Promise<string> {
  const contract = createMetadataContract(web3, ERC20_BYTES32_ABI as EthContractJsonInterface, tokenAddress)
  const raw = await contract.methods.symbol().call()
  const decoded = decodeBytes32String(raw)
  if (!decoded) {
    throw new Error('empty bytes32 symbol')
  }
  return decoded
}

async function getTokenNameFromBytes32Contract(web3: Web3EthClient, tokenAddress: string): Promise<string> {
  const contract = createMetadataContract(web3, ERC20_BYTES32_ABI as EthContractJsonInterface, tokenAddress)
  const raw = await contract.methods.name().call()
  const decoded = decodeBytes32String(raw)
  if (!decoded) {
    throw new Error('empty bytes32 name')
  }
  return decoded
}

async function resolveTokenSymbol(
  tokenContract: Contract,
  context?: TokenMetadataRpcContext,
): Promise<string> {
  try {
    const symbol = (await getTokenSymbolFromContract(tokenContract)).trim()
    if (symbol) {
      return symbol
    }
  } catch {
    // fall through to bytes32
  }
  if (context) {
    return (await getTokenSymbolFromBytes32Contract(context.web3, context.tokenAddress)).trim()
  }
  return ''
}

async function resolveTokenName(
  tokenContract: Contract,
  context?: TokenMetadataRpcContext,
): Promise<string> {
  try {
    const name = (await getTokenNameFromContract(tokenContract)).trim()
    if (name) {
      return name
    }
  } catch {
    // fall through to bytes32
  }
  if (context) {
    return (await getTokenNameFromBytes32Contract(context.web3, context.tokenAddress)).trim()
  }
  return ''
}

/**
 * symbol/name: standard string ABI first, then bytes32. decimals: standard ERC20 only.
 */
export async function getTokenInfoFromContract(
  tokenContract: Contract,
  context?: TokenMetadataRpcContext,
): Promise<TokenMetadataTriple> {
  const [decimals, symbol, name] = await Promise.all([
    getTokenDecimalsFromContract(tokenContract).catch(() => 18),
    resolveTokenSymbol(tokenContract, context),
    resolveTokenName(tokenContract, context),
  ])
  return {
    symbol: symbol || '',
    decimals,
    name: name || 'Unknown Token',
  }
}

/**
 * Fetches token symbol, decimals, and name from chain via web3 + ERC20 ABI with bytes32 fallback.
 */
export async function getTokenInfoFromRpcUrl(
  rpcUrl: string,
  tokenAddress: string,
  timeoutMs?: number,
): Promise<TokenMetadataTriple | null> {
  const run = async (): Promise<TokenMetadataTriple | null> => {
    const web3 = createWeb3RpcClient(rpcUrl)
    const contract = createMetadataContract(web3, ERC20_ABI as EthContractJsonInterface, tokenAddress)
    const info = await getTokenInfoFromContract(contract, { web3, tokenAddress })
    if (info.decimals === 0) return null
    return info
  }
  try {
    if (timeoutMs != null && timeoutMs > 0) {
      const timeoutPromise = new Promise<null>((_, reject) =>
        setTimeout(() => reject(new Error('Token info request timeout')), timeoutMs),
      )
      return await Promise.race([run(), timeoutPromise])
    }
    return await run()
  } catch {
    return null
  }
}
