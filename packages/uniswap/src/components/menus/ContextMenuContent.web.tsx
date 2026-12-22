import { Flex } from 'ui/src'
import {
  MenuContentItems,
  type MenuContentProps,
} from 'uniswap/src/components/menus/ContextMenuContentShared'

export type { MenuContentProps } from 'uniswap/src/components/menus/ContextMenuContentShared'

/**
 * Web dropdown panel: wraps rows in a div that suppresses the browser context menu on the panel.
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
    <Flex asChild {...shellProps}>
      {/* eslint-disable-next-line react/forbid-elements */}
      <div
        onContextMenu={(e) => {
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <MenuContentItems
          variant="small"
          items={items}
          handleCloseMenu={handleCloseMenu}
          closeDelayOffsetMs={closeDelayOffsetMs}
          itemHeight={itemHeight}
          itemIconSize={itemIconSize}
          onPressAny={onPressAny}
        />
      </div>
    </Flex>
  )
}
