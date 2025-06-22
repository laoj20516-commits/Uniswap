// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../index.d.ts" />
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../packages/uniswap/src/react-native-dotenv.d.ts" />
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../packages/ui/src/env.d.ts" />

import { config, TamaguiGroupNames } from 'tamagui.config'

type Conf = typeof config

declare module 'tamagui' {
  // eslint-disable-next-line @typescript-eslint/no-empty-interface
  interface TamaguiCustomConfig extends Conf {}

  interface TypeOverride {
    groupNames(): TamaguiGroupNames
  }
}

// CRA/Craco 环境下兼容 import.meta.env 类型提示
interface ImportMeta {
  readonly env: {
    [key: string]: string | boolean | undefined;
    VITE_API_BASE?: string;
    NODE_ENV: 'development' | 'production' | 'test';
    PUBLIC_URL?: string;
  }
}
