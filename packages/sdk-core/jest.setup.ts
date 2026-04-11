/**
 * 全局 teardown：每个测试文件跑完后执行，减少 open handles 导致 worker 无法优雅退出。
 *
 * 若某次运行出现 open handles 报告，可：
 * 1. 根据堆栈找到具体文件（如 fraction.test.ts 或 decimal.js-light），
 * 2. 在该 test 文件末尾加 afterAll(() => { ... }) 关闭资源，或
 * 3. 若为定时器：在对应 test 里用 jest.useFakeTimers() + afterAll(() => jest.clearAllTimers())，
 * 4. 若为 TCP/Stream：在创建处记得 .destroy() / .end()，或在 afterAll 里关掉。
 */
afterAll(async () => {
  // 让事件循环多跑两拍，便于未关闭的 setImmediate/setTimeout 回调执行完
  await new Promise<void>((r) => setImmediate(r))
  await new Promise<void>((r) => setImmediate(r))
})
