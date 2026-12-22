import {
  ApolloClient,
  ApolloLink,
  ApolloProvider,
  InMemoryCache,
  NormalizedCacheObject,
} from '@apollo/client'
import { SchemaLink } from '@apollo/client/link/schema'
import { GraphQLFileLoader } from '@graphql-tools/graphql-file-loader'
import { loadSchemaSync } from '@graphql-tools/load'
import { mergeResolvers } from '@graphql-tools/merge'
import { addMocksToSchema } from '@graphql-tools/mock'
import path from 'path'
import { PropsWithChildren, useEffect, useMemo } from 'react'
import { setupSharedApolloCache } from 'uniswap/src/data/cache'
import { Resolvers } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { getErrorLink, getRestLink } from 'uniswap/src/data/links'
import { mocks as defaultMocks } from 'uniswap/src/test/mocks/gql/mocks'
import { defaultResolvers } from 'uniswap/src/test/mocks/gql/resolvers'

const GQL_SCHEMA_PATH = path.join(
  __dirname,
  '../../../data/graphql/uniswap-data-api/schema.graphql',
)

const baseSchema = loadSchemaSync(GQL_SCHEMA_PATH, { loaders: [new GraphQLFileLoader()] })

/** RTL-mounted clients stopped on provider unmount; cleared in jest-setup-after-env between tests. */
const ephemeralTestApolloClients = new Set<ApolloClient<NormalizedCacheObject>>()

function createMockApolloClient(options?: {
  cache?: InMemoryCache
  resolvers?: Partial<Resolvers>
  registerEphemeral?: boolean
}): ApolloClient<NormalizedCacheObject> {
  const resolvers = mergeResolvers([defaultResolvers, options?.resolvers])
  const schema = addMocksToSchema({ schema: baseSchema, mocks: defaultMocks, resolvers })

  const client = new ApolloClient({
    link: ApolloLink.from([
      getErrorLink(1, 1),
      getRestLink(),
      new SchemaLink({ schema: schema as import('graphql').GraphQLSchema }),
    ]),
    cache: options?.cache ?? setupSharedApolloCache(),
  })

  if (options?.registerEphemeral !== false) {
    ephemeralTestApolloClients.add(client)
  }

  return client
}

type AutoMockedApolloProviderProps = PropsWithChildren<{
  cache?: InMemoryCache
  resolvers?: Partial<Resolvers>
}>

export function AutoMockedApolloProvider({
  children,
  cache,
  resolvers: customResolvers,
}: AutoMockedApolloProviderProps): JSX.Element {
  const client = useMemo(
    () => createMockApolloClient({ cache, resolvers: customResolvers }),
    [cache, customResolvers],
  )

  useEffect(() => {
    return (): void => {
      ephemeralTestApolloClients.delete(client)
      client.stop()
    }
  }, [client])

  return <ApolloProvider client={client}>{children}</ApolloProvider>
}

export const mockApolloClient = createMockApolloClient({ registerEphemeral: false })

/** Jest teardown: stop RTL clients and reset the shared module client cache. */
export async function resetTestApolloClients(): Promise<void> {
  const stops = [...ephemeralTestApolloClients].map(async (client) => {
    ephemeralTestApolloClients.delete(client)
    try {
      await client.stop()
    } catch {
      // ignore stop errors during teardown
    }
  })
  await Promise.all(stops)

  try {
    await mockApolloClient.clearStore()
  } catch {
    // ignore clear errors during teardown
  }
}
