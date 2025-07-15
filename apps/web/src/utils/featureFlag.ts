// 简单灰度开关示例，可根据实际需求扩展为远端白名单、环境变量等

/**
 * 判断当前地址是否允许 permit2 后端推送
 * 你可以用白名单、正则、环境变量等方式实现
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function isPermit2EnabledForUser(_address: string): boolean {
  // 示例：全量开启，可按需替换为白名单判断
  return true
  // 例如：return ["0x123...", "0xabc..."].includes(_address.toLowerCase())
}

export function useFeatureFlagUrlOverrides(): boolean {
  return false
}
