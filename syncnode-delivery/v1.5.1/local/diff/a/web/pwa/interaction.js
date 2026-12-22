// @ts-check
/** @type {Record<string,string>} */
const labels = {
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
