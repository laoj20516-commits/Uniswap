import { Result as AbiDecodedResult, FunctionFragment, Interface } from '@ethersproject/abi'
import { BigNumber } from '@ethersproject/bignumber'
import { BaseProvider } from '@ethersproject/providers'
import { ChainId } from '@uniswap/sdk-core'
import _ from 'lodash'
import stats from 'stats-lite'

import { UniswapInterfaceMulticall } from '../types/v3/UniswapInterfaceMulticall'
import { UniswapInterfaceMulticall__factory } from '../types/v3/factories/lens/UniswapInterfaceMulticall__factory'
import { UNISWAP_MULTICALL_ADDRESSES } from '../util/addresses'
import { log } from '../util/log'

import {
  CallMultipleFunctionsOnSameContractParams,
  CallSameFunctionOnContractWithMultipleParams,
  CallSameFunctionOnMultipleContractsParams,
  IMulticallProvider,
  Result,
} from './multicall-provider'

export type UniswapMulticallConfig = {
  gasLimitPerCallOverride?: number
}

/**
 * ethers `Interface.decodeFunctionResult` returns an untyped `AbiDecodedResult`.
 * Call sites declare `TReturn` to match the ABI outputs (e.g. `[string]`).
 * Same typing boundary as upstream Uniswap SOR; no `unknown` intermediate.
 */
function abiDecodedAs<TReturn>(decoded: AbiDecodedResult): TReturn {
  return decoded as TReturn
}

type DecodeAttempt<TReturn> =
  | { ok: true; result: TReturn }
  | { ok: false }

function tryDecodeFunctionResult<TReturn>(
  contractInterface: Interface,
  fragment: FunctionFragment,
  returnData: string
): DecodeAttempt<TReturn> {
  try {
    return {
      ok: true,
      result: abiDecodedAs<TReturn>(contractInterface.decodeFunctionResult(fragment, returnData)),
    }
  } catch {
    return { ok: false }
  }
}

/**
 * The UniswapMulticall contract has added functionality for limiting the amount of gas
 * that each call within the multicall can consume. This is useful for operations where
 * a call could consume such a large amount of gas that it causes the node to error out
 * with an out of gas error.
 *
 * @export
 * @class UniswapMulticallProvider
 */
export class UniswapMulticallProvider extends IMulticallProvider<UniswapMulticallConfig> {
  private multicallContract: UniswapInterfaceMulticall

  constructor(protected chainId: ChainId, protected provider: BaseProvider, protected gasLimitPerCall = 1_000_000) {
    super()
    const multicallAddress = UNISWAP_MULTICALL_ADDRESSES[this.chainId]

    if (!multicallAddress) {
      throw new Error(`No address for Uniswap Multicall Contract on chain id: ${chainId}`)
    }

    this.multicallContract = UniswapInterfaceMulticall__factory.connect(multicallAddress, this.provider)
  }

  public async callSameFunctionOnMultipleContracts<
    TFunctionParams extends unknown[] | undefined,
    TReturn = unknown
  >(
    params: CallSameFunctionOnMultipleContractsParams<TFunctionParams>
  ): Promise<{
    blockNumber: BigNumber
    results: Result<TReturn>[]
  }> {
    const { addresses, contractInterface, functionName, functionParams, providerConfig } = params

    const blockNumberOverride = providerConfig?.blockNumber ?? undefined

    const fragment = contractInterface.getFunction(functionName)
    const callData = contractInterface.encodeFunctionData(fragment, functionParams)

    const calls = _.map(addresses, (address) => {
      return {
        target: address,
        callData,
        gasLimit: this.gasLimitPerCall,
      }
    })

    log.debug({ calls }, `About to multicall for ${functionName} across ${addresses.length} addresses`)

    const { blockNumber, returnData: aggregateResults } = await this.multicallContract.callStatic.multicall(calls, {
      blockTag: blockNumberOverride,
    })

    const results: Result<TReturn>[] = []

    for (let i = 0; i < aggregateResults.length; i++) {
      const { success, returnData } = aggregateResults[i]!

      // Return data "0x" is sometimes returned for invalid calls.
      if (!success || returnData.length <= 2) {
        log.debug({ result: aggregateResults[i] }, `Invalid result calling ${functionName} on address ${addresses[i]}`)
        results.push({
          success: false,
          returnData,
        })
        continue
      }

      // Decode failures (e.g. bytes32 ERC20 symbol with string ABI) must not abort the
      // entire batch — callers re-decode per-address with the correct ABI.
      const decoded = tryDecodeFunctionResult<TReturn>(contractInterface, fragment, returnData)
      if (!decoded.ok) {
        log.debug(
          { returnData, address: addresses[i] },
          `Failed to decode ${functionName} result; treating as unsuccessful`
        )
        results.push({
          success: false,
          returnData,
        })
        continue
      }
      results.push({
        success: true,
        result: decoded.result,
      })
    }

    log.debug(
      { results },
      `Results for multicall on ${functionName} across ${addresses.length} addresses as of block ${blockNumber}`
    )

    return { blockNumber, results }
  }

