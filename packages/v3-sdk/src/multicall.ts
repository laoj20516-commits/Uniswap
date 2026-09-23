import { Interface } from '@ethersproject/abi'
import IMulticall from '@laotl5342/v3-periphery/artifacts/contracts/interfaces/IMulticall.sol/IMulticall.json'

export abstract class Multicall {
  public static INTERFACE: Interface = new Interface(IMulticall.abi)

  /**
   * Cannot be constructed.
   */
  private constructor() {}

  public static encodeMulticall(calldatas: string | string[]): string {
    if (!Array.isArray(calldatas)) {
      calldatas = [calldatas]
    }

    return calldatas.length === 1 ? calldatas[0] : Multicall.INTERFACE.encodeFunctionData('multicall', [calldatas])
  }

  /** Upstream Uniswap/sdks v3-sdk parity — used by universal-router-sdk migrate flows. */
  public static decodeMulticall(multicall: string): string[] {
    return Multicall.INTERFACE.decodeFunctionData('multicall', multicall).data as string[]
  }
}
