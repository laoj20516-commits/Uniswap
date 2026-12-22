import { useEffect, useMemo, useState } from 'react'
import { Image } from 'react-native'
import { PlainImageProps } from 'ui/src/components/UniversalImage/types'

import { isTestEnv } from 'utilities/src/environment/env'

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

  if (hasError && fallback && !isTestEnv()) {
    return fallback
  }

  return (
    <Image
      key={`${currentSrc}-${srcIndex}`}
      height={size.height}
      resizeMode={resizeMode}
      source={{ uri: currentSrc }}
      style={{ aspectRatio: size.aspectRatio, flex: size.aspectRatio ? 1 : undefined, ...style }}
      testID={testID}
      width={size.width}
      onError={() => {
        if (srcIndex < candidates.length - 1) {
          setSrcIndex((i) => i + 1)
        } else {
          setHasError(true)
        }
      }}
      onLoad={onLoad}
    />
  )
}
