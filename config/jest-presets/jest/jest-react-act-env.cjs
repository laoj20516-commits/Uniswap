'use strict'

// Earliest Jest `setupFiles` entry: runs before setupFilesAfterEnv and test modules.

// Tamagui Slider registers a 1s `setInterval` when loaded as web client; under Jest jsdom that keeps the process open.
if (typeof process !== 'undefined' && process.env && process.env.TAMAGUI_DISABLE_SLIDER_INTERVAL == null) {
  process.env.TAMAGUI_DISABLE_SLIDER_INTERVAL = '1'
}

// React 18 + react-test-renderer: `isConcurrentActEnvironment` reads global `IS_REACT_ACT_ENVIRONMENT`.
global.IS_REACT_ACT_ENVIRONMENT = true
