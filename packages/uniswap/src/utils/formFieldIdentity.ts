/**
 * Chrome Issues / production autofill closed-loop helpers.
 *
 * A form control must expose a non-empty `id` or `name` (Chrome recommends both).
 * Amount inputs keep `autoComplete="off"`; identity attrs are still required for a11y tooling.
 */

export const DEFAULT_TOKEN_AMOUNT_FIELD_ID = 'token-amount-input'
export const DEFAULT_PERCENT_FIELD_ID = 'percent-input'
export const LIMIT_PRICE_FIELD_ID = 'limit-price-input'
/** Production AddressInputPanel / Send recipient field (historical `id="recipient"`). */
export const SEND_RECIPIENT_FIELD_ID = 'recipient'
export const SWAP_DEADLINE_FIELD_ID = 'swap-deadline-input'

function firstNonEmpty(...candidates: Array<string | undefined | null>): string | undefined {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') {
      continue
    }
    const trimmed = candidate.trim()
    if (trimmed.length > 0) {
      return trimmed
    }
  }
  return undefined
}

/**
 * Resolve stable non-empty id + name for a form field.
 * Never returns empty strings (empty `name=""` still fails Chrome Issues).
 */
export function resolveFormFieldIdentity(options: {
  id?: string | null
  name?: string | null
  testId?: string | null
  fallbackId?: string
}): { id: string; name: string } {
  const fallback = firstNonEmpty(options.fallbackId) ?? DEFAULT_TOKEN_AMOUNT_FIELD_ID
  const id = firstNonEmpty(options.id, options.testId) ?? fallback
  const name = firstNonEmpty(options.name, id) ?? fallback
  return { id, name }
}
