export interface AmplitudeCachedEvent {
  event_type: string
  event_properties?: Record<string, unknown>
}

/**
 * Node-side E2E harness state (Cypress migration: cy.env is read-only; mutable intercept state uses tasks).
 * @see https://on.cypress.io/cypress-env-migration
 */
export function registerE2eHarnessTasks(on: Cypress.PluginEvents): void {
  const amplitude: AmplitudeCachedEvent[] = []
  const graphql = new Map<string, string>()

  on('task', {
    e2eHarnessResetAmplitude() {
      amplitude.length = 0
      return null
    },
    e2eHarnessAppendAmplitudeEvents(events: AmplitudeCachedEvent[]) {
      if (Array.isArray(events)) {
        amplitude.push(...events)
      }
      return null
    },
    e2eHarnessTryConsumeAmplitude(arg: {
      eventName: string
      requiredProperties?: string[]
    }): { event: AmplitudeCachedEvent | null } {
      const { eventName, requiredProperties } = arg
      const idx = amplitude.findIndex((event) => {
        if (event.event_type !== eventName) {
          return false
        }
        if (requiredProperties?.length) {
          return requiredProperties.every((prop) => event.event_properties?.[prop])
        }
        return true
      })
      if (idx === -1) {
        return { event: null }
      }
      const event = amplitude[idx]!
      amplitude.splice(0, idx + 1)
      return { event }
    },
    e2eHarnessResetGraphql() {
      graphql.clear()
      return null
    },
    e2eHarnessGraphqlRegister(arg: { operationName: string; fixturePath: string }) {
      graphql.set(arg.operationName, arg.fixturePath)
      return null
    },
    e2eHarnessGraphqlResolve(operationName: string | undefined): string | null {
      if (!operationName) {
        return null
      }
      return graphql.get(operationName) ?? null
    },
  })
}
