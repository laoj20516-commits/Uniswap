import { useEffect } from 'react'
import { isBrowserDomAvailable } from 'utilities/src/environment'
import { getLogger } from 'utilities/src/logger/logger'

/**
 * Locks page scroll while a modal is open by fixing `document.body` and preserving `scrollY`
 * (see https://css-tricks.com/prevent-page-scrolling-when-a-modal-is-open/).
 *
 * Progressive enhancement: `AdaptiveWebModal` / `WebBottomSheet` in `packages/ui` set
 * `overscroll-behavior: contain` on the web overlay and scroll surfaces (Chrome 144+ behavior
 * described in the article’s Dec 2025 update). This module still applies the body `position: fixed`
 * pattern for Safari / older engines and predictable scroll restoration with Tamagui portals.
 *
 * **Stacking:** `useUpdateScrollLock` / paired `updateScrollLock` calls use a depth counter so
 * multiple modals can be open without unlocking when an inner modal closes. Scrollbar width
 * compensation is applied only on the first lock and removed on the last release.
 *
 * **Scrollbar gutter:** prefers a tiny off-screen probe to see whether the vertical scrollbar
 * consumes space on the physical **left** or **right**, then maps that to `padding-inline-start`
 * / `padding-inline-end` using the root `direction`. When the probe cannot see a classic gutter
 * (overlay scrollbars / `sbw === 0`), falls back to `rtl` → `padding-inline-start`, else
 * `padding-inline-end`. Cache is invalidated on `resize` / `orientationchange`.
 */

let isInitialized = false
let currentScrollY = 0

/** Nested modal / hook instances: only the first acquire applies body styles; last release clears. */
let lockDepth = 0

type ScrollGutterPaddingProp = 'padding-inline-end' | 'padding-inline-start'

/** Which logical padding longhand was adjusted for scrollbar width (null if delta was 0). */
let scrollGutterPaddingProperty: ScrollGutterPaddingProp | null = null

/** Inline value of {@link scrollGutterPaddingProperty} before first acquire (restored on last release). */
let savedScrollGutterPadding = ''

/** Cached mapping from root `direction` / `writing-mode` + engine probe → padding longhand. */
let scrollGutterPaddingPropertyCache: { key: string; prop: ScrollGutterPaddingProp } | null = null

function invalidateScrollGutterPaddingPropertyCache(): void {
  scrollGutterPaddingPropertyCache = null
}

function getRootDirection(): 'ltr' | 'rtl' {
  const explicit = document.documentElement.getAttribute('dir')
  if (explicit === 'rtl' || explicit === 'ltr') {
    return explicit
  }
  const computed = getComputedStyle(document.documentElement).direction
  return computed === 'rtl' ? 'rtl' : 'ltr'
}

function scrollGutterCacheKey(): string {
  const root = document.documentElement
  const dir = getRootDirection()
  const writingMode = getComputedStyle(root).writingMode || 'horizontal-tb'
  return `${dir}|${writingMode}`
}

/** When overlay scrollbars hide gutter (`sbw === 0`), keep previous direction-based heuristic. */
function scrollGutterPaddingPropertyFallback(): ScrollGutterPaddingProp {
  return getRootDirection() === 'rtl' ? 'padding-inline-start' : 'padding-inline-end'
}

/**
 * Map physical scrollbar side (horizontal-tb) to the logical padding longhand on `body` that
 * pads the **same physical edge** as the gutter.
 */
function physicalSideToPaddingProp(side: 'left' | 'right'): ScrollGutterPaddingProp {
  const dir = getRootDirection()
  if (side === 'right') {
    return dir === 'rtl' ? 'padding-inline-start' : 'padding-inline-end'
  }
  return dir === 'rtl' ? 'padding-inline-end' : 'padding-inline-start'
}

/**
 * Detects which physical edge holds the vertical scrollbar for the current `direction` /
 * `writing-mode`, using a detached scroll container. Returns `null` when no classic gutter is
 * observable (e.g. overlay scrollbars).
 */
function probeVerticalScrollbarPhysicalSide(): 'left' | 'right' | null {
  if (typeof document === 'undefined' || !document.body) {
    return null
  }

  const root = document.documentElement
  const writingMode = getComputedStyle(root).writingMode || 'horizontal-tb'
  if (!writingMode.startsWith('horizontal')) {
    return null
  }

  const outer = document.createElement('div')
  try {
    const dir = getRootDirection()
    outer.setAttribute('dir', dir)
    outer.style.cssText = [
      'position:fixed',
      'left:-9999px',
      'top:0',
      'width:128px',
      'height:96px',
      'overflow-y:scroll',
      'overflow-x:hidden',
      'visibility:hidden',
      'pointer-events:none',
      'box-sizing:content-box',
      `writing-mode:${writingMode}`,
    ].join(';')

    const inner = document.createElement('div')
    inner.style.cssText = 'width:100%;min-height:220px;height:220px'
    outer.appendChild(inner)
    document.body.appendChild(outer)

    const sbw = outer.offsetWidth - outer.clientWidth
    if (sbw <= 0) {
      return null
    }

    const o = outer.getBoundingClientRect()
    const i = inner.getBoundingClientRect()
    const leftGutter = i.left - o.left
    const rightGutter = o.right - i.right

    if (Math.abs(leftGutter - rightGutter) < 1) {
      return null
    }

    return leftGutter > rightGutter ? 'left' : 'right'
  } finally {
    outer.remove()
  }
}

