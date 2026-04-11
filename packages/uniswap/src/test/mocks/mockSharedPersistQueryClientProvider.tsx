import { QueryClientProvider } from '@tanstack/react-query'
import { PropsWithChildren } from 'react'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'

// Use the implementation directly — wrapping with `jest.fn()` breaks after `clearMocks: true` in the
// shared Jest preset (implementation cleared → React renders `mockConstructor` instead of children).
export const mockSharedPersistQueryClientProvider = {
  SharedPersistQueryClientProvider: MockedSharedPersistQueryClientProvider,
}

function MockedSharedPersistQueryClientProvider({ children }: PropsWithChildren): JSX.Element {
  return <QueryClientProvider client={SharedQueryClient}>{children}</QueryClientProvider>
}
