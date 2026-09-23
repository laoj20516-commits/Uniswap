import { PropsWithChildren, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Flex, HeightAnimator, Text } from 'ui/src'
import { RotatableChevron } from 'ui/src/components/icons/RotatableChevron'
import { useTimeout } from 'utilities/src/time/timing'

/** Matches Tokens tab `VariableSizeList` item size for the hidden-section header. */
export const EXPANDO_ROW_HEADER_HEIGHT = 56

type ExpandoRowHeaderProps = {
  title?: string
  numItems: number
  isExpanded: boolean
  toggle: () => void
}

export function ExpandoRowHeader({ title, numItems, isExpanded, toggle }: ExpandoRowHeaderProps) {
  const { t } = useTranslation()
  const titleWithFallback = title ?? t('common.hidden')

  return (
    <Flex
      row
      justifyContent="space-between"
      alignItems="center"
      height={EXPANDO_ROW_HEADER_HEIGHT}
      px="$spacing16"
    >
      <Text variant="subheading2" color="$neutral2">{`${titleWithFallback} (${numItems})`}</Text>
      <Button
        fill={false}
        icon={
          <RotatableChevron
            color="$neutral2"
            animation="200ms"
            direction={isExpanded ? 'up' : 'down'}
          />
        }
        iconPosition="after"
        size="small"
        emphasis="secondary"
        onPress={toggle}
      >
        <Button.Text color="$neutral2">
          {isExpanded ? t('common.hide.button') : t('common.show.button')}
        </Button.Text>
      </Button>
    </Flex>
  )
}

type ExpandoRowProps = PropsWithChildren<ExpandoRowHeaderProps & { enableOverflow?: boolean }>

export function ExpandoRow({
  title,
  numItems,
  isExpanded,
  toggle,
  children,
  enableOverflow = false,
}: ExpandoRowProps) {
  const [allowOverflow, setAllowOverflow] = useState(false)

  // Delay overflow change to prevent UI glitches when expanding/collapsing
  useTimeout(
    () => {
      if (enableOverflow && isExpanded) {
        setAllowOverflow(true)
      }
    },
    enableOverflow && isExpanded ? 300 : undefined,
  )

  useEffect(() => {
    if (!isExpanded) {
      setAllowOverflow(false)
    }
  }, [isExpanded])

  if (numItems === 0) {
    return null
  }

  return (
    <>
      <ExpandoRowHeader title={title} numItems={numItems} isExpanded={isExpanded} toggle={toggle} />
      <HeightAnimator open={isExpanded} overflow={allowOverflow ? 'visible' : 'hidden'}>
        {children}
      </HeightAnimator>
    </>
  )
}
