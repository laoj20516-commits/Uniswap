/**
 * Jest/jsdom: invokes {@link IntersectionObserverCallback} synchronously from {@link IntersectionObserver.observe}
 * with one intersecting entry — aligns lazy-in-view PDP behavior with browsers without relying on `unknown` casts at call sites.
 *
 * Spec: {@link https://www.w3.org/TR/intersection-observer/#intersectionobserver-interface}
 */
export class IntersectingOnObserveIntersectionObserver implements IntersectionObserver {
  readonly root: Element | Document | null
  readonly rootMargin: string
  readonly thresholds: ReadonlyArray<number>

  private readonly callback: IntersectionObserverCallback

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback
    this.root = options?.root ?? null
    this.rootMargin = options?.rootMargin ?? ''
    const th = options?.threshold
    if (th === undefined) {
      this.thresholds = Object.freeze([0])
    } else if (typeof th === 'number') {
      this.thresholds = Object.freeze([th])
    } else {
      this.thresholds = Object.freeze([...th])
    }
  }

  observe(target: Element): void {
    const boundingClientRect = target.getBoundingClientRect()
    const entry: IntersectionObserverEntry = {
      boundingClientRect,
      intersectionRatio: 1,
      intersectionRect: boundingClientRect,
      isIntersecting: true,
      rootBounds: null,
      target,
      time:
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : (Date.now() as DOMHighResTimeStamp),
    }
    this.callback([entry], this)
  }

  unobserve(_target: Element): void {}

  disconnect(): void {}

  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
}

/** DOM typings treat `IntersectionObserver` as a nominal constructor; bridge only at the global assignment site. */
export function installIntersectingIntersectionObserver(): typeof IntersectionObserver {
  const previous = globalThis.IntersectionObserver
  globalThis.IntersectionObserver =
    IntersectingOnObserveIntersectionObserver as typeof IntersectionObserver
  return previous
}

export function restoreIntersectionObserver(previous: typeof IntersectionObserver): void {
  globalThis.IntersectionObserver = previous
}
