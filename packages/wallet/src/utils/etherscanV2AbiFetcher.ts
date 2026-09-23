import { Err, Ok, type Result } from '@celo/base'
import type { JsonFragment } from '@ethersproject/abi'
import {
  FetchingAbiError,
  type AbiFetcher,
  type Address,
  type FetchAbiError,
} from 'no-yolo-signatures'
import { buildEtherscanV2GetAbiUrl } from 'uniswap/src/features/chains/etherscanV2Api'

type EtherscanGetAbiResponse = {
  status?: string
  message?: string
  result?: string
}

/**
 * Etherscan API V2 ABI fetcher (unified `chainid` endpoint).
 * Replaces `ExplorerAbiFetcher` for *scan hosts — that class hardcodes `/api` without `chainid`.
 */
export class EtherscanV2AbiFetcher implements AbiFetcher {
  constructor(
    readonly chainId: number,
    readonly apiKey?: string,
  ) {}

  async fetchAbiForAddress(address: Address): Promise<Result<JsonFragment[], FetchAbiError>> {
    const url = buildEtherscanV2GetAbiUrl(this.chainId, address, this.apiKey)
    try {
      const response = await fetch(url)
      if (!response.ok) {
        return Err(
          new FetchingAbiError(
            new Error(`Could not fetch ABI. HTTP ${response.status} from Etherscan V2`),
          ),
        )
      }
      const data = (await response.json()) as EtherscanGetAbiResponse
      if (data.status !== '1' || typeof data.result !== 'string') {
        return Err(
          new FetchingAbiError(
            new Error(`Error from Etherscan V2: ${data.result || data.message || 'unknown'}`),
          ),
        )
      }
      const abi = JSON.parse(data.result) as JsonFragment[]
      return Ok(abi)
    } catch (error) {
      return Err(
        new FetchingAbiError(error instanceof Error ? error : new Error(String(error))),
      )
    }
  }
}
