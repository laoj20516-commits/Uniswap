/**
 * 类型声明：使本文件中的 expect 等在该集成测试中优先生效，
 * 避免被 @types/jest 等全局类型覆盖导致 toHaveLength / toBeLessThanOrEqual 等缺失。
 * 使用方式：在 tradingApi.integration.test.ts 顶部添加 /// <reference path="./tradingApi.integration.test.d.ts" />
 */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const beforeEach: (fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toBeDefined: () => void
  toEqual: (expected: any) => void
  toHaveProperty: (prop: string) => void
  toContain: (item: any) => void
  toMatch: (pattern: RegExp | string) => void
  toBeGreaterThanOrEqual: (n: number) => void
  toBeLessThanOrEqual: (n: number) => void
  toBeTruthy: () => void
  toHaveLength: (n: number) => void
}
