/**
 * Opt-in for `packages/ui/jest.config.cjs` (jest-expo + `@tamagui/core/native-test` only).
 * Web/jsdom tests (`jest.config.web.cjs`) must keep real Tamagui animations for painted
 * overlay scrims, tooltip motion, etc.
 */
process.env.UI_JEST_USE_NOOP_TAMAGUI_ANIMATIONS = '1'
