import { isAddress } from 'viem'
import { z } from 'zod'

/**
 * Runtime-validated EVM address. Output type is the repo-global `Address` (`string` in index.d.ts),
 * not viem's branded `0x${string}`, so it stays assignable to `Account.address` and wallet hooks.
 */
export const EvmAddressSchema = z.custom<Address>(
  (val): val is Address => typeof val === 'string' && isAddress(val),
  { message: 'Invalid Ethereum address' },
)

export const HexadecimalNumberSchema = z
  .union([z.number(), z.string()])
  .transform((value, ctx): number => {
    if (typeof value === 'number') {
      return value
    }
    const possibleNumber = Number(value)
    if (!isNaN(possibleNumber)) {
      return possibleNumber
    }
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Not a hexadecimal number' })
    return z.NEVER
  })
