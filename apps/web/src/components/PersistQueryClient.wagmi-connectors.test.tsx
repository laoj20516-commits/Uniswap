import { useQuery, useQueryClient } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import { QueryClientPersistProvider } from 'components/PersistQueryClient'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'

const PERSIST_QUERY_KEY = ['persist-query-client-test']

function QueryClientProbe() {
  const queryClient = useQueryClient()
  return <div data-testid="client-probe">{String(queryClient === SharedQueryClient)}</div>
}

function PersistedQueryConsumer() {
  useQuery({
    queryKey: PERSIST_QUERY_KEY,
    queryFn: async () => ({ ok: true }),
  })
  return null
}

function getPersistedCachePayload(): null | {
  buster?: string
  clientState?: {
    queries?: Array<{ queryKey?: unknown[] }>
  }
} {
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index)
    if (!key) {
      continue
    }
    const value = localStorage.getItem(key)
    if (!value) {
      continue
    }
    try {
      const parsed = JSON.parse(value) as {
        buster?: string
        clientState?: { queries?: Array<{ queryKey?: unknown[] }> }
      }
      if (parsed?.clientState && Array.isArray(parsed.clientState.queries)) {
        return parsed
      }
    } catch {
      // Ignore non-JSON values in localStorage.
    }
  }
  return null
}

describe('QueryClientPersistProvider', () => {
  beforeEach(() => {
    SharedQueryClient.clear()
    localStorage.clear()
  })

  afterEach(() => {
    SharedQueryClient.clear()
    localStorage.clear()
  })

  async function renderWithAct(ui: JSX.Element) {
    let rendered: ReturnType<typeof render> | undefined
    await act(async () => {
      rendered = render(ui)
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    return rendered as ReturnType<typeof render>
  }

  it('renders children', async () => {
    await renderWithAct(
      <QueryClientPersistProvider>
        <div>provider-child</div>
      </QueryClientPersistProvider>,
    )

    expect(screen.getByText('provider-child')).toBeInTheDocument()
  })

  it('provides the shared query client instance', async () => {
    await renderWithAct(
      <QueryClientPersistProvider>
        <QueryClientProbe />
      </QueryClientPersistProvider>,
    )

    expect(screen.getByTestId('client-probe')).toHaveTextContent('true')
  })

  it('persists query cache with the configured buster', async () => {
    await renderWithAct(
      <QueryClientPersistProvider>
        <PersistedQueryConsumer />
      </QueryClientPersistProvider>,
    )

    await waitFor(
      () => {
        const payload = getPersistedCachePayload()
        expect(payload).not.toBeNull()
        expect(payload?.buster).toBe('v1')
        expect(payload?.clientState?.queries?.length ?? 0).toBeGreaterThan(0)
        expect(JSON.stringify(payload?.clientState?.queries ?? [])).toContain(PERSIST_QUERY_KEY[0])
      },
      { timeout: 4000 },
    )
  })
})

