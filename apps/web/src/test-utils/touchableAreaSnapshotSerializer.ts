/**
 * 重新导出共享 Jest 快照序列化器（MOB-2826），实现见 `config/jest-presets/jest/touchableAreaSnapshotSerializer.cjs`。
 * 类型使用 `pretty-format` 官方 {@link NewPlugin}（与 `jest.SnapshotSerializerPlugin` 一致）。
 */
import type { NewPlugin } from 'pretty-format/build/types'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- 共享 CJS，避免各 app 重复实现
const impl = require('../../../../config/jest-presets/jest/touchableAreaSnapshotSerializer.cjs') as {
  normalizeTouchableAreaSnapshotString: (snapshot: string) => string
  touchableAreaSnapshotSerializer: NewPlugin
}

export const normalizeTouchableAreaSnapshotString = impl.normalizeTouchableAreaSnapshotString

export const touchableAreaSnapshotSerializer: NewPlugin = impl.touchableAreaSnapshotSerializer
