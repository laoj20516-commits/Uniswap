const fs=require('fs');
function edit(f,fn){const s=fs.readFileSync(f,'utf8'),out=fn(s.replaceAll('\r\n','\n'));fs.writeFileSync(f,s.includes('\r\n')?out.replaceAll('\n','\r\n'):out)}
edit('web/pwa/interaction.js',s=>s+`
/** @param {string} expected @param {unknown[]} revisions */
export function sameRelease(expected, ...revisions) {
  return revisions.length === 3 && revisions.every(value => value === expected);
}
`)
edit('web/pwa/r548-executor-page.js',s=>s
.replace('approvalJournal, pendingValid','approvalJournal, pendingValid, sameRelease')
.replace("data?.revision === PWA_REV && window.__executorBootRev === PWA_REV && $('btn-run')?.dataset.revision === PWA_REV", "sameRelease(PWA_REV, data?.revision, window.__executorBootRev, $('btn-run')?.dataset.revision)")
.replace("    journal.note('END');\n    show({ g3Committed:", "    show({ g3Committed:")
.replace('    setPending(null);\n    paint(\'g3-msg\', \'已解绑', "    setPending(null);\n    journal.note('END');\n    paint('g3-msg', '已解绑")
.replace('  journal.note(\'HOLDER_APPROVAL_WAIT\');\n  if (pendingValid(request)) {',`  if (!pendingValid(request)) {
    pendingBinding = null;
    journal.note('UNKNOWN');
    return;
  }
  journal.note('HOLDER_APPROVAL_WAIT');
  $('g3-commit-bind').disabled = false;
  {`)
.replace("  {\n    expiryTimer =", "  expiryTimer =")
.replace("    }, Number(request.expiresAt) - Date.now());\n  }","  }, Number(request.expiresAt) - Date.now());")
.replace("    const started = await startDeviceBinding", "    journal.note('START');\n    const started = await startDeviceBinding")
.replace("    paint('g3-msg', \`发起绑定失败", "    journal.note(e.code);\n    paint('g3-msg', \`发起绑定失败")
.replace("    if (result.ownerSession?.token) {",`    if (lastOwnerSession && result.address !== lastOwnerSession.address) {
      lastOwnerSession = null;
      setPending(null);
      hideG3();
      clearCandidateDeviceId();
      $('g3-device-id').value = '';
      $('g5-device-pick')?.replaceChildren();
    }
    if (result.ownerSession?.token) {`)
.replace("  if (discovered.provider) {\n    markStep", "  if (busy || auxiliaryBusy || lastOwnerSession) return;\n  if (discovered.provider) {\n    markStep"))
edit('test-v25/unified150.test.mjs',s=>s.replace('approvalJournal,pendingValid','approvalJournal,pendingValid,sameRelease')+`
test('version conflicts and absent values fail closed',()=>{
  assert.equal(sameRelease('v','v','v','v'),true);
  for (let i=0;i<3;i++) {
    const parts=['v','v','v'];
    parts[i]='old';
    assert.equal(sameRelease('v',...parts),false);
  }
  assert.equal(sameRelease('v',undefined,'v','v'),false);
});
test('worker only deletes obsolete SyncNode caches and ignores API and release requests',async()=>{
  const listeners={},deleted=[];
  const page = fs.readFileSync(new URL('../web/pwa/service-worker.js',import.meta.url),'utf8');
  const self={location:{origin:'https://example.invalid'},clients:{claim(){}},addEventListener:(name,cb)=>listeners[name]=cb};
  const caches={keys:async()=>['other','syncnode-device-pwa-old'],delete:key=>deleted.push(key)};
  Function('self','caches',page)(self,caches);
  let pending;
  listeners.activate({waitUntil:job=>pending=job});
  await pending;
  assert.deepEqual(deleted,['syncnode-device-pwa-old']);
  for(const path of ['/pwa/release.json','/api/status','/pwa/r548-executor-page.js?rev=old']){
    listeners.fetch({request:{method:'GET',url:self.location.origin+path},respondWith:()=>assert.fail('unexpected cache')});
  }
});
`)

