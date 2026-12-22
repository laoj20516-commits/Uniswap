const fs=require('fs')
function edit(f,fn){let s=fs.readFileSync(f,'utf8');fs.writeFileSync(f,fn(s))}
edit('web/pwa/device-binding-ui.js',s=>s
.replace('deviceBound: boundDeviceCount > 0 && !bindingRequired','deviceBound: boundDeviceCount > 0 && !bindingRequired && serverTrustStatus !== DEVICE_TRUST_STATUS.REVOKED')
.replace('DEPOSIT_DEVICE_READY: handoff?.DEPOSIT_DEVICE_READY === true,','DEPOSIT_DEVICE_READY: handoff?.DEPOSIT_DEVICE_READY === true && serverTrustStatus !== DEVICE_TRUST_STATUS.REVOKED,'))
edit('web/pwa/r548-executor-page.js',s=>s
.replace("'g3-layer-device','g3-layer-vault'", "'g3-layer-wallet','g3-layer-device','g3-layer-trade','g3-deposit-status'")
.replace("    $('g3-unbind').disabled = true;", "    $('g3-unbind').disabled = true;\n    $('g3-v3-consent').checked = false;")
.replace("    paint('g3-pending', '当前页面没有待提交的绑定。', 'muted');","    try { if (!busy && !auxiliaryBusy) sessionStorage.removeItem(marker); } catch {}\n    paint('g3-pending', '当前页面没有待提交的绑定。', 'muted');"))
edit('test-v25/unified151.test.mjs',s=>s+`
import {summarizeDeviceBindingStatus} from '../web/pwa/device-binding-ui.js';
test('revocation overrides previous ready flags and positive device counts',()=>{
  const row=summarizeDeviceBindingStatus({DEVICE_TRUST_STATUS:'REVOKED',boundDeviceCount:1,
    pairedDeviceCount:1,deviceBindingStatus:'BOUND',depositReady:true,DEPOSIT_DEVICE_READY:true},
    {readyForDeviceApproval:true});
  assert.equal(row.DEVICE_TRUST_STATUS,'REVOKED');
  assert.equal(row.layers.deviceBound,false);
  assert.equal(row.readyForDeviceApproval,false);
  assert.equal(row.depositReady,false);
  assert.equal(row.DEPOSIT_DEVICE_READY,false);
});
`)

