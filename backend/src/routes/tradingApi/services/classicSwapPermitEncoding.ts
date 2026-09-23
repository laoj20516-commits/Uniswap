/**
 * Prepend Permit2 PERMIT2_PERMIT (0x0a) to Universal Router execute calldata.
 * Production parity: packages/universal-router test/integration-tests/UniswapV3.test.ts
 */

import type { PermitSingle } from '@laotl5342/permit2-sdk'
import { RoutePlanner, CommandType } from '@laotl5342/universal-router/planner'
import type { UniversalRouterVersion } from '../../../services/quoteService.addresses.js'

export function prependPermit2PermitToUniversalRouter(params: {
  commands: string
  inputs: string[]
  permit: PermitSingle
  signature: string
  universalRouterVersion?: UniversalRouterVersion
}): { commands: string; inputs: string[] } {
  const version = params.universalRouterVersion ?? '2.0'
  const planner = new RoutePlanner({ universalRouterVersion: version })
  planner.addCommand(CommandType.PERMIT2_PERMIT, [params.permit, params.signature], true)

  const existingHex = params.commands.startsWith('0x') ? params.commands.slice(2) : params.commands
  const combinedHex = planner.commands.slice(2) + existingHex

  return {
    commands: `0x${combinedHex}`,
    inputs: [...planner.inputs, ...params.inputs],
  }
}
