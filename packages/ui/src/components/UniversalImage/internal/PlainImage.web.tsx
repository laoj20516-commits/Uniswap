import { useEffect, useMemo, useState } from 'react'
import { PlainImageProps, UniversalImageResizeMode } from 'ui/src/components/UniversalImage/types'
import { Flex } from 'ui/src/components/layout/Flex'
import { isTestEnv } from 'utilities/src/environment/env'
import { getLogger } from 'utilities/src/logger/logger'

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
    const list = [uri, ...fallbackSrcs].filter(Boolean)
    return [...new Set(list)]
  }, [uri, fallbackSrcs])

  const [srcIndex, setSrcIndex] = useState(0)
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    setSrcIndex(0)
    setHasError(false)
  }, [uri, fallbackSrcs])

  const currentSrc = candidates[srcIndex] ?? uri

  // TODO cover all cases better
  const objectFit =
    resizeMode === UniversalImageResizeMode.Contain || resizeMode === UniversalImageResizeMode.Cover
      ? resizeMode
      : 'contain'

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
          getLogger().warn('PlainImage', 'PlainImage', 'Image load failed', {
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

  if (hasError && fallback) {
    return fallback
  }

  // TODO(MOB-3485): remove test run special casing
  if (isTestEnv()) {
    return <Flex testID={testID}>{imgElement}</Flex>
  } else {
    return imgElement
  }
}
