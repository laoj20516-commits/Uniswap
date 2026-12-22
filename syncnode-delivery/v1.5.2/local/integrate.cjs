const fs=require('fs'),path=require('path'),root='automation/offline-lab152/'
function edit(f,fn) {
 let s=fs.readFileSync(f,'utf8')
 const dest=__dirname+'/before/'+f
 fs.mkdirSync(path.dirname(dest),{recursive:true})
 fs.copyFileSync(f,dest,1)
 let out=fn(s.replaceAll('\r\n','\n'))
 fs.writeFileSync(f,s.includes('\r\n')?out.replaceAll('\n','\r\n'):out)
}
edit(root+'src/server.ts',s=>`import {createRun,compatibility} from '../runtime.mjs'
const ttl=process.env.LAB_TEST_CLOCK==='1' ? 1500 : 60000
let run=createRun(Date.now,ttl)
const compatibilityReport=await compatibility()
`+s.replace("process.env.LAB_DB||'lab.sqlite'","process.env.LAB_DB||':memory:'")
.replace("process.env.HOST||'127.0.0.1'","'127.0.0.1'")
.replace("const url=req.url||'';",`const url=req.url||'';
if(url==='/simulation'){
  if(req.headers.host!=='127.0.0.1:'+port) return json({error:'INVALID_HOST'},403)
  if(req.method==='GET')return json({...run.report(),compatibility:compatibilityReport})
  if(req.headers.origin!=='http://127.0.0.1:'+port)return json({error:'ORIGIN_DENIED'},403)
}
`).replace("'/app.js':'app.js'", "'/app.js':'app.js','/simulation.js':'simulation.js'")
.replace('const s=b.session;',`if(url==='/simulation'){
  if(b.action==='restart'){
    const current=run.report()
    if(b.id!==current.id || current.stage==='WAITING')return json({error:'STALE_OR_PENDING'},409)
    run.close()
    run=createRun(Date.now,ttl)
    return json(run.report())
  }
  return json(run.act(b.action,b.id))
}
const s=b.session;`))
edit(root+'web/index.html',s=>s.replace('<section id="actions">',`
<h2>设备批准实验 · v1.5.2</h2>
<p>仅 LAB-001 和虚拟设备。等待时请选择模拟持有人操作，60 秒后自动过期。下方原版手动控制台使用独立会话。</p>
<section id="simulation">
<button data-act="start">启动模拟流程</button>
<button data-act="approve">模拟持有人批准</button>
<button data-act="reject">模拟拒绝</button>
<button data-act="disconnect">模拟断开</button>
<button data-act="restart">新一轮实验</button>
<button id="recover">刷新实验状态</button>
<button id="export">导出脱敏报告</button>
</section>
<p id="result" role="status"></p><pre id="trace"></pre>
<script type="module" src="/simulation.js"></script>
<h2>原版手动控制台</h2><section id="actions">`))
edit(root+'package.json',s=>JSON.stringify({...JSON.parse(s),version:'1.5.2'},null,2)+'\n')
edit(root+'playwright.config.ts',s=>s.replaceAll('8080','18782').replace("LAB_DB:':memory:'","PORT:'18782',LAB_DB:':memory:',LAB_TEST_CLOCK:'1'").replace("use:{baseURL","workers:1,use:{baseURL"))
for(const f of ['server/pwa-static.mjs','web/pwa/service-worker.js','web/pwa/index.html','web/pwa/vue-shell-app.js','web/pwa/r548-executor-boot.js','web/pwa/tronlink-migration-ready.html','web/pwa/device-binding-ui.js','web/pwa/r548-executor-page.js','test-v25/unified151.test.mjs']){
 edit(f,s=>s.replaceAll('r548-v1.5.1','r548-v1.5.2')
 .replace("await caches.open('syncnode-device-pwa-v59-r548-v1.5.0')","await caches.open('syncnode-device-pwa-v59-r548-v1.5.1')")
 .replace("await caches.has('syncnode-device-pwa-v59-r548-v1.5.0')","await caches.has('syncnode-device-pwa-v59-r548-v1.5.1')")
 .replace('服务端绑定请求已过期（持有人未在有效期内批准）','绑定有效期已结束，未核实送达或持有人决定')
 .replace('服务端有效期内等待持有人批准超时','有效期内未取得可验证批准，送达情况未知')
 .replace('已发起绑定；Windows lab host 已对本机设备明确签署 DeviceApproval','已发起绑定，实验主机返回处理结果，等待服务端核验')
 .replace('<p id="approval-live"', '<p id="approval-evidence" class="muted"></p>\n    <p id="approval-live"')
 .replace('import { approvalJournal,', 'import { approvalEvidence, approvalJournal,')
 .replace('const journal = approvalJournal',`const evidence = approvalEvidence()
function renderEvidence(event) {
  const view=evidence.observe(event)
  paint('approval-evidence', view.summary, 'muted')
}
const journal = approvalJournal`)
 .replace("  journal.note('START');\n  launchRequested", "  renderEvidence({state:'reset'});\n  journal.note('START');\n  launchRequested")
 .replace("          if (ev.started) journal.note", "          renderEvidence(ev);\n          if (ev.started) journal.note")
 .replace("          journal.note(fail.code);", "          renderEvidence({state:fail.code});\n          journal.note(fail.code);")
 .replace("              message: e.message,\n              lifecycle:", "              evidence: evidence.snapshot(),\n              lifecycle:")
 .replace("    setPending({\n      bindingId: started.bindingId,", "    renderEvidence({started});\n    setPending({\n      bindingId: started.bindingId,")
 .replace("    show({ g3Committed:", "    renderEvidence({committed});\n    show({ g3Committed:")
 .replace("    show({ g3CommitError:", "    renderEvidence({state:e.code});\n    show({ g3CommitError:"))
}
edit('web/pwa/interaction.js',s=>s.replace('服务端请求超时，请刷新后再试','等待超时，送达与批准结果未核实，请刷新状态'))

