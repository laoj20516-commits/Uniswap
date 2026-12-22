/**
 * Local Anvil EIP-7702 delegation helpers — production-official config only.
 *
 * Designator target: `UNISWAP_DELEGATION_ADDRESS` / `REACT_APP_UNISWAP_DELEGATION_ADDRESS`
 * from env (`.env.defaults`). Same value as Trading API `check_delegation` → `latestDelegationAddress`.
 *
 * Reads env directly (not `constants/addresses`) so Node/tsx CLI paths avoid pulling
 * `chainInfo` → `ui/src/assets` PNG requires.
 *
 * Flow: anvil_setCode(0xef0100||impl) on test EOA → check_delegation parses designator.
 */

const EIP7702_DELEGATION_PREFIX = 'ef0100'

export function isAnvilEip7702DelegationEnabled(): boolean {
  const explicit =
    process.env.REACT_APP_ANVIL_ENABLE_EIP7702_DELEGATION?.trim() ||
    process.env.ANVIL_ENABLE_EIP7702_DELEGATION?.trim()
  if (explicit === '0' || explicit === 'false') {
    return false
  }
  if (explicit === '1' || explicit === 'true') {
    return true
  }
  return process.env.REACT_APP_LOCAL_ANVIL_FORK === 'true'
}

/** Official delegation impl from production env (WALL-6592). */
export function resolveUniswapDelegationImplAddress(): string {
  const addr =
    process.env.REACT_APP_UNISWAP_DELEGATION_ADDRESS?.trim() ||
    process.env.UNISWAP_DELEGATION_ADDRESS?.trim() ||
    ''
  if (!addr || addr === '0x') {
    throw new Error(
      'UNISWAP_DELEGATION_ADDRESS missing — set in .env.defaults (official Trading API latestDelegationAddress).',
    )
  }
  return addr
}

/** EIP-7702 designator bytecode written to a delegated EOA (`0xef0100 || impl`). */
export function buildEip7702DesignatorCode(implementationAddress?: string): `0x${string}` {
  const addr = (implementationAddress ?? resolveUniswapDelegationImplAddress())
    .toLowerCase()
    .replace(/^0x/, '')
  if (!/^[0-9a-f]{40}$/.test(addr)) {
    throw new Error(`Invalid Uniswap delegation implementation address: ${implementationAddress}`)
  }
  return `0x${EIP7702_DELEGATION_PREFIX}${addr}`
}

/** Returns delegate impl if `code` is a 7702 designator; otherwise null. */
export function parseEip7702DelegateFromCode(code: string): string | null {
  if (!code || code === '0x' || code === '0x0') {
    return null
  }
  const hex = code.startsWith('0x') ? code.slice(2).toLowerCase() : code.toLowerCase()
  if (hex.length !== 46 || !hex.startsWith(EIP7702_DELEGATION_PREFIX)) {
    return null
  }
  const addressHex = hex.slice(EIP7702_DELEGATION_PREFIX.length)
  if (addressHex.length !== 40) {
    return null
  }
  return `0x${addressHex}`
}
