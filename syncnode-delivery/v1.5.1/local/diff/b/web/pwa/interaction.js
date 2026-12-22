// @ts-check
/** @type {Record<string,string>} */
const labels = {
  DEVICE_APPROVAL_REVOKED: '设备批准已撤销，需重新核验设备',
  OTHER_TAB: '另一页面正在处理请求，请等待后刷新核验',
  RESTORED: '历史页面曾有进行中的操作，当前结果未知，请重新连接核验',
  START: '正在读取当前账户状态',
  DEVICE_BINDING_REQUIRED: '需要绑定本账户的批准设备',
  DEVICE_APPROVAL_BLOCKED: '设备批准受阻，请重新核验绑定',
  DEVICE_APPROVAL_TIMEOUT: '服务端请求超时，请刷新后再试',
  DEVICE_APPROVAL_REJECTED: '批准被拒绝或未通过校验',
  HOLDER_APPROVAL_WAIT: '等待持有人确认，送达尚未核实',
  CLIENT_WAIT_ELAPSED: '本地等待结束，服务端结果待核验',
  STALE_BROWSER_CANDIDATE: '浏览器设备记录已失效',
  DEVICE_NOT_PAIRED: '设备未配对，未确认送达',
  END: '本轮操作结束，请以当前服务端核验结果为准',
  UNKNOWN: '送达或批准状态未知，请刷新核验',
};

/** @param {{expiresAt?:number|string}|null} request */
export function pendingValid(request, now = Date.now()) {
  return Boolean(request && Number(request.expiresAt) > now);
}

/** @param {(text:string)=>void} display */
export function approvalJournal(display) {
  /** @type {{code:string,at:number}[]} */
  const entries = [];
  return {
    /** @param {unknown} value */
    note(value) {
      const code = typeof value === 'string' && Object.hasOwn(labels, value) ? value : 'UNKNOWN';
      if (entries.at(-1)?.code === code) return;
      entries.push({code, at: Date.now()});
      if (entries.length > 32) entries.shift();
      display(labels[code]);
    },
    snapshot: () => entries.map(row => ({...row})),
  };
}

/** @param {string} expected @param {unknown[]} revisions */
export function sameRelease(expected, ...revisions) {
  return revisions.length === 3 && revisions.every(value => value === expected);
}

/** @param {LockManager|undefined} locks @param {()=>Promise<void>} action @param {()=>void} blocked */
export async function withPageLock(locks, action, blocked) {
  if (!locks) return action();
  await locks.request('syncnode-r548-owner-ui', {ifAvailable:true}, async lock => {
    if (!lock) return blocked();
    await action();
  });
}
