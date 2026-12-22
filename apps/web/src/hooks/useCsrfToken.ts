import { useEffect, useState } from 'react'
import { clearCsrfToken, getCsrfToken } from 'utils/csrf'

export function useCsrfToken() {
  const [token, setToken] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<Error | null>(null)

  useEffect(() => {
    let mounted = true

    const fetchToken = async () => {
      try {
        setIsLoading(true)
        const newToken = await getCsrfToken()
        if (mounted) {
          setToken(newToken)
          setError(null)
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err : new Error('Failed to fetch CSRF token'))
          setToken(null)
        }
      } finally {
        if (mounted) {
          setIsLoading(false)
        }
      }
    }

    fetchToken()

    return () => {
      mounted = false
    }
  }, [])

  /** Returns the new token so callers can use it in the same async tick (state may not have re-rendered yet). */
  const refreshToken = async (): Promise<string | null> => {
    try {
      setIsLoading(true)
      clearCsrfToken()
      const newToken = await getCsrfToken()
      setToken(newToken)
      setError(null)
      return newToken
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to refresh CSRF token'))
      setToken(null)
      return null
    } finally {
      setIsLoading(false)
    }
  }

  return {
    token,
    isLoading,
    error,
    refreshToken,
  }
}
