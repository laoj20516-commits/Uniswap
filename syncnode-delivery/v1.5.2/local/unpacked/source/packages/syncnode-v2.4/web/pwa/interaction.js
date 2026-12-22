// @ts-check
/** @type {Record<string,string>} */
const labels = {
  DEVICE_APPROVAL_REVOKED: '设备批准已撤销，需重新核验设备',
  OTHER_TAB: '另一页面正在处理请求，请等待后刷新核验',
  RESTORED: '历史页面曾有进行中的操作，当前结果未知，请重新连接核验',
  START: '正在读取当前账户状态',
  DEVICE_BINDING_REQUIRED: '需要绑定本账户的批准设备',
  DEVICE_APPROVAL_BLOCKED: '设备批准受阻，请重新核验绑定',
  DEVICE_APPROVAL_TIMEOUT: '等待超时，送达与批准结果未核实，请刷新状态',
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

/** Only observations from the current operation. No device, account or challenge identifiers. */
export function approvalEvidence() {
  const initial = () => ({host:'未知',delivery:'未知',screen:'未知',holder:'未知',
    relay:'未核验',binding:'未核验',window:'未知',communicationFailed:false})
  let view=initial()
  /** @type {Record<string,string>} */
  const hostNotes={
    NO_LAB_HOST_RECORD:'未配置实验主机', NOT_LAB_HOST_DEVICE:'非实验主机设备',
    PENDING_ROW_MISSING:'主机未找到待办', APPROVAL_RESULT_FAILED:'主机回传失败',
  }
  return {
    /** @param {{state?:string,started?:{labHostApproval?:{ok?:boolean,reason?:string}},committed?:{bound?:boolean}}} event */
    observe(event) {
      if (event.state==='reset' || event.started) view=initial()
      if (event.started) {
        const host=event.started.labHostApproval
        const reason=host?.reason
        view.host=host?.ok===true ? '实验主机已返回结果' :
          reason && Object.hasOwn(hostNotes,reason) ? hostNotes[reason] : '在线状态未知'
        view.binding='请求已创建'
        view.window='等待中'
      }
      switch(event.state) {
        case 'pending': case 'DEVICE_APPROVAL_REQUIRED': view.relay='等待批准'; break
        case 'relay-unavailable': case 'DEVICE_RELAY_UNAVAILABLE':
          view.relay='通信失败'; view.communicationFailed=true; break
        case 'DEVICE_APPROVAL_REVOKED': view.binding='已撤销'; break
        case 'DEVICE_APPROVAL_REJECTED': view.binding='批准校验被拒绝'; break
        case 'DEVICE_BINDING_EXPIRED': view.window='服务端确认过期'; break
        case 'CLIENT_WAIT_ELAPSED': view.window='本地停止等待'; break
        case 'expired': case 'DEVICE_APPROVAL_TIMEOUT':
          if(view.window!=='服务端确认过期') view.window='等待窗口结束'
          break
      }
      if (event.committed?.bound===true) {
        view.binding='服务端已确认绑定'
        view.window='已结束'
      }
      return {summary:'Windows 主机：'+view.host+' · 送达：'+view.delivery+' · 批准界面：'+view.screen+
        ' · 持有人决定：'+view.holder+' · 中继：'+view.relay+' · 绑定：'+view.binding+' · '+view.window}
    },
    snapshot:()=>({...view}),
  }
}
