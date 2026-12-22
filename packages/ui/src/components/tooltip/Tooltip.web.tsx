import type { Ref } from 'react'
import {
  Tooltip as TamaguiTooltip,
  styled,
  withStaticProperties,
  type TamaguiElement,
} from 'tamagui'
import { TooltipContentProps } from 'ui/src/components/tooltip/Tooltip'
import { sporeShadowLight } from 'ui/src/theme/sporeShadowTokens'

export type { TooltipProps } from 'tamagui'

const ANIMATION_OFFSET = 4

const StyledContent = styled(TamaguiTooltip.Content)
const HigherOrderStyledContent = StyledContent.styleable<TooltipContentProps>(
  (props: TooltipContentProps, ref: Ref<TamaguiElement>) => {
    const { animationDirection = 'top', ...rest } = props

    const animationStyles: {
      opacity: 0
      y?: number
      x?: number
    } = {
      opacity: 0,
    }

    switch (animationDirection) {
      case 'left':
        animationStyles.x = ANIMATION_OFFSET
        break
      case 'right':
        animationStyles.x = -ANIMATION_OFFSET
        break
      case 'top':
        animationStyles.y = ANIMATION_OFFSET
        break
      case 'bottom':
        animationStyles.y = -ANIMATION_OFFSET
        break
    }

    return (
      <StyledContent
        ref={ref}
        {...rest}
        enterStyle={animationStyles}
        exitStyle={animationStyles}
      />
    )
  },
)

const Content = styled(HigherOrderStyledContent, {
  animation: 'simple',
  gap: '$spacing8',
  alignItems: 'center',
  backgroundColor: '$surface1',
  borderRadius: '$rounded12',
  justifyContent: 'center',
  maxWidth: 350,
  px: '$spacing12',
  py: '$spacing12',
  borderWidth: 1,
  borderColor: '$surface3',
  '$theme-dark': {
    boxShadow: 'none',
  },
  '$theme-light': {
    boxShadow: sporeShadowLight.medium.web,
  },
})

const Arrow = styled(TamaguiTooltip.Arrow, {
  '$theme-dark': {
    borderWidth: 1,
    borderColor: '$surface2',
  },
  '$theme-light': {
    boxShadow: sporeShadowLight.short.web,
  },
})

const TooltipRoot = styled(TamaguiTooltip, {
  offset: {
    mainAxis: 16,
  },
  delay: { close: 500, open: 0 },
  restMs: 200,
})

export const Tooltip = withStaticProperties(TooltipRoot, {
  Trigger: TamaguiTooltip.Trigger,
  Content,
  Arrow,
})
