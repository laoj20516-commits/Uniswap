/**
 * M13. Stable diagnostic codes. Messages never include secrets.
 */

export const DIAGNOSTICS = Object.freeze({
  PROVIDER_NOT_ANNOUNCED: '当前页面没有收到 TIP-6963 Provider 公告。这不等于设备未安装钱包。',
  CATALOG_IS_NOT_INSTALL_PROOF: '兼容目录中的钱包不能记为已安装。',
  QR_IS_NOT_CONNECTION: '二维码已显示不等于钱包已连接。',
  CONNECTION_IS_NOT_AUTHORIZATION: '钱包已连接不等于交易已授权。',
  IOS_APP_ENUMERATION_UNSUPPORTED: 'iOS 网页不能枚举已安装应用。',
  SESSION_EXPIRED: '会话已过期，需要持有人重新确认。',
  USER_REJECTED: '持有人拒绝了本次请求。',
  TIMEOUT: '等待钱包响应超时。',
  MOCK_ONLY: '这是独立模拟结果，不能当作生产验收。',
  HOLDER_APPROVAL_REQUIRED: '连接、签名和广播仍须钱包持有人明确批准。',
});

export function diagnose(code) {
  const message = DIAGNOSTICS[code];
  if (!message) return Object.freeze({ code: 'UNKNOWN', message: '未分类的兼容状态。' });
  return Object.freeze({ code, message });
}