  public async callSameFunctionOnContractWithMultipleParams<
    TFunctionParams extends unknown[] | undefined,
    TReturn
  >(
    params: CallSameFunctionOnContractWithMultipleParams<TFunctionParams, UniswapMulticallConfig>
  ): Promise<{
    blockNumber: BigNumber
    results: Result<TReturn>[]
    approxGasUsedPerSuccessCall: number
  }> {
    const { address, contractInterface, functionName, functionParams, additionalConfig, providerConfig } = params
    const fragment = contractInterface.getFunction(functionName)

    const gasLimitPerCall = additionalConfig?.gasLimitPerCallOverride ?? this.gasLimitPerCall
    const blockNumberOverride = providerConfig?.blockNumber ?? undefined

    const calls = _.map(functionParams, (functionParam) => {
      const callData = contractInterface.encodeFunctionData(fragment, functionParam)

      return {
        target: address,
        callData,
        gasLimit: gasLimitPerCall,
      }
    })

    log.debug(
      { calls },
      `About to multicall for ${functionName} at address ${address} with ${functionParams.length} different sets of params`
    )

    const { blockNumber, returnData: aggregateResults } = await this.multicallContract.callStatic.multicall(calls, {
      blockTag: blockNumberOverride,
    })

    const results: Result<TReturn>[] = []

    const gasUsedForSuccess: number[] = []
    for (let i = 0; i < aggregateResults.length; i++) {
      const { success, returnData, gasUsed } = aggregateResults[i]!

      // Return data "0x" is sometimes returned for invalid pools.
      if (!success || returnData.length <= 2) {
        log.debug(
          { result: aggregateResults[i] },
          `Invalid result calling ${functionName} address ${address} with params ${functionParams[i]}`
        )
        results.push({
          success: false,
          returnData,
          gasUsed,
        })
        continue
      }

      const decoded = tryDecodeFunctionResult<TReturn>(contractInterface, fragment, returnData)
      if (!decoded.ok) {
        log.debug(
          { returnData, address, params: functionParams[i] },
          `Failed to decode ${functionName} result; treating as unsuccessful`
        )
        results.push({
          success: false,
          returnData,
          gasUsed,
        })
        continue
      }
      if (gasUsed) {
        gasUsedForSuccess.push(gasUsed.toNumber())
      }
      results.push({
        success: true,
        result: decoded.result,
      })
    }

    log.debug(
      { results, functionName, address },
      `Results for multicall for ${functionName} at address ${address} with ${functionParams.length} different sets of params. Results as of block ${blockNumber}`
    )
    return {
      blockNumber,
      results,
      approxGasUsedPerSuccessCall: stats.percentile(gasUsedForSuccess, 99),
    }
  }

  public async callMultipleFunctionsOnSameContract<TFunctionParams extends unknown[] | undefined, TReturn>(
    params: CallMultipleFunctionsOnSameContractParams<TFunctionParams, UniswapMulticallConfig>
  ): Promise<{
    blockNumber: BigNumber
    results: Result<TReturn>[]
    approxGasUsedPerSuccessCall: number
  }> {
    const { address, contractInterface, functionNames, functionParams, additionalConfig, providerConfig } = params

    const gasLimitPerCall = additionalConfig?.gasLimitPerCallOverride ?? this.gasLimitPerCall
    const blockNumberOverride = providerConfig?.blockNumber ?? undefined

    const calls = _.map(functionNames, (functionName, i) => {
      const fragment = contractInterface.getFunction(functionName)
      const param = functionParams ? functionParams[i] : []
      const callData = contractInterface.encodeFunctionData(fragment, param)
      return {
        target: address,
        callData,
        gasLimit: gasLimitPerCall,
      }
    })

    log.debug(
      { calls },
      `About to multicall for ${functionNames.length} functions at address ${address} with ${functionParams?.length} different sets of params`
    )

    const { blockNumber, returnData: aggregateResults } = await this.multicallContract.callStatic.multicall(calls, {
      blockTag: blockNumberOverride,
    })

    const results: Result<TReturn>[] = []

    const gasUsedForSuccess: number[] = []
    for (let i = 0; i < aggregateResults.length; i++) {
      const fragment = contractInterface.getFunction(functionNames[i]!)
      const { success, returnData, gasUsed } = aggregateResults[i]!

      // Return data "0x" is sometimes returned for invalid pools.
      if (!success || returnData.length <= 2) {
        log.debug(
          { result: aggregateResults[i] },
          `Invalid result calling ${functionNames[i]} with ${functionParams ? functionParams[i] : '0'} params`
        )
        results.push({
          success: false,
          returnData,
        })
        continue
      }

      const decoded = tryDecodeFunctionResult<TReturn>(contractInterface, fragment, returnData)
      if (!decoded.ok) {
        log.debug(
          { returnData, address, functionName: functionNames[i] },
          `Failed to decode ${functionNames[i]} result; treating as unsuccessful`
        )
        results.push({
          success: false,
          returnData,
          gasUsed,
        })
        continue
      }
      if (gasUsed) {
        gasUsedForSuccess.push(gasUsed.toNumber())
      }
      results.push({
        success: true,
        result: decoded.result,
      })
    }

    log.debug(
      { results, functionNames, address },
      `Results for multicall for ${functionNames.length} functions at address ${address} with ${
        functionParams ? functionParams.length : ' 0'
      } different sets of params. Results as of block ${blockNumber}`
    )
    return {
      blockNumber,
      results,
      approxGasUsedPerSuccessCall: stats.percentile(gasUsedForSuccess, 99),
    }
  }
}
