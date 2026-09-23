/**
 * Trading API bridge calldata — Across SpokePool parse/revert from @laotl5342/across-contracts.
 */
export {
  ACROSS_DEPLOYED_SPOKE_POOLS,
  ACROSS_ETHEREUM_SPOKE_POOL,
  decodeAcrossRevert,
  getAcrossChainContracts,
  getAcrossSwapTargetAddresses,
  isEvmAddress,
  isKnownAcrossSwapTarget,
  parseAcrossSwapCalldata,
  resolveSpokePoolAddress,
  SPOKE_POOL_ABI,
  SPOKE_POOL_ERROR_FRAGMENTS,
  SPOKE_POOL_FUNCTION_FRAGMENTS,
  SPOKE_POOL_INTERFACE,
  validateAcrossSwapTransaction,
} from '@laotl5342/across-contracts/contractEncoding'

export type {
  ParsedAcrossSwapCall,
  ValidatedAcrossSwapTx,
} from '@laotl5342/across-contracts/contractEncoding'

import { decodeAcrossRevert } from '@laotl5342/across-contracts/contractEncoding'
import { defaultAbiCoder } from '@ethersproject/abi'

export type DecodedBridgeRevert = {
  kind: string
  selector?: string
  errorName?: string
  decodedArgs?: string[]
}

/** Decode bridge simulation revert — Across SpokePool custom errors, then Error(string)/Panic. */
export function decodeBridgeCalldataRevert(revertData: string | undefined): DecodedBridgeRevert | null {
  if (!revertData || !revertData.startsWith('0x') || revertData.length < 10) {
    return null
  }

  const selector = revertData.slice(0, 10)

  const across = decodeAcrossRevert(revertData)
  if (across) {
    return {
      kind: 'across-spoke-pool-custom-error',
      selector,
      errorName: across.name,
      decodedArgs: across.args.map((a: unknown) =>
        typeof a === 'string' ? a : (a as { toString?: () => string })?.toString?.() ?? String(a),
      ),
    }
  }

  try {
    if (selector === '0x08c379a0') {
      const [msg] = defaultAbiCoder.decode(['string'], '0x' + revertData.slice(10))
      return { kind: 'Error(string)', selector, errorName: 'Error(string)', decodedArgs: [String(msg)] }
    }
    if (selector === '0x4e487b71') {
      const [code] = defaultAbiCoder.decode(['uint256'], '0x' + revertData.slice(10))
      return { kind: 'Panic(uint256)', selector, errorName: 'Panic(uint256)', decodedArgs: [String(code)] }
    }
  } catch {
    // ignore
  }

  return { kind: 'unknown', selector }
}
