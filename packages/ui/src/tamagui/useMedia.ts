/**
 * Re-export for `ui/src` barrel consumers. Keeps Jest mocks aligned: stub `ui/src/tamagui/useMedia`
 * instead of `tamagui` when tests need to control media queries (see `apps/web` + `mockMediaSize`).
 */
export { useMedia } from 'tamagui'
