import type { Config } from '../config/env.js';

let cachedConfig: Config | null = null;

/** 由 `config/env.ts` 在导出 `config` 后调用。独立于 logger 模块，避免 Jest mock logger 时破坏 env 加载。 */
export function registerAppConfig(config: Config): void {
  cachedConfig = config;
}

export function getRegisteredAppConfig(): Config | null {
  return cachedConfig;
}

export function clearRegisteredAppConfigForTests(): void {
  cachedConfig = null;
}
