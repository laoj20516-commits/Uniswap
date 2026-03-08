import { CSSProperties } from 'react'
import { useSporeColors } from 'ui/src/hooks/useSporeColors'

export function useScrollbarStyles(): CSSProperties {
  const colors = useSporeColors()
  const surface3 = colors?.surface3?.val ?? 'transparent'
  return {
    '&::WebkitScrollbar': {
      backgroundColor: 'transparent',
    },
    '&::WebkitScrollbarThumb': {
      backgroundColor: surface3,
      borderRadius: '8px',
    },
    scrollbarWidth: 'thin',
    scrollbarColor: `${surface3} transparent`,
  } as CSSProperties
}
