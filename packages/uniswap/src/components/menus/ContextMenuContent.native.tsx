import { Flex } from 'ui/src'
import {
  MenuContentItems,
  type MenuContentProps,
} from 'uniswap/src/components/menus/ContextMenuContentShared'

export type { MenuContentProps } from 'uniswap/src/components/menus/ContextMenuContentShared'

/**
 * Native dropdown panel (floating context menu shell uses Flex only — no DOM div).
 */
export function MenuContent({
  items,
  handleCloseMenu,
  onPressAny,
  closeDelayOffsetMs,
  minWidth = 200,
  width,
  itemHeight,
  itemIconSize,
}: MenuContentProps): JSX.Element {
  const shellProps = {
    flexDirection: 'column' as const,
    gap: '$spacing4' as const,
    p: '$spacing8' as const,
    backgroundColor: '$surface1' as const,
    borderRadius: '$rounded20' as const,
    borderWidth: '$spacing1' as const,
    borderColor: '$surface3' as const,
    minWidth,
    ...(width !== undefined ? { width } : {}),
  }

  return (
    <Flex {...shellProps}>
      <MenuContentItems
        variant="medium"
        items={items}
        handleCloseMenu={handleCloseMenu}
        closeDelayOffsetMs={closeDelayOffsetMs}
        itemHeight={itemHeight}
        itemIconSize={itemIconSize}
        onPressAny={onPressAny}
      />
    </Flex>
  )
}
