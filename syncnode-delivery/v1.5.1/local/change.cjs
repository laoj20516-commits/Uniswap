const fs=require('fs'),w=__dirname,manifest=require('./extracted/SOURCE-MANIFEST.json')
for(const f of Object.keys(manifest.post)){
 const raw=fs.readFileSync(f,'utf8')
 if(raw!==fs.readFileSync(w+'/before/'+f,'utf8'))throw Error(f)
 let s=raw.replaceAll('\r\n','\n').replaceAll('r548-v1.5.0','r548-v1.5.1')
 if(f.endsWith('main.jsx'))s=s
 .replace('  render() {',`  componentDidCatch(_error, info) {
    // Only retain known component names. Never include errors, URLs or wallet values.
    const frames = (info.componentStack || '').split('\\n')
      .map(line => line.trim().split(/\\s+/)[1])
      .filter(name => ['App','Account','WalletProvider','WalletActionButton','NetworkSelector','WalletModalProvider'].includes(name));
    this.setState({frames: frames.slice(0,8).join(' → ') || 'WalletBoundary'});
  }
  render() {`)
 .replace('<button onClick={() => this.setState({failed: false})}>','<code>{this.state.frames}</code><button onClick={() => this.setState({failed: false, frames: null})}>')
 .replace("    const recheck = () => refresh(previous => previous + 1);",`    let queued = false;
    let active = true;
    const recheck = () => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (active) refresh(previous => previous + 1);
      });
    };`)
 .replace("      adapter.off","      active = false;\n      adapter.off")
 .replace('    if (!connected || !adapter) return;\n    let current', '    setSnapshot(null);\n    if (!connected || !adapter) return;\n    let current')
 if(f.endsWith('interaction.js'))s=s.replace('  START:',`  DEVICE_APPROVAL_REVOKED: '设备批准已撤销，需重新核验设备',
  OTHER_TAB: '另一页面正在处理请求，请等待后刷新核验',
  RESTORED: '历史页面曾有进行中的操作，当前结果未知，请重新连接核验',
  START:`)+`
/** @param {LockManager|undefined} locks @param {()=>Promise<void>} action @param {()=>void} blocked */
export async function withPageLock(locks, action, blocked) {
  if (!locks) return action();
  await locks.request('syncnode-r548-owner-ui', {ifAvailable:true}, async lock => {
    if (!lock) return blocked();
    await action();
  });
}
`
 if(f.endsWith('r548-executor-page.js'))s=s
 .replace('pendingValid, sameRelease','pendingValid, sameRelease, withPageLock')
 .replace('let auxiliaryBusy = false;',`// A tab-local marker is historical only. Never persist credentials or approval.
const marker = 'syncnode.r548.interrupted';
try {
  if (sessionStorage.getItem(marker)) {
    launchRequested = false;
    journal.note('RESTORED');
  }
} catch { /* storage unavailable */ }
function guarded(action) {
  return withPageLock(navigator.locks, async () => {
    try { sessionStorage.setItem(marker, '1'); } catch {}
    try { await action(); }
    finally {
      if (!pendingBinding) {
        try { sessionStorage.removeItem(marker); } catch {}
      }
    }
  }, () => journal.note('OTHER_TAB')).catch(() => journal.note('UNKNOWN'));
}
window.addEventListener('pageshow', event => {
  if (event.persisted) location.replace(location.pathname + '?autorun=0');
});
let auxiliaryBusy = false;`)
 .replace("    try { await action(); }\n    catch", "    try {\n      if (['g3-refresh','g4-run-diag','g5-run-trust'].includes(id)) await action();\n      else await guarded(action);\n    }\n    catch")
 .replace('async function runFullFlow() {','function runFullFlow() { return guarded(runCurrentFlow); }\nasync function runCurrentFlow() {')
 .replace("    $('g3-commit-bind').disabled = true;", "    $('g3-commit-bind').disabled = true;\n    paint('g3-pending', '当前页面没有待提交的绑定。', 'muted');")
 .replace(/\x60进行中绑定：bindingId=.*?\x60/,"'已有绑定请求，等待配对设备持有人确认。'")
 .replace('  panel.hidden = false;\n  const vaultZh',`  panel.hidden = false;
  if (summary.DEVICE_TRUST_STATUS === 'REVOKED') {
    setPending(null);
    clearCandidateDeviceId();
    $('g3-device-id').value = '';
    $('g5-device-pick')?.replaceChildren();
    journal.note('DEVICE_APPROVAL_REVOKED');
    for (const id of ['g4-checks','g5-checks']) $(id)?.replaceChildren();
    for (const id of ['g4-summary','g5-summary','g3-binding-status','g3-msg','g3-pair-status']) {
      if ($(id)) $(id).hidden = false;
      paint(id, '设备已撤销，请重新核验。', 'bad');
    }
    for (const id of ['g3-layer-device','g3-layer-vault','g3-vault-status','g3-address']) {
      paint(id, '待重新核验', 'muted');
    }
    $('g3-unbind').disabled = true;
    showAccountDepositPanel(false);
    return;
  }
  const vaultZh`)
 .replace('  if (opts.skipG4 !== true) {',`  if (opts.skipG4 !== true) {
    $('g5-checks')?.replaceChildren();
    paint('g5-summary', '快照已更新，需重新核验 G5。', 'muted');`)
 .replace('      : summary.vaultConfigured\n', '      : formatVaultStatusZh(summary).vaultOk\n')
 .replace("['DEVICE_APPROVAL_REJECTED','DEVICE_APPROVAL_TIMEOUT'", "['DEVICE_APPROVAL_REVOKED','DEVICE_APPROVAL_REJECTED','DEVICE_APPROVAL_TIMEOUT'")
 if(s!==raw.replaceAll('\r\n','\n')) fs.writeFileSync(f,raw.includes('\r\n')?s.replaceAll('\n','\r\n'):s)
}
