import { forwardRef, type ComponentPropsWithoutRef } from 'react'
import styledLib from 'lib/styled-components'

const MenuItemFrame = styledLib.div`
  display: grid;
  grid-template-columns: auto minmax(auto, 1fr) auto minmax(0, 72px);
  gap: 16px;
  padding: 4px 20px;
  height: 60px;
  align-items: center;
  cursor: pointer;
  &:hover {
    background-color: ${({ theme }) => theme.surface1Hovered};
  }
`

type MenuItemProps = ComponentPropsWithoutRef<'div'> & {
  dim?: boolean
  disabled?: boolean
  selected?: boolean
}

export const MenuItem = forwardRef<HTMLDivElement, MenuItemProps>(function MenuItem(
  { dim, disabled, selected, style, ...rest },
  ref,
) {
  const muted = Boolean(dim || disabled || selected)
  return (
    <MenuItemFrame
      ref={ref}
      style={{
        ...style,
        opacity: muted ? 0.4 : 1,
        cursor: disabled ? 'default' : 'pointer',
        pointerEvents: disabled ? 'none' : undefined,
      }}
      {...rest}
    />
  )
})

export const SearchInput = styledLib.input`
  padding: 16px;
  padding-left: 40px;
  height: 40px;
  align-items: center;
  width: 100%;
  white-space: nowrap;
  background-color: ${({ theme }) => theme.surface2};
  border: none;
  outline: none;
  border-radius: 12px;
  color: ${({ theme }) => theme.neutral1};
  border-style: solid;
  border: 1px solid ${({ theme }) => theme.surface3};
  -webkit-appearance: none;
  font-weight: 485;

  font-size: 16px;

  ::placeholder {
    color: ${({ theme }) => theme.neutral3};
    font-size: 16px;
  }
  transition: border 100ms;
  :focus {
    border: 1px solid ${({ theme }) => theme.surface3};
    background-color: ${({ theme }) => theme.surface2};
    outline: none;
  }
`
