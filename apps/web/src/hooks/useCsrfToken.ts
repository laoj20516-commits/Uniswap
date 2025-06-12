import { useEffect, useState } from 'react';
import { getCsrfToken, clearCsrfToken } from '../utils/csrf';

export function useCsrfToken() {
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let mounted = true;

    const fetchToken = async () => {
      try {
        setIsLoading(true);
        const newToken = await getCsrfToken();
        if (mounted) {
          setToken(newToken);
          setError(null);
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err : new Error('Failed to fetch CSRF token'));
          setToken(null);
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    };

    fetchToken();

    return () => {
      mounted = false;
    };
  }, []);

  const refreshToken = async () => {
    try {
      setIsLoading(true);
      clearCsrfToken();
      const newToken = await getCsrfToken();
      setToken(newToken);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to refresh CSRF token'));
      setToken(null);
    } finally {
      setIsLoading(false);
    }
  };

  return {
    token,
    isLoading,
    error,
    refreshToken
  };
}


