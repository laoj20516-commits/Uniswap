export type MetaTagInjectorInput = {
  title: string
  image?: string
  url: string
  /** Long description; preferred for meta description / og:description. */
  description?: string
  /**
   * Display name (e.g. pool pair symbol). Used as description fallback when `description` is absent.
   * Must stay aligned with backend `resolveMetaDescriptionContent` (Express SSR meta mirror).
   */
  name?: string
}

function trimmedNonEmpty(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined
  }
  const s = String(value).trim()
  return s.length > 0 ? s : undefined
}

/**
 * Resolve description meta content. Shared contract with backend Express
 * `buildMetaTags` / `resolveMetaDescriptionContent` (backend duplicates — cannot import apps/web).
 */
export function resolveMetaDescriptionContent(data: {
  description?: string
  name?: string
}): string | undefined {
  return trimmedNonEmpty(data.description) ?? trimmedNonEmpty(data.name)
}

export function formatTokenMetatagTitleName(symbol: string | undefined, name: string | undefined) {
  if (symbol) {
    return 'Get ' + symbol + ' on Uniswap'
  }
  if (name) {
    return 'Get ' + name + ' on Uniswap'
  }
  return 'View Token on Uniswap'
}
