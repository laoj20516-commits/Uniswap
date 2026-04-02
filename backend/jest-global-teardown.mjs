/**
 * Jest：全量测试结束后关闭 winston，避免 File/DailyRotate 等 transport 残留句柄导致进程挂起。
 * 与 feeDataExternalAdapter 等模块改用 node:debuglog 互补。
 */
export default async function globalTeardown() {
  if (process.env.JEST_SKIP_WINSTON_TEARDOWN === 'true' || process.env.JEST_SKIP_WINSTON_TEARDOWN === '1') {
    return
  }
  try {
    const { closeWinstonTransports } = await import('./src/utils/logger.js')
    closeWinstonTransports()
  } catch {
    /* logger 未加载或路径失败时忽略 */
  }
}
