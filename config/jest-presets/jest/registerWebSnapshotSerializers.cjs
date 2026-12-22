'use strict'

// 由 apps/web（含 `src/setupTests.core`、functions Jest、`.storybook/test-runner-jest.config.cjs`）、apps/extension、
// apps/mobile 的 **包级** `jest.config.cjs` / `jest.config.node.cjs`（非 `ios/`、`android/`、`.storybook/`、`.maestro/` 子目录）、
// packages/ui / uniswap / wallet / utilities / eslint-config 等在 setupFilesAfterEnv 中 require。
// - `apps/mobile/ios`、`android`：Xcode/Gradle 宿主，无 Jest 入口。
// - `apps/mobile/.storybook`：SB RN 在设备/模拟器内；无 `@storybook/test-runner` 的 Jest 配置（与 web 不同）。
// - `apps/mobile/.maestro`：YAML 端到端，非 Jest。
// Cypress E2E 无 Jest：不注册；见 `apps/web/cypress/support/setupTests.ts` 说明。
//
// Jest 按 **后注册先匹配** 选择 serializer：`tamaguiWebDom` 在前一步归一化 useId / RNW class / border 拼写，
// 再落到 `touchableArea` 仅处理仍含 `is_TouchableArea`+`style` 的 Moti transform 剥离（MOB-2826）。
//
// 历史文件名：`registerTouchableAreaSnapshotSerializer.cjs`（现为薄转发，避免外部 fork 断链）。
const { touchableAreaSnapshotSerializer } = require('./touchableAreaSnapshotSerializer.cjs')
const { tamaguiWebDomSnapshotSerializer } = require('./tamaguiWebDomSnapshotSerializer.cjs')

expect.addSnapshotSerializer(touchableAreaSnapshotSerializer)
expect.addSnapshotSerializer(tamaguiWebDomSnapshotSerializer)
