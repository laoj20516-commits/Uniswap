import type { AmplitudeCachedEvent } from '../plugins/e2eHarnessTasks'

/**
 * In-browser harness state for intercept handlers. Intercept callbacks must not invoke
 * `cy.*` commands (see Cypress "returning promise and commands" error).
 */
const graphqlFixtures = new Map<string, string>()
const amplitudeEvents: AmplitudeCachedEvent[] = []

export function resetGraphqlFixtures(): void {
  graphqlFixtures.clear()
}

export function registerGraphqlFixture(operationName: string, fixturePath: string): void {
  graphqlFixtures.set(operationName, fixturePath)
}

export function resolveGraphqlFixture(operationName: string | undefined): string | null {
  if (!operationName) {
    return null
  }
  return graphqlFixtures.get(operationName) ?? null
}

export function resetAmplitudeEvents(): void {
  amplitudeEvents.length = 0
}

export function appendAmplitudeEvents(events: AmplitudeCachedEvent[]): void {
  if (Array.isArray(events)) {
    amplitudeEvents.push(...events)
  }
}

export function tryConsumeAmplitudeEvent(arg: {
  eventName: string
  requiredProperties?: string[]
}): AmplitudeCachedEvent | null {
  const { eventName, requiredProperties } = arg
  const idx = amplitudeEvents.findIndex((event) => {
    if (event.event_type !== eventName) {
      return false
    }
    if (requiredProperties?.length) {
      return requiredProperties.every((prop) => event.event_properties?.[prop])
    }
    return true
  })
  if (idx === -1) {
    return null
  }
  const event = amplitudeEvents[idx]!
  amplitudeEvents.splice(0, idx + 1)
  return event
}
