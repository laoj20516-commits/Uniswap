/**
 * HTMLRewriter handler that removes specific <meta> tags so tests and crawlers
 * see only our injected meta (no SPA default og:description) or no og/twitter at all (invalid URLs).
 */
export type StripMode = 'descriptionOnly' | 'allOgTwitter'

export class StripMetaTags implements HTMLRewriterElementContentHandlers {
  static SELECTOR = 'meta'

  constructor(private mode: StripMode) {}

  element(element: Element) {
    const property = element.getAttribute('property') ?? ''
    const name = element.getAttribute('name') ?? ''
    if (this.mode === 'descriptionOnly') {
      if (property === 'og:description' || name === 'description') {
        element.remove()
      }
      return
    }
    if (this.mode === 'allOgTwitter') {
      if (property.startsWith('og:') || property.startsWith('twitter:') || name === 'description') {
        element.remove()
      }
    }
  }
}
