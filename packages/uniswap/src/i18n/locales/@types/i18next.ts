import 'i18next'

/**
 * Upstream uses `const resources = { translation: en } as const` + `typeof resources`
 * (oxlint). Local eslint flags that as `@typescript-eslint/no-unused-vars` (“only used as
 * a type”). Inline the same shape: `Record<string, string>` so typed `t()` does not build
 * a ParseKeys union from every flat locale key (avoids plural `_` rewriting / TS2345 / TS2589).
 */
declare module 'i18next' {
  interface CustomTypeOptions {
    resources: {
      translation: Record<string, string>
    }
    /**
     * Must match {@link I18N_SHARED_CONFIG.keySeparator}. Locale JSON is flat
     * (`common.opensea.link`); default `.` makes ParseTReturn treat dots as nesting.
     */
    keySeparator: false
  }
}
