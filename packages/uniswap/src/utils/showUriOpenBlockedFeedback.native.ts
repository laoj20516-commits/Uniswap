import { Alert } from 'react-native'
import i18n from 'uniswap/src/i18n'
import type { UriOpenBlockedReason } from 'uniswap/src/utils/showUriOpenBlockedFeedback'

/**
 * User-visible feedback when {@link openUri} refuses or cannot open a URL (MOB-253).
 */
export function showUriOpenBlockedFeedback(reason: UriOpenBlockedReason): void {
  const t = i18n.t.bind(i18n) as (key: string) => string
  const title = t('common.link.openBlocked.title')
  const message =
    reason === 'unsafe_scheme'
      ? t('common.link.openBlocked.unsafeScheme')
      : reason === 'unsupported'
      ? t('common.link.openBlocked.unsupported')
      : t('common.link.openBlocked.openFailed')

  Alert.alert(title, message, [{ text: t('common.button.ok'), style: 'default' }])
}
