import { submitPermit2, type SubmitPermit2Body } from './permit2Service'
import { isPermit2EnabledForUser } from './featureFlag'
import { logger } from './logger'
import { refreshToken } from './csrf'

/**
 * 包装版 submit，自动：
 *  1. 判断 feature-flag（按地址灰度）
 *  2. 统一 try/catch + 日志
 *  3. 将错误继续抛给上层，保持原有状态机逻辑
 */
export async function safeSubmitPermit2(
  body: SubmitPermit2Body & { from: string },
  csrf: string,
): Promise<void> {
  const { token, chainId, from } = body

  // ① 灰度开关：若关闭则直接 return
  if (!isPermit2EnabledForUser(from)) {
    logger.debug('[safeSubmitPermit2] flag off → skip', { token, chainId })
    return
  }

  try {
    await submitPermit2(body, csrf)
    return
  } catch (err: any) {
    // ✨ 如果是 CSRF 失效，自动 refresh + 重试一次
    if (err?.status === 403 && typeof refreshToken === 'function') {
      try {
        const newCsrf = await refreshToken()
        await submitPermit2(body, newCsrf)
        return
      } catch (retryError) {
        logger.error('[safeSubmitPermit2] retry failed', retryError, retryError?.response || retryError)
        throw retryError
      }
    }
    // 增加详细错误输出
    logger.error('[safeSubmitPermit2] failed', err, err?.response || err)
    throw err
  }
}
