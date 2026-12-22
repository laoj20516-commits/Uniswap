/**
 * Typed `MediaQueryList` / `window.matchMedia` doubles for Jest (inventory category **C**).
 * Callers should not use `as unknown as MediaQueryList`.
 *
 * @module test-utils/matchMediaTestDoubles
 */

type MatchMediaListener = (event: MediaQueryListEvent) => void

export type CreateMockMediaQueryListOptions = {
  matches?: boolean
  media?: string
  /** When set, used for add/removeEventListener (and legacy add/removeListener). */
  addEventListener?: MediaQueryList['addEventListener']
  removeEventListener?: MediaQueryList['removeEventListener']
  addListener?: MediaQueryList['addListener']
  removeListener?: MediaQueryList['removeListener']
  dispatchEvent?: MediaQueryList['dispatchEvent']
  onchange?: MediaQueryList['onchange']
}

/**
 * Full `MediaQueryList` shell. Prefer this over partial objects + `as unknown as MediaQueryList`.
 */
export function createMockMediaQueryList(
  options: CreateMockMediaQueryListOptions = {},
): MediaQueryList {
  const addEventListener =
    options.addEventListener ?? (jest.fn() as MediaQueryList['addEventListener'])
  const removeEventListener =
    options.removeEventListener ?? (jest.fn() as MediaQueryList['removeEventListener'])
  const addListener = options.addListener ?? (jest.fn() as MediaQueryList['addListener'])
  const removeListener =
    options.removeListener ?? (jest.fn() as MediaQueryList['removeListener'])
  const dispatchEvent =
    options.dispatchEvent ?? (jest.fn(() => true) as MediaQueryList['dispatchEvent'])

  return {
    matches: options.matches ?? false,
    media: options.media ?? '',
    onchange: options.onchange ?? null,
    addEventListener,
    removeEventListener,
    addListener,
    removeListener,
    dispatchEvent,
  }
}

/**
 * Install `window.matchMedia` that returns a live list (listeners notified via `setMatches`).
 */
export function installMatchMediaMock(initialMatches: boolean): {
  setMatches: (matches: boolean) => void
  restore: () => void
} {
  const listeners = new Set<MatchMediaListener>()
  let matches = initialMatches
  const original = window.matchMedia

  window.matchMedia = jest.fn().mockImplementation((query: string) => {
    return createMockMediaQueryList({
      matches,
      media: query,
      addEventListener: ((_type: string, listener: EventListener) => {
        listeners.add(listener as MatchMediaListener)
      }) as MediaQueryList['addEventListener'],
      removeEventListener: ((_type: string, listener: EventListener) => {
        listeners.delete(listener as MatchMediaListener)
      }) as MediaQueryList['removeEventListener'],
      addListener: ((listener: MatchMediaListener) => {
        listeners.add(listener)
      }) as MediaQueryList['addListener'],
      removeListener: ((listener: MatchMediaListener) => {
        listeners.delete(listener)
      }) as MediaQueryList['removeListener'],
      dispatchEvent: (() => true) as MediaQueryList['dispatchEvent'],
    })
  })

  return {
    setMatches: (next: boolean) => {
      matches = next
      const event = { matches: next } as MediaQueryListEvent
      listeners.forEach((listener) => listener(event))
    },
    restore: () => {
      window.matchMedia = original
    },
  }
}

/**
 * Stub `window.matchMedia` so queries containing `queryIncludes` get `matches`.
 */
export function installMatchMediaQueryIncludesMock(
  queryIncludes: string,
  matchesWhenIncluded: boolean,
): () => void {
  const original = window.matchMedia
  window.matchMedia = jest.fn().mockImplementation((query: string) => {
    const included = query.includes(queryIncludes)
    return createMockMediaQueryList({
      matches: included ? matchesWhenIncluded : false,
      media: query,
    })
  })
  return () => {
    window.matchMedia = original
  }
}
