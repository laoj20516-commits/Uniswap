import { ParsedQs, parse } from 'qs'
import { ReactNode, createContext, useContext, useMemo } from 'react'
import { useLocation } from 'react-router-dom'

interface UrlContext {
  useParsedQueryString: () => ParsedQs
  usePathname: () => string
}

export const UrlContext = createContext<UrlContext | null>(null)

function useParsedQueryString(): ParsedQs {
  const { search, hash } = useLocation()
  return useMemo(() => {
    const hashQuery = hash.includes('?') ? hash.substring(hash.indexOf('?')) : ''
    const query = search || hashQuery

    return query && query.length > 1
      ? parse(query, { parseArrays: false, ignoreQueryPrefix: true })
      : {}
  }, [search, hash])
}

function usePathname(): string {
  const { pathname } = useLocation()
  return useMemo(() => {
    const windowPathname = window.location.pathname
    return pathname || windowPathname
  }, [pathname])
}

export function ReactRouterUrlProvider({
  children,
}: {
  children: ReactNode | undefined
}): JSX.Element {
  const value = useMemo(() => ({ useParsedQueryString, usePathname }), [])
  return <UrlContext.Provider value={value}>{children}</UrlContext.Provider>
}

export function BlankUrlProvider({ children }: { children: ReactNode | undefined }): JSX.Element {
  const value = useMemo(() => {
    return {
      useParsedQueryString: (): ParsedQs => {
        return {}
      },
      usePathname: (): string => {
        return ''
      },
    }
  }, [])
  return <UrlContext.Provider value={value}>{children}</UrlContext.Provider>
}

export function useUrlContext(): UrlContext {
  const context = useContext(UrlContext)
  if (!context) {
    throw new Error('useUrlContext must be used within a UrlProvider')
  }

  return context
}
