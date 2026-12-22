/**
 * Spore / GraphQL Token global IDs — base64 or plain `Token:CHAIN:address` / `Token:CHAIN_null`.
 * These are entity ids, not EVM contract addresses.
 */
export type DecodedSporeTokenGlobalId = {
  chainName: string
  /** null when native token placeholder (_null suffix or missing address segment) */
  address: string | null
}

function decodeBase64TokenId(candidate: string): string | null {
  try {
    const decoded = Buffer.from(candidate, 'base64').toString('utf8')
    return decoded.startsWith('Token:') ? decoded : null
  } catch {
    return null
  }
}

/** Parse Spore Token global id; null when input is not a Token:… id. */
export function decodeSporeTokenGlobalId(
  id: string | null | undefined,
): DecodedSporeTokenGlobalId | null {
  if (id == null || typeof id !== 'string') {
    return null
  }
  const trimmed = id.trim()
  if (!trimmed) {
    return null
  }

  const plaintext = trimmed.startsWith('Token:') ? trimmed : decodeBase64TokenId(trimmed)
  if (!plaintext) {
    return null
  }

  const body = plaintext.slice('Token:'.length)
  const colonIdx = body.indexOf(':')
  if (colonIdx === -1) {
    if (body.endsWith('_null')) {
      return { chainName: body.slice(0, -'_null'.length), address: null }
    }
    return { chainName: body, address: null }
  }

  const chainName = body.slice(0, colonIdx)
  const addressPart = body.slice(colonIdx + 1).trim()
  if (!addressPart || addressPart === 'null') {
    return { chainName, address: null }
  }
  return { chainName, address: addressPart }
}

export function isSporeTokenGlobalId(id: string | null | undefined): boolean {
  return decodeSporeTokenGlobalId(id) !== null
}
