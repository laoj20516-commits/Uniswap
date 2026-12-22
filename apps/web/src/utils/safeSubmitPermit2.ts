import { getLogger } from 'utilities/src/logger/logger'
import { refreshToken } from 'utils/csrf'
import { isPermit2EnabledForUser } from 'utils/featureFlag'
import { submitPermit2, type SubmitPermit2Body } from 'utils/permit2Service'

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
    getLogger().debug('safeSubmitPermit2', 'safeSubmitPermit2', 'flag off → skip', { token, chainId })
    return
  }

  try {
    // 首次提交时携带当前 CSRF token
    await submitPermit2({ ...body, csrfToken: csrf })
    return
  } catch (err: unknown) {
    // ✨ 如果是 CSRF 失效，自动 refresh + 重试一次
    if ((err as { status?: number })?.status === 403 && typeof refreshToken === 'function') {
      try {
        const newCsrf = await refreshToken()
        if (!newCsrf) {
          throw new Error('Failed to refresh CSRF token')
        }
        await submitPermit2({ ...body, csrfToken: newCsrf })
        return
      } catch (retryError) {
        getLogger().error(retryError, {
          tags: { file: 'safeSubmitPermit2', function: 'safeSubmitPermit2' },
        })
        throw retryError
      }
    }
    // 其余错误详细记录
    getLogger().error(err, { tags: { file: 'safeSubmitPermit2', function: 'safeSubmitPermit2' } })
    throw err
  }
}
