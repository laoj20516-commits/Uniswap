/**
 * WEB-3643: Shared i18n configuration for Web and Interface (extension) platforms.
 * Both i18n-setup.tsx and i18n-setup-interface.tsx should use these options
 * to ensure consistent localization behavior across platforms.
 */
export const I18N_SHARED_CONFIG = {
  defaultNS: 'translation' as const,
  fallbackLng: 'en-US' as const,
  interpolation: {
    escapeValue: false, // React already escapes for XSS
  },
  react: {
    transSupportBasicHtmlNodes: false,
    useSuspense: false,
  },
  keySeparator: false as const,
  returnEmptyString: false as const,
}
