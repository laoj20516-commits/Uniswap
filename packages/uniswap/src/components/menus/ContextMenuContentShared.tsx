import { Fragment } from 'react'
import {
  DropdownMenuSheetItem,
  DropdownMenuSheetItemProps,
  type IconProps,
  Separator,
} from 'ui/src'
import { MenuOptionItem } from 'uniswap/src/components/menus/ContextMenuV2'
import { getLogger } from 'utilities/src/logger/logger'

export type MenuContentProps = {
  items: MenuOptionItem[]
  handleCloseMenu?: DropdownMenuSheetItemProps['handleCloseMenu']
  /** Called after each item's `onPress` succeeds (not called if `onPress` throws). */
  onPressAny?: (e: { name: string; index: number; indexPath: number[] }) => void
  /**
   * Added to every item's `closeDelay` so the parent can wait for an exit animation
   * (e.g. native context menu fade-out) before running `handleCloseMenu`.
   */
  closeDelayOffsetMs?: number
  /** Default 200. */
  minWidth?: number
  /** When set, fixes menu width (e.g. native floating context menu). */
  width?: number
  /** Fixed row height for native-style menus; omit on web for compact rows. */
  itemHeight?: number
  /** Row icon size; default `$icon.16` (native floating menu often uses `$icon.24`). */
  itemIconSize?: IconProps['size']
}

function createItemPressHandler(
  label: string,
  index: number,
  onPressItem: () => void,
  onPressAny: MenuContentProps['onPressAny'],
): () => void {
  return (): void => {
    try {
      onPressItem()
      onPressAny?.({ name: label, index, indexPath: [index] })
    } catch (error) {
      getLogger().error(error, {
        tags: { file: 'ContextMenuContentShared.tsx', function: 'MenuContentItems' },
      })
    }
  }
}

type MenuContentItemsProps = Pick<
  MenuContentProps,
  | 'items'
  | 'handleCloseMenu'
  | 'onPressAny'
  | 'closeDelayOffsetMs'
  | 'itemHeight'
  | 'itemIconSize'
> & {
  variant: 'small' | 'medium'
}

export function MenuContentItems({
  items,
  handleCloseMenu,
  onPressAny,
  closeDelayOffsetMs = 0,
  itemHeight,
  itemIconSize,
  variant,
}: MenuContentItemsProps): JSX.Element {
  return (
    <>
      {items.map(
        (
          { label, onPress, Icon, showDivider, disabled, iconColor, textColor, closeDelay },
          index,
        ) => (
          <Fragment key={index}>
            {showDivider && <Separator my="$spacing6" />}
            <DropdownMenuSheetItem
              variant={variant}
              label={label}
              textColor={textColor}
              icon={
                Icon && (
                  <Icon size={itemIconSize ?? '$icon.16'} color={iconColor ?? '$neutral2'} />
                )
              }
              height={itemHeight}
              disabled={disabled}
              closeDelay={(closeDelay ?? 0) + closeDelayOffsetMs}
              handleCloseMenu={handleCloseMenu}
              onPress={createItemPressHandler(label, index, onPress, onPressAny)}
            />
          </Fragment>
        ),
      )}
    </>
  )
}
