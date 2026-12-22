const fs=require('fs');
function update(f,fn){let s=fs.readFileSync(f,'utf8');fs.writeFileSync(f,fn(s))}
update('web/pwa/tronlink-migration-ready.html',s=>s.replace(' onclick="location.reload()"','').replace('id="btn-run"', 'id="btn-run" data-revision="r548-v1.5.0"'))
update('web/pwa/r548-executor-page.js',s=>s
.replace('const releaseCheck = fetch',`$('reload-version')?.addEventListener('click', () => location.reload());
const releaseCheck = Promise.resolve().then(() => fetch`)
.replace('signal: AbortSignal.timeout(8000)})','signal: AbortSignal.timeout(8000)}))')
.replace('window.__executorBootRev === PWA_REV)',"window.__executorBootRev === PWA_REV && $('btn-run')?.dataset.revision === PWA_REV)")
.replace("$('reload-version').hidden = false;", "if ($('reload-version')) $('reload-version').hidden = false;\n    else paint('status', '页面版本过旧，请强制刷新。', 'bad');")
.replaceAll('LOADED_PWA_REV_VERIFIED: true','LOADED_PWA_REV_VERIFIED: versionVerified')
.replace('void releaseCheck.then(ok => {','let versionVerified = false;\nvoid releaseCheck.then(ok => {\n  versionVerified = ok;')
.replace('if (busy || auxiliaryBusy)', 'if (!versionVerified || busy || auxiliaryBusy)')
.replace("if (ev.phase) markStep(ev.phase", "if (ev.started) journal.note('HOLDER_APPROVAL_WAIT');\n          if (ev.phase) markStep(ev.phase")
.replace("markStep('device-bind', 'ok'", "journal.note('END');\n          markStep('device-bind', 'ok'")
.replace('      busy = false;',`      if (journal.snapshot().at(-1)?.code === 'START') journal.note('END');
      busy = false;`)
.replace('    setPending(null);\n    const handoff','    setPending(null);\n    journal.note(\'END\');\n    const handoff')
.replace('    show({ g3Pending: pendingBinding,','    show({ lifecycle: journal.snapshot(),')
.replace('              started: e.started || null,','              lifecycle: journal.snapshot(),')
.replace('    stepLog,','    lifecycle: journal.snapshot(),\n    stepLog,')
.replace('if (!lastOwnerSession?.token || !pendingBinding?.bindingId)', 'if (!lastOwnerSession?.token || !pendingValid(pendingBinding) || !pendingBinding?.bindingId)'))

