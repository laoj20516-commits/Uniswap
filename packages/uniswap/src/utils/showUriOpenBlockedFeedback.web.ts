import i18n from 'uniswap/src/i18n'
import type { UriOpenBlockedReason } from 'uniswap/src/utils/showUriOpenBlockedFeedback'

/**
 * User-visible feedback when {@link openUri} refuses or cannot open a URL (MOB-253).
 */
export function showUriOpenBlockedFeedback(reason: UriOpenBlockedReason): void {
  // Keys live in app locale JSON; cast until generated i18n types include MOB-253 strings.
  const t = i18n.t.bind(i18n) as (key: string) => string
  const title = t('common.link.openBlocked.title')
  const message =
    reason === 'unsafe_scheme'
      ? t('common.link.openBlocked.unsafeScheme')
      : reason === 'unsupported'
      ? t('common.link.openBlocked.unsupported')
      : t('common.link.openBlocked.openFailed')

  if (typeof window !== 'undefined') {
    // eslint-disable-next-line no-alert -- MOB-253: deliberate user-visible fallback when in-app toasts are unavailable
    window.alert(`${title}\n\n${message}`)
  }
}
