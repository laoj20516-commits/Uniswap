import {
  parseUniversalRouterCalldata,
  toUniversalRouterSdkCommand,
} from '@laotl5342/universal-router/commandParser'
import { CommandParser } from '@uniswap/universal-router-sdk'
import {
  UniversalRouterCallSchema,
  type UniversalRouterCall,
} from 'src/app/features/dappRequests/types/UniversalRouterTypes'

/**
 * Parse UR execute calldata into extension's zod-validated UniversalRouterCall.
 * Local parser first (mainnet 0x66a98…, 5-field); SDK CommandParser as fallback for legacy txs.
 */
export function parseUniversalRouterCalldataForExtension(
  calldata: string,
): UniversalRouterCall | null {
  const parsed = parseUniversalRouterCalldata(calldata, { universalRouterVersion: '2.0' })
  if (parsed) {
    const fromLocal = UniversalRouterCallSchema.safeParse({
      commands: parsed.commands.map(toUniversalRouterSdkCommand),
    })
    if (fromLocal.success) {
      return fromLocal.data
    }
  }

  try {
    const fromSdk = CommandParser.parseCalldata(calldata)
    const validated = UniversalRouterCallSchema.safeParse(fromSdk)
    if (validated.success) {
      return validated.data
    }
  } catch {
    return null
  }

  return null
}
