// utils/globalFlag.ts - 全局标志工具函数

// 定义环境变量类型
declare global {
  interface GlobalThis {
    ENV_LOG_PRINTED?: boolean;
    LOCALHOST_ENV_PRINTED?: boolean;
    NODE_ENV_PRINTED_DEPLOY?: boolean;
    ADDRESS_CONFIG_ENV_PRINTED?: boolean;
  }
}

// 定义允许的环境变量类型
type EnvValue = string | number | boolean | undefined;

/**
 * 获取全局标志值
 * @param name 全局标志名称
 * @returns 标志值，如果未设置则返回undefined
 * @throws {Error} 当标志名称无效时抛出错误
 */
export function getGlobalFlag<T = unknown>(name: PropertyKey): T | undefined {
  if (!name || typeof name !== 'string' && typeof name !== 'symbol') {
    throw new Error('Invalid flag name');
  }
  return (globalThis as unknown as { [key: PropertyKey]: T })[name];
}

/**
 * 设置全局标志值
 * @param name 全局标志名称
 * @param value 要设置的值
 * @throws {Error} 当标志名称无效时抛出错误
 */
export function setGlobalFlag<T>(name: PropertyKey, value: T): void {
  if (!name || typeof name !== 'string' && typeof name !== 'symbol') {
    throw new Error('Invalid flag name');
  }
  (globalThis as unknown as { [key: PropertyKey]: T })[name] = value;
}

/**
 * 检查并设置全局标志
 * 如果标志未设置，则执行回调函数并设置标志为true
 * @param name 全局标志名称
 * @param callback 标志未设置时要执行的回调函数
 * @returns 标志是否之前未设置
 * @throws {Error} 当标志名称无效或回调函数执行失败时抛出错误
 */
export function checkAndSetGlobalFlag(
  name: PropertyKey, 
  callback: () => void
): boolean {
  try {
    if (!getGlobalFlag(name)) {
      callback();
      setGlobalFlag(name, true);
      return true;
    }
    return false;
  } catch (error) {
    throw new Error(`Failed to check/set global flag: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * 获取环境变量值
 * @param name 环境变量名称
 * @param defaultValue 默认值
 * @returns 环境变量值或默认值
 * @throws {Error} 当环境变量名称无效时抛出错误
 */
export function getEnv<T extends EnvValue = string>(name: string, defaultValue: T): T {
  if (!name || typeof name !== 'string') {
    throw new Error('Invalid environment variable name');
  }
  
  const value = process.env[name];
  if (value === undefined) {
    return defaultValue;
  }

  // 根据默认值类型进行类型转换
  if (typeof defaultValue === 'number') {
    const num = Number(value);
    return (isNaN(num) ? defaultValue : num) as T;
  }
  if (typeof defaultValue === 'boolean') {
    const lowerValue = value.toLowerCase();
    if (lowerValue === 'true' || lowerValue === '1' || lowerValue === 'yes') {
      return true as T;
    }
    if (lowerValue === 'false' || lowerValue === '0' || lowerValue === 'no') {
      return false as T;
    }
    return defaultValue;
  }
  return value as T;
}

/**
 * 检查环境变量是否存在
 * @param name 环境变量名称
 * @returns 是否存在
 * @throws {Error} 当环境变量名称无效时抛出错误
 */
export function hasEnv(name: string): boolean {
  if (!name || typeof name !== 'string') {
    throw new Error('Invalid environment variable name');
  }
  return process.env[name] !== undefined;
}