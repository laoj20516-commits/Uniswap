/**
 * Resolves the real `@datadog/mobile-react-native` package (same approach as
 * `packages/utilities/src/logger/datadog/Datadog.native.test.ts` + shared `transformIgnorePatterns`).
 *
 * Local observability assertions use the real `localDatadogSink`; we do not `jest.mock` Datadog or the sink.
 */
jest.unmock('@datadog/mobile-react-native')

import React from 'react'
import { Text } from 'react-native'
import { act, render, waitFor } from '@testing-library/react-native'
import { DatadogProviderWrapper } from 'src/features/datadog/DatadogProviderWrapper'
import {
  isLocalDatadogObservabilityMode,
  markLocalDatadogObservabilityFromApp,
} from 'utilities/src/logger/datadog/isLocalDatadog'
import {
  clearLocalDatadog,
  getLocalDatadogSnapshot,
} from 'utilities/src/logger/datadog/localDatadogSink'

const env = process.env as Record<string, string | undefined>

function enableLocalObservability(): void {
  env.REACT_APP_LOCAL_DATADOG = 'true'
  markLocalDatadogObservabilityFromApp(true)
}

function disableLocalObservability(): void {
  delete env.REACT_APP_LOCAL_DATADOG
  delete env.LOCAL_DATADOG
  markLocalDatadogObservabilityFromApp(false)
}

describe('DatadogProviderWrapper', () => {
  beforeEach(() => {
    clearLocalDatadog()
    disableLocalObservability()
  })

  afterEach(() => {
    disableLocalObservability()
    clearLocalDatadog()
  })

  it('should render children in Jest without wrapping DatadogProvider when local observability is off', () => {
    expect(isLocalDatadogObservabilityMode()).toBe(false)
    const { getByText } = render(
      <DatadogProviderWrapper sessionSampleRate={10}>
        <Text>child-mark</Text>
      </DatadogProviderWrapper>,
    )
    expect(getByText('child-mark')).toBeTruthy()
  })

  it('should run local mobile init via useEffect and push a real local_init entry', async () => {
    enableLocalObservability()
    expect(isLocalDatadogObservabilityMode()).toBe(true)

    render(
      <DatadogProviderWrapper sessionSampleRate={12}>
        <Text>local-child</Text>
      </DatadogProviderWrapper>,
    )

    await waitFor(() => {
      expect(getLocalDatadogSnapshot().some((e) => e.type === 'local_init')).toBe(true)
    })

    const inits = getLocalDatadogSnapshot().filter((e) => e.type === 'local_init')
    expect(inits.length).toBeGreaterThanOrEqual(1)
    expect(inits[0]).toMatchObject({
      type: 'local_init',
      appName: 'mobile',
      sessionSampleRate: 12,
    })
    expect(typeof (inits[0] as { userId?: string }).userId).toBe('string')
  })

  it('should expose the local sink bridge after local init', async () => {
    enableLocalObservability()
    render(
      <DatadogProviderWrapper sessionSampleRate={undefined}>
        <Text>bridge-child</Text>
      </DatadogProviderWrapper>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(typeof globalThis.__LOCAL_DATADOG__).toBe('object')
      expect(globalThis.__LOCAL_DATADOG__).toBeDefined()
    })
  })
})
