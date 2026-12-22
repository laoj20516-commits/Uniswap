const fs=require('fs')
function edit(f,fn){const s=fs.readFileSync(f,'utf8'),out=fn(s.replaceAll('\r\n','\n'));fs.writeFileSync(f,s.includes('\r\n')?out.replaceAll('\n','\r\n'):out)}
edit('web/pwa/interaction.js',s=>'// @ts-check\n/** @type {Record<string,string>} */\n'+s
.replace('export function pendingValid','/** @param {{expiresAt?:number|string}|null} request */\nexport function pendingValid')
.replace('export function approvalJournal','/** @param {(text:string)=>void} display */\nexport function approvalJournal')
.replace('  const entries','  /** @type {{code:string,at:number}[]} */\n  const entries')
.replace('    note(value)', '    /** @param {unknown} value */\n    note(value)')
.replace('Object.hasOwn(labels, value)',"typeof value === 'string' && Object.hasOwn(labels, value)"))
edit('server/lab/unified150.mjs',s=>'// @ts-check\n'+s.replace('  return (decision','  /** @param {string} decision @param {string} requestId */\n  return (decision'))
edit('server/lab/mock-lab-service.mjs',s=>s.replace("    approval(authHeader,", "    /** @param {string} authHeader @param {{decision?:string, requestId?:string}} [options] */\n    approval(authHeader,"))
edit('web/pwa/r548-executor-page.js',s=>s
.replace("\n\n          if (ev.phase) markStep","\n        if (ev.phase) markStep")
.replace("if (ev.started) journal.note('HOLDER_APPROVAL_WAIT');\n          if (myFlow !== flowGen) return;", "if (myFlow !== flowGen) return;\n          if (ev.started) journal.note('HOLDER_APPROVAL_WAIT');")
.replace("    show({ g3CommitError:",`    if (['DEVICE_APPROVAL_REJECTED','DEVICE_APPROVAL_TIMEOUT','DEVICE_BINDING_EXPIRED'].includes(e.code)) setPending(null);
    journal.note(e.code === 'DEVICE_APPROVAL_REQUIRED' ? 'HOLDER_APPROVAL_WAIT' : e.code);
    show({ g3CommitError:`)
.replace("    show({ g3Committed:", "    journal.note('END');\n    show({ g3Committed:")
.replace("    show({ error: c,", "    show({ error: c,")
.replace("      let handoff = result.deviceApproval", "      journal.note('DEVICE_BINDING_REQUIRED');\n      let handoff = result.deviceApproval")
.replace("      const handoff = result.deviceApproval?.handoff || {};", "      const handoff = result.deviceApproval?.handoff || {};\n      journal.note(handoff.turn);")
.replace('    if (pendingBinding !== request)', '    if (pendingBinding !== request)'))
edit('web/pwa/service-worker.js',s=>s.replace("  '/pwa/v3-file.js',",`  '/pwa/interaction.js?rev=r548-v1.5.0',
  '/pwa/device-binding-ui.js?rev=r548-v1.5.0',
  '/pwa/device-trust-validator.js?rev=r548-v1.5.0',
  '/pwa/v3-file.js',`).replace('cache.addAll(FILES)',"cache.addAll(FILES.map(url => new Request(url, {cache: 'reload'})))"))

