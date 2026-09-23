import { ReactNode, useEffect } from 'react'
import { useAppDispatch } from 'state/hooks'
import { useAppFiatCurrency } from 'uniswap/src/features/fiatCurrency/hooks'
import { setCurrentFiatCurrency } from 'uniswap/src/features/settings/slice'

/**
 * Persist the resolved app fiat currency (URL `cur` preferred over Redux) into userSettings.
 * Mirrors {@link LanguageProvider}: landing → `/swap` redirects that drop query params must not
 * lose `?cur=` preferences after connect.
 */
export function FiatCurrencyProvider({ children }: { children: ReactNode }): JSX.Element {
  const dispatch = useAppDispatch()
  const fiatCurrency = useAppFiatCurrency()

  useEffect(() => {
    dispatch(setCurrentFiatCurrency(fiatCurrency))
  }, [fiatCurrency, dispatch])

  return <>{children}</>
}
