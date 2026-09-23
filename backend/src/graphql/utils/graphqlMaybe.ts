/**
 * Upstream GraphQL Maybe = T | undefined (not null).
 * Normalize boundary nulls when emitting GraphQL parent fields.
 */

/** Convert boundary string | null | undefined → GraphQL Maybe string. */
export function toGraphQLMaybeString(value: string | null | undefined): string | undefined {
  if (value == null) {
    return undefined
  }
  const trimmed = typeof value === 'string' ? value.trim() : String(value)
  if (trimmed === '' || trimmed.toLowerCase() === 'null') {
    return undefined
  }
  return trimmed
}

/** Alias for Token.address / contract address parent fields. */
export function toGraphQLTokenParentAddress(
  address: string | null | undefined,
): string | undefined {
  return toGraphQLMaybeString(address)
}
