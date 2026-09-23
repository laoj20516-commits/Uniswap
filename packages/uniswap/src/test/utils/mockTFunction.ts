import type { TFunction } from 'i18next'

/** i18n stub that returns `defaultValue` (matches `getSwappableTokensErrorText` test usage). */
export function createMockTFunctionDefaultValue(): TFunction {
  const t = (_: string, options?: { defaultValue?: string }): string => options?.defaultValue ?? ''
  return t as TFunction
}
