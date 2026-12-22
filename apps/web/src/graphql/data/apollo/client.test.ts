import { ApolloClient, ApolloLink, InMemoryCache, type NormalizedCacheObject } from '@apollo/client'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/constants/interface'
import {
  apolloClient,
  apolloLink,
  createApolloClient,
  recordRecoverableGraphqlWsInterruptionForTelemetry,
  resetRecoverableGraphqlWsInterruptionTelemetryDedupeForTests,
  setApolloClient,
  telemetryDispatchers,
} from 'graphql/data/apollo/client'

describe('graphql/data/apollo/client', () => {
  beforeEach(() => {
    resetRecoverableGraphqlWsInterruptionTelemetryDedupeForTests()
    jest.restoreAllMocks()
  })

  it('should create Apollo client with provided cache and expected defaults', () => {
    const cache = new InMemoryCache()
    const client = createApolloClient(cache)

    expect(client).toBeInstanceOf(ApolloClient<NormalizedCacheObject>)
    expect(client.cache).toBe(cache)
    expect(client.defaultOptions.watchQuery?.fetchPolicy).toBe('cache-and-network')
    expect(client.link).toBe(apolloLink)
  })

  it('should expose a valid ApolloLink instance for runtime wiring', () => {
    expect(apolloLink).toBeInstanceOf(ApolloLink)
  })

  it('should have proxy export forwarding to latest setApolloClient target', () => {
    const first = createApolloClient(new InMemoryCache())
    const second = createApolloClient(new InMemoryCache())

    setApolloClient(first)
    expect(apolloClient.cache).toBe(first.cache)

    setApolloClient(second)
    expect(apolloClient.cache).toBe(second.cache)
  })

  it('should dedupe recoverable interruption telemetry by surface+tag', () => {
    const sendSpy = jest.spyOn(telemetryDispatchers, 'sendAnalyticsEvent')

    recordRecoverableGraphqlWsInterruptionForTelemetry('graphql_ws_subscribe_interrupted', 'apollo')
    recordRecoverableGraphqlWsInterruptionForTelemetry('graphql_ws_subscribe_interrupted', 'apollo')
    recordRecoverableGraphqlWsInterruptionForTelemetry('graphql_ws_subscribe_interrupted', 'global_guard')

    expect(sendSpy).toHaveBeenCalledTimes(2)
    expect(sendSpy).toHaveBeenNthCalledWith(
      1,
      InterfaceEventNameLocal.RecoverableGraphqlWsInterruptionSuppressed,
      {
        telemetryTag: 'graphql_ws_subscribe_interrupted',
        surface: 'apollo',
      },
    )
    expect(sendSpy).toHaveBeenNthCalledWith(
      2,
      InterfaceEventNameLocal.RecoverableGraphqlWsInterruptionSuppressed,
      {
        telemetryTag: 'graphql_ws_subscribe_interrupted',
        surface: 'global_guard',
      },
    )
  })
})

