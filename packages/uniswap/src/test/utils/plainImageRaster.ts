import type { ReactTestInstance } from 'react-test-renderer'

type HostWithDom = ReactTestInstance & {
  _fiber?: { stateNode?: Element | null }
  stateNode?: Element | null
}

function hostDomElement(host: ReactTestInstance): Element | null {
  const candidate = host as HostWithDom
  const stateNode = candidate._fiber?.stateNode ?? candidate.stateNode
  if (stateNode && typeof stateNode.querySelector === 'function') {
    return stateNode
  }
  return null
}

function findImgInstance(host: ReactTestInstance): ReactTestInstance | null {
  if (host.type === 'img') {
    return host
  }
  for (const child of host.children ?? []) {
    if (typeof child !== 'object' || child === null) {
      continue
    }
    const match = findImgInstance(child as ReactTestInstance)
    if (match) {
      return match
    }
  }
  return null
}

/**
 * Read raster `src` inside a PlainImage.web host (`testID` on outer {@link View}).
 *
 * @see ui/src/components/UniversalImage/internal/PlainImage.web.tsx
 * @see ui/src/components/UniversalImage/internal/PlainImage.web.test.tsx
 */
export function getPlainImageSrcFromHost(host: ReactTestInstance): string | undefined {
  const domHost = hostDomElement(host)
  if (domHost) {
    return domHost.querySelector('img')?.getAttribute('src') ?? undefined
  }

  const img = findImgInstance(host)
  const src = img?.props?.src
  return typeof src === 'string' ? src : undefined
}
