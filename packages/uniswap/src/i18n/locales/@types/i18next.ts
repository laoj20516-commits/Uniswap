import 'i18next'

type UniswapTranslationResources = {
  translation: typeof import('uniswap/src/i18n/locales/source/en-US.json')
}

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: UniswapTranslationResources
    /**
     * Must match {@link I18N_SHARED_CONFIG.keySeparator} in `sharedConfig.ts`.
     * Locale JSON uses flat keys like `common.fee`; with the default type option `.`,
     * i18next’s `ParseTReturn` treats segments as nested paths and infers `never` for `t(...)`.
     */
    keySeparator: false
  }
}
