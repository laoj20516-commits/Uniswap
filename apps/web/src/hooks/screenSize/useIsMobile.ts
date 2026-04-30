import { useMedia } from 'ui/src/tamagui/useMedia'

export function useIsMobile(): boolean {
  const media = useMedia()
  return media.md
}