function getScrollGutterPaddingProperty(): ScrollGutterPaddingProp {
  const key = scrollGutterCacheKey()
  if (scrollGutterPaddingPropertyCache?.key === key) {
    return scrollGutterPaddingPropertyCache.prop
  }

  const probed = probeVerticalScrollbarPhysicalSide()
  const prop =
    probed != null ? physicalSideToPaddingProp(probed) : scrollGutterPaddingPropertyFallback()

  scrollGutterPaddingPropertyCache = { key, prop }
  return prop
}

function getScrollbarWidth(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return 0
  }
  return Math.max(0, window.innerWidth - document.documentElement.clientWidth)
}

function applyBodyLock(): void {
  const body = document.body
  const scrollY = window.scrollY
  currentScrollY = scrollY

  scrollGutterPaddingProperty = null
  savedScrollGutterPadding = ''

  const delta = getScrollbarWidth()
  if (delta > 0) {
    const prop = getScrollGutterPaddingProperty()
    scrollGutterPaddingProperty = prop
    savedScrollGutterPadding = body.style.getPropertyValue(prop)
    const computed = getComputedStyle(body).getPropertyValue(prop)
    const basePx = Number.parseFloat(computed) || 0
    body.style.setProperty(prop, `${basePx + delta}px`)
  }

  body.style.position = 'fixed'
  body.style.top = `-${scrollY}px`
}

function scrollWindowToY(targetY: number): void {
  try {
    window.scrollTo(0, targetY)
  } catch {
    // jsdom throws "Not implemented: window.scrollTo" — still restore scroll position for tests.
    document.documentElement.scrollTop = targetY
    document.body.scrollTop = targetY
  }
}

function removeBodyLock(): void {
  const body = document.body
  const scrollY = body.style.top
  body.style.position = ''
  body.style.top = ''
  if (scrollGutterPaddingProperty) {
    if (savedScrollGutterPadding === '') {
      body.style.removeProperty(scrollGutterPaddingProperty)
    } else {
      body.style.setProperty(scrollGutterPaddingProperty, savedScrollGutterPadding)
    }
    scrollGutterPaddingProperty = null
    savedScrollGutterPadding = ''
  }
  const parsedTop = Number.parseInt(scrollY, 10)
  // Fallback to the latest observed scroll position when inline top is unavailable.
  const targetScrollY = Number.isNaN(parsedTop) ? currentScrollY : parsedTop * -1
  scrollWindowToY(targetScrollY)
  currentScrollY = targetScrollY
}

function acquireScrollLock(): void {
  if (!isInitialized) {
    getLogger().error(
      new Error('Invalid call to `acquireScrollLock` before calling `initializeScrollWatcher`'),
      {
        tags: { file: 'ScrollLock.web.tsx', function: 'acquireScrollLock' },
      },
    )
    return
  }

  if (lockDepth === 0) {
    applyBodyLock()
  }
  lockDepth += 1
}

function releaseScrollLock(): void {
  if (!isInitialized) {
    getLogger().error(
      new Error('Invalid call to `releaseScrollLock` before calling `initializeScrollWatcher`'),
      {
        tags: { file: 'ScrollLock.web.tsx', function: 'releaseScrollLock' },
      },
    )
    return
  }

  if (lockDepth === 0) {
    return
  }

  lockDepth -= 1
  if (lockDepth > 0) {
    return
  }

  removeBodyLock()
}

export function initializeScrollWatcher(): void {
  if (isInitialized) {
    getLogger().error(
      new Error(
        '`ScrollWatcher` already initialized. You should only call `initializeScrollWatcher` once.',
      ),
      {
        tags: { file: 'ScrollLock.web.tsx', function: 'initializeScrollWatcher' },
      },
    )
    return
  }
  window.addEventListener('scroll', () => (currentScrollY = window.scrollY))
  window.addEventListener('resize', invalidateScrollGutterPaddingPropertyCache)
  window.addEventListener('orientationchange', invalidateScrollGutterPaddingPropertyCache)
  isInitialized = true
}

/**
 * Imperative API: `true` acquires one lock level, `false` releases one level.
 * Prefer {@link useUpdateScrollLock} in React so depth stays balanced per mounted modal.
 */
export function updateScrollLock({ isModalOpen }: { isModalOpen: boolean }): void {
  if (isModalOpen) {
    acquireScrollLock()
  } else {
    releaseScrollLock()
  }
}

export function useUpdateScrollLock({ isModalOpen }: { isModalOpen: boolean }): void {
  useEffect(() => {
    if (!isModalOpen) {
      return undefined
    }
    acquireScrollLock()
    return (): void => {
      releaseScrollLock()
    }
  }, [isModalOpen])
}

/**
 * Resets internal lock depth and clears body scroll-lock styles. **Unit tests only** — do not use
 * in production; prefer effect cleanups so nested modals release in stack order.
 */
export function resetScrollLockForTests(): void {
  if (isBrowserDomAvailable()) {
    const body = document.body
    body.style.position = ''
    body.style.top = ''
    if (scrollGutterPaddingProperty) {
      if (savedScrollGutterPadding === '') {
        body.style.removeProperty(scrollGutterPaddingProperty)
      } else {
        body.style.setProperty(scrollGutterPaddingProperty, savedScrollGutterPadding)
      }
    }
  }
  lockDepth = 0
  scrollGutterPaddingProperty = null
  savedScrollGutterPadding = ''
  invalidateScrollGutterPaddingPropertyCache()
}
