import { useEffect, useMemo, useState } from 'react'
import { PlainImageProps, UniversalImageResizeMode } from 'ui/src/components/UniversalImage/types'
import { Flex } from 'ui/src/components/layout/Flex'
import { isTestEnv } from 'utilities/src/environment/env'
import { httpsToLocalWebMirrorPath } from 'utilities/src/format/webMirrorPath'
import { getLogger } from 'utilities/src/logger/logger'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv'

export function resizeModeToObjectFit(
  resizeMode?: UniversalImageResizeMode,
): 'contain' | 'cover' | 'fill' | 'scale-down' {
  switch (resizeMode) {
    case UniversalImageResizeMode.Cover:
      return 'cover'
    case UniversalImageResizeMode.Stretch:
      return 'fill'
    case UniversalImageResizeMode.Center:
      return 'scale-down'
    case UniversalImageResizeMode.Contain:
    default:
      return 'contain'
  }
}

/**
 * CRA dev 仅提供 HTTP；若上游把静态资源写成 `https://127.0.0.1:3000/web/...`，浏览器会按 HTTPS 连 dev server → ERR_SSL_PROTOCOL_ERROR。
 * 改为同源相对路径，随当前页使用 http。
 */
function coerceDevLoopbackHttpsToPath(url: string): string {
  if (process.env.NODE_ENV !== 'development' || !url.startsWith('https://')) {
    return url
  }
  try {
    const u = new URL(url)
    if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') {
      return url
    }
    if (u.port !== '3000') {
      return url
    }
    return `${u.pathname}${u.search}`
  } catch {
    return url
  }
}

function expandCandidatesWithLocalMirrors(urls: string[]): string[] {
  if (!isLocalTokenLogosPreferred()) {
    return urls
  }
  const out: string[] = []
  for (const raw of urls) {
    if (!raw) {
      continue
    }
    const coerced = coerceDevLoopbackHttpsToPath(raw)
    const mirror = httpsToLocalWebMirrorPath(coerced)
    if (mirror && mirror !== coerced) {
      out.push(mirror)
    }
    out.push(coerced)
  }
  return out
}

export function PlainImage({
  uri,
  fallbackSrcs = [],
  size,
  fallback,
  resizeMode,
  style,
  testID,
  onLoad,
}: PlainImageProps): JSX.Element {
  const candidates = useMemo(() => {
    const list = [uri, ...fallbackSrcs]
      .filter(Boolean)
      .map((u) => coerceDevLoopbackHttpsToPath(u as string))
    return [...new Set(expandCandidatesWithLocalMirrors(list))]
  }, [uri, fallbackSrcs])

  const [srcIndex, setSrcIndex] = useState(0)
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    setSrcIndex(0)
    setHasError(false)
  }, [uri, fallbackSrcs])

  const currentSrc = candidates[srcIndex] ?? uri

  const objectFit = resizeModeToObjectFit(resizeMode)

  const imgElement = (
    <img
      key={`${currentSrc}-${srcIndex}`}
      height={size.height}
      src={currentSrc}
      style={{ objectFit, aspectRatio: size.aspectRatio, ...style }}
      width={size.width}
      onError={(e) => {
        if (process.env.NODE_ENV === 'development' && currentSrc) {
          const target = e.target as HTMLImageElement
          getLogger().debug('PlainImage', 'PlainImage', 'Image load failed', {
            uri: currentSrc,
            src: target?.src,
            currentSrc: target?.currentSrc,
            naturalWidth: target?.naturalWidth,
            naturalHeight: target?.naturalHeight,
            complete: target?.complete,
            error: e,
            testID,
            candidateIndex: srcIndex,
            candidateCount: candidates.length,
          })
        }
        if (srcIndex < candidates.length - 1) {
          setSrcIndex((i) => i + 1)
        } else {
          setHasError(true)
        }
      }}
      onLoad={() => {
        if (process.env.NODE_ENV === 'development' && currentSrc) {
          getLogger().debug('PlainImage', 'PlainImage', 'Image loaded successfully', {
            uri: currentSrc,
            testID,
          })
        }
        onLoad?.()
      }}
    />
  )

  if (hasError && fallback && !isTestEnv()) {
    return fallback
  }

  // TODO(MOB-3485): remove test run special casing
  if (isTestEnv()) {
    return <Flex testID={testID}>{imgElement}</Flex>
  } else {
    return imgElement
  }
}
