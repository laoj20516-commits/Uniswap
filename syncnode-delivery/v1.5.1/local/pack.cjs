const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto')
const w=__dirname,d=path.dirname(w),name='SyncNode-R5.48-v1.5.1-Unified-Interaction-Integrated'
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const write=(f,x)=>fs.writeFileSync(d+'/'+f,typeof x==='string'?x:JSON.stringify(x,null,2)+'\n')
const read=f=>fs.readFileSync(w+'/'+f,'utf8')
const copy=(src,dst)=>{fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(src,dst)}
const orig=require('./extracted/SOURCE-MANIFEST.json').post
const post={},prefix='source/packages/syncnode-v2.4/'
const files=[...Object.keys(orig),'test-v25/unified151.test.mjs']
const changed=files.filter(f=>hash(f)!==orig[f])
for(const f of files){
 post[f]=hash(f)
 copy(f,d+'/'+prefix+f)
 if(changed.includes(f)){
 if(orig[f])copy(w+'/before/'+f,w+'/diff/a/'+f)
 copy(f,w+'/diff/b/'+f)
 }
}
const git=(cwd,...args)=>cp.execFileSync('git',['-c','core.autocrlf=false',...args],{cwd})
git(w+'/diff','init','-q')
const patch=cp.spawnSync('git',['-c','core.autocrlf=false','diff','--no-index','--no-prefix','--binary','a','b'],{cwd:w+'/diff'})
if(patch.status!==1) throw Error('diff')
fs.writeFileSync(d+'/SOURCE-DIFF.patch',patch.stdout)
const verify=w+'/verify'
fs.cpSync(w+'/diff/a',verify,{recursive:true});git(verify,'init','-q')
for(const rev of [false,true]){
 git(verify,'apply','--whitespace=nowarn',...(rev?['-R']:[]),d+'/SOURCE-DIFF.patch')
 for(const f of changed)if((fs.existsSync(verify+'/'+f)?hash(verify+'/'+f):undefined)!==(rev?orig:post)[f])throw Error(f)
}
write('SOURCE-MANIFEST.json',{orig,post,changed,patchRoundTrip:true})
const list=stage=>['lab','ui'].flatMap(suite=>[...read(stage+suite+'.txt').matchAll(/^(not ok|ok) (\d+) - (.+)$/gm)].map(([,result,id,title])=>({suite,id,title,result})))
const final=list('final')
const mapping=list('after').map(row=>({...row,rerun:final.find(x=>x.suite===row.suite&&x.title===row.title)?.result||null,AT:null,status:'UNMAPPED'}))
if(mapping.length!==155||mapping.some(r=>!r.rerun))throw Error('map')
write('TEST-MAPPING.json',{planned:35+128+8+8+11,groups:[35,128,8,8,11],coverage:null,reason:'缺少 AT01 至 AT16 逐条定义。Mock AT01 至 AT40 属于独立编号体系。',mapping})
const baseline=hash(path.dirname(d)+'/v1.5.0/SyncNode-R5.48-v1.5.0-Unified-Interaction-Integrated.zip')
const exit=n=>Number(read(n+'.exit').trim())
const build=read('g-build.txt')
if(!fs.existsSync(w+'/g-build.exit')&&!build.includes('run failed'))throw Error('build active')
const summary=s=>s.split(/\r?\n/).filter(l=>/^\s*(Tasks:|Failed:|Time:|ERROR  run failed)/.test(l)).map(l=>l.trim())
write('REGRESSION-REPORT.json',{baseline,verifiedFiles:16,zipListedHashes:28,before:require('./after.json'),after:require('./final.json'),tests:final,build:{adapter:exit('tron-wallet-adapter'),v11:exit('tron-wallet-adapter-v1.1'),v12:'NOT_RUN',monorepo:summary(build),firstCause:'wasm-pack missing from PATH, shell terminated after failure summary (-1)',retryFailure:'smart-order-router TS7016 @uniswap/v4-sdk, TS2339 input and output. Turbo stopped after failure summary.',retryWithCargoPath:summary(read('retry.txt')),retryExit:fs.existsSync(w+'/retry.exit')?exit('retry'):null,exit:fs.existsSync(w+'/g-build.exit')?exit('g-build'):null},typecheck:{scope:'interaction.js + unified150.mjs + mock-lab-service.mjs',exit:exit('types'),monorepo:summary(read('g-typecheck.txt')),error:'TS7016 @uniswap/permit2-sdk declarations missing, unwrapWETH.ts TS2339 Permit2Permit.details',runner:'terminated after failure summary, shell exit -1'},labExit:exit('lab')})
write('BASELINE-STATUS.json',{version:'1.5.0',status:'OFFLINE_INTEGRATED_CANDIDATE',sourceModified:true,modifiedFiles:12,newFiles:4,reportedRegressionPassed:mapping.filter(r=>r.result==='ok').length,reportedRegressionFailed:mapping.filter(r=>r.result!=='ok').length,plannedAcceptanceTests:190,formalAcceptanceItems:90,formalAcceptanceExecuted:0,productionE2ESuccess:false,finalRelease:'BLOCKED',nextVersion:'1.5.1'})
write('ACCEPTANCE.json',{...require('./extracted/ACCEPTANCE.json'),offline:'SEE_REGRESSION_REPORT',plannedAcceptanceTests:190,formalAcceptanceExecuted:0})
write('RELEASE-STATUS.json',{version:'1.5.1',status:'OFFLINE_CANDIDATE',productionE2ESuccess:false,finalRelease:'BLOCKED'})
write('VERSION-LOCK.json',{pwa:'r548-v1.5.1',node:process.version,base:baseline})
write('IMPLEMENTATION-REPORT.json',{changed,scope:'增量源码，依赖现有工程',limitations:['无 iPhone 真机堆栈，React 仅显示已知组件名','Web Locks 仅互斥同源并发操作，不保证服务端幂等。无 Web Locks 时仅本页保护','刷新仅保留历史中断标志，需重新连接才能获得账户权威状态','撤销状态及缓存验证限离线用例，未验证真实持有人批准、真实设备或真实链','全仓任务会产生构建和代码生成产物，未纳入交付包']})
write('SECURITY-REPORT.json',{credentialsCollected:false,realTransactionExecuted:false,realApprovalExecuted:false,browserTest:'Chromium loopback, API 503, no provider',packaging:'explicit allowlist'})
write('README.zh-CN.md',`# SyncNode R5.48 v1.5.1
本机已应用。source 保留 v1.5.0 改动文件并包含本次增量，需已有工程及依赖。不要重复套用补丁。
在 packages/syncnode-v2.4 运行 node --test test-v25/unified151.test.mjs，需本机 Playwright Chromium。双击 Start-LAB-150.cmd 可运行现有 Mock 实验。
报告中的 before 是重新执行的 v1.5.0 基线，after 是增量回归。原始输出保留在交付目录 local，未打入 ZIP。具体限制见 IMPLEMENTATION-REPORT.json。禁止据此作生产发布判断。
`)
write('ROLLBACK.md','在仓库外空目录 git init，按相对路径复制 changed 的当前文件并核对 post。使用 git -c core.autocrlf=false apply -R 指定本包 SOURCE-DIFF.patch 的绝对路径。核对 orig 后仅还原本次涉及的文件，新增测试如有后续修改请保留。原件位于 local/before。')
const dep=require('./extracted/DEPENDENCY-MANIFEST.json')
for(const [f,data] of Object.entries(dep.dependencies))if(hash(f)!==data.lockHash)throw Error(f)
write('DEPENDENCY-MANIFEST.json',{...dep,browser:'playwright (workspace)'})
const names=fs.readdirSync(d).filter(n=>/\.(json|md|patch)$/.test(n)).concat(files.map(f=>prefix+f)).sort()
write('SHA256SUMS',names.map(n=>hash(d+'/'+n)+'  '+n+'\n').join(''))
cp.execFileSync('tar.exe',['-a','-cf',name+'.zip','SHA256SUMS',...names],{cwd:d})
const unpack=w+'/unpack'
fs.mkdirSync(unpack,{recursive:true})
cp.execFileSync('tar.exe',['-xf',d+'/'+name+'.zip'],{cwd:unpack})
for(let n of [...names,'SHA256SUMS'])if(hash(unpack+'/'+n)!==hash(d+'/'+n))throw Error(n)
const sha=hash(d+'/'+name+'.zip')
write(name+'.zip.sha256',sha+'  '+name+'.zip\n')
console.log({sha,changed,items:names.length+1,tests:final.length})



