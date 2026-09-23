import { describe, expect, it } from '@jest/globals'
import { CommandType } from '@laotl5342/universal-router/planner'
import { prependPermit2PermitToUniversalRouter } from './classicSwapPermitEncoding.js'

describe('prependPermit2PermitToUniversalRouter', () => {
  const permit = {
    details: {
      token: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
      amount: '1461501637330902918203684832716283019655932542975',
      expiration: 2_000_000_000,
      nonce: 0,
    },
    spender: '0x66a9893ccce0b9c6a1f9d5d6b4e4b8e4c4e4e4e4',
    sigDeadline: 1_999_999_999,
  }

  it('prepends PERMIT2_PERMIT command and preserves existing swap inputs', () => {
    const existingCommands = '0x00'
    const existingInputs = ['0xdeadbeef']

    const result = prependPermit2PermitToUniversalRouter({
      commands: existingCommands,
      inputs: existingInputs,
      permit,
      signature: '0xabc123',
      universalRouterVersion: '2.0',
    })

    expect(result.inputs).toHaveLength(2)
    expect(result.inputs[1]).toBe(existingInputs[0])

    const commandBytes = result.commands.slice(2)
    expect(commandBytes.length).toBe(4)
    const permitByte = parseInt(commandBytes.slice(0, 2), 16)
    expect(permitByte & ~0x80).toBe(CommandType.PERMIT2_PERMIT)
    expect(permitByte & 0x80).toBe(0x80)
    expect(parseInt(commandBytes.slice(2, 4), 16)).toBe(CommandType.V3_SWAP_EXACT_IN)
  })
})
