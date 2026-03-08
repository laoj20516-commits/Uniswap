import { useState } from 'react'
import { PlainImageProps, UniversalImageResizeMode } from 'ui/src/components/UniversalImage/types'
import { Flex } from 'ui/src/components/layout/Flex'
import { isTestEnv } from 'utilities/src/environment/env'
import { logger } from 'utilities/src/logger/logger'

export function PlainImage({ uri, size, fallback, resizeMode, style, testID, onLoad }: PlainImageProps): JSX.Element {
  const [hasError, setHasError] = useState(false)

  // TODO cover all cases better
  const objectFit =
    resizeMode === UniversalImageResizeMode.Contain || resizeMode === UniversalImageResizeMode.Cover
      ? resizeMode
      : 'contain'

  const imgElement = (
    <img
      height={size.height}
      src={uri}
      style={{ objectFit, aspectRatio: size.aspectRatio, ...style }}
      width={size.width}
      onError={(e) => {
        // 调试日志：记录图片加载失败
        if (process.env.NODE_ENV === 'development' && uri) {
          const target = e.target as HTMLImageElement
          logger.warn('PlainImage', 'PlainImage', 'Image load failed', {
            uri,
            src: target?.src,
            currentSrc: target?.currentSrc,
            naturalWidth: target?.naturalWidth,
            naturalHeight: target?.naturalHeight,
            complete: target?.complete,
            error: e,
            testID,
          })
        }
        setHasError(true)
      }}
      onLoad={() => {
        // 调试日志：记录图片加载成功
        if (process.env.NODE_ENV === 'development' && uri) {
          logger.debug('PlainImage', 'PlainImage', 'Image loaded successfully', {
            uri,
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
