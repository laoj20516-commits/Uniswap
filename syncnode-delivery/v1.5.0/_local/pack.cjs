const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto')
const w=__dirname,d=path.dirname(w),orig=require('./original.json'),v='SyncNode-R5.48-v1.5.0-Unified-Interaction-Integrated';
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const write=(f,x)=>fs.writeFileSync(d+'/'+f,typeof x==='string'?x:JSON.stringify(x,null,2)+'\n')
const copy=(src,dst)=>{fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(src,dst)}
const added=['Start-LAB-150.cmd','test-v25/unified150.test.mjs','web/pwa/interaction.js','server/lab/unified150.mjs']
const changed=Object.keys(orig).filter(f=>hash(f)!==orig[f])
const files=[...changed,...added],out='source/packages/syncnode-v2.4/';
const post={};
for(const f of files){
 if(orig[f])copy(w+'/before/'+f,w+'/patch/a/'+f)
 copy(f,w+'/patch/b/'+f);copy(f,d+'/'+out+f);post[f]=hash(f)
}
let diff=cp.spawnSync('git',['-c','core.autocrlf=false','diff','--no-index','--no-prefix','--binary','a','b'],{cwd:w+'/patch'})
if(diff.status!==1)throw Error(diff.stderr.toString())
fs.writeFileSync(d+'/SOURCE-DIFF.patch',diff.stdout)
const verify=w+'/verify-patch'
fs.cpSync(w+'/patch/a',verify,{recursive:true})
for(let reverse of [false,true]){
 cp.execFileSync('git',['-c','core.autocrlf=false','apply','--whitespace=nowarn',...(reverse?['-R']:[]),d+'/SOURCE-DIFF.patch'],{cwd:verify})
 for(const f of files)if((fs.existsSync(verify+'/'+f)?hash(verify+'/'+f):undefined)!==(reverse?orig:post)[f])throw Error(f)
}
const deps={}
for(const f of Object.keys(orig).filter(f=>f.endsWith('package-lock.json'))){
 const lock=JSON.parse(fs.readFileSync(f)),p=JSON.parse(fs.readFileSync(f.replace('-lock','')))
 deps[f]={version:p.version,engines:p.engines,dependencies:p.dependencies,devDependencies:p.devDependencies,lockfileVersion:lock.lockfileVersion,lockHash:hash(f),lockedEntries:Object.keys(lock.packages).length}
}
const before=require('./before.json'),after=require('./after.json'),exit=name=>Number(fs.readFileSync(w+'/'+name+'.exit','utf8').trim())
const failed=Object.values(after).some(t=>t.exit!==0)||exit('build')!==0||exit('check')!==0
write('SOURCE-MANIFEST.json',{root:'packages/syncnode-v2.4',scope:'修改前文件和依赖描述文件，新增文件仅有修改后哈希',original:orig,post})
write('DEPENDENCY-MANIFEST.json',{unchanged:true,dependencies:deps,testEnvironment:'monorepo jsdom and existing adapter node_modules'})
write('VERSION-LOCK.json',{delivery:v,pwa:'r548-v1.5.0',server:'V2.5',node:process.version,npm:'10.9.2',packageVersionsChanged:false,engineWarning:'Local Node below adapter declared range'})
write('IMPLEMENTATION-REPORT.json',{changed,added,patchRoundTrip:true,changes:['Account 空值保护、异步错误状态、稳定回调、错误边界重挂载','PWA 单页互斥、待批准请求去重、失效清理、账户变化重载、G3/G4/G5 摘要、版本核对','KeyVault 展示要求配置、归属和完整性同时满足','服务端静态资源优先级、缓存隔离、独立 Mock 实验及回归测试'],limits:['未取得真机 React 堆栈，已验证合成异常','页面刷新不持久化 Owner 令牌，账户级状态需要重新连接','去重限当前页面及实验进程，未验证跨标签、跨刷新去重','未执行真机 Service Worker 升级或真实钱包确认']})
write('REGRESSION-REPORT.json',{before,after,build:{cmd:'npm run build',adapter:'automation/tron-wallet-adapter',scope:'isolated copy',exit:exit('build')},types:{cmd:'tsc --allowJs --checkJs --noEmit --skipLibCheck --types node --target es2022 --module esnext --moduleResolution bundler web/pwa/interaction.js server/lab/unified150.mjs',initial:exit('types'),retryWithNode:exit('full'),final:exit('check')},rawLocalOnly:'_local/{beforelab,beforeui,afterlab,afterui,build,types,full,check}.txt',notRun:['monorepo build and full typecheck','adapter v1.1/v1.2 builds','real wallet, production API, chain and device E2E']})
write('SECURITY-REPORT.json',{broadcastExecuted:false,productionAuthorizationExecuted:false,realWalletSecretsUsed:false,lab:'in-memory createMockLabService, LAB-001, LAB-DEVICE-001, virtual ledger, local JSON',packagePolicy:'explicit source allowlist, no local backups or raw logs',auditScope:'targeted offline regression only'})
const gates={}
for(const [p,n] of [['C',30],['U',32],['G',28]])for(let i=1;i<=n;i++)gates[p+String(i).padStart(2,'0')]='NOT_RUN'
write('ACCEPTANCE.json',{gates,reason:'保留编号。未确认对应验收定义，未将离线测试映射为门禁通过。',offline:failed?'FAILED':'PASSED',field:'NOT_RUN'})
write('RELEASE-STATUS.json',{version:v,FINAL_RELEASE:'BLOCKED',PRODUCTION_E2E_SUCCESS:false,productionReady:false,reason:'真机、完整门禁及部署版本待核验'})
write('ROLLBACK.md',`# 回滚
在仓库外创建空目录，运行 git init 后，将 packages/syncnode-v2.4 中 post 清单列出的文件按相对路径复制到该目录，在此执行补丁。先核对 SOURCE-MANIFEST.json 的 post，若有后续修改，请先备份并逐项合并。
将 $patch 设为 SOURCE-DIFF.patch 的绝对路径。先运行 git -c core.autocrlf=false apply --check -R $patch，通过后运行 git -c core.autocrlf=false apply -R $patch。
核对 original 哈希后，将还原的文件复制回原工程，移除本次新增且未再修改的四个文件。重启原服务并刷新 PWA。交付目录 _local/before 保留原件，不进入 ZIP。实验导出的 LAB-REPORT.json 独立于源码补丁。
`)
write('README.zh-CN.md',`# ${v}
本包按原工程相对路径提供增量源码。需要原有 V2.5、R5.48 工作区和依赖。本机修改已经写入，勿重复应用。
其他相同基线请在仓库外空目录运行 git init，按原相对路径复制 changed 中列出的原件，避开仓库行尾转换。先运行 git -c core.autocrlf=false apply --check $patch，确认无冲突后去掉 --check 执行。按 post 核对哈希后复制回 packages/syncnode-v2.4。$patch 为补丁绝对路径。
双击 Start-LAB-150.cmd 仅运行内存 Mock，输出当前目录 LAB-REPORT.json，每次重新生成。批准、拒绝和超时分别使用不同合成请求。实验不连接生产接口。
复测命令见 REGRESSION-REPORT.json，args 前加 node。React 主适配器使用 npm run build。服务端与页面需同时更新，重新加载服务后检查 /pwa/release.json，版本冲突请联网刷新。刷新后重新连接以获取账户状态。
本包未部署，未做真机验收。详细限制见 IMPLEMENTATION-REPORT.json 和 ACCEPTANCE.json。
`)
copy('LAB-REPORT.json',d+'/LAB-REPORT.json')
const names=fs.readdirSync(d).filter(n=>n!=='_local'&&n!=='source'&&!n.includes('.zip')&&n!=='SHA256SUMS').concat(files.map(f=>out+f)).sort()
write('SHA256SUMS',names.map(n=>hash(d+'/'+n)+'  '+n+'\n').join(''))
cp.execFileSync('tar.exe',['-a','-cf',v+'.zip','SHA256SUMS',...names],{cwd:d})
const unpack=w+'/unpack'
fs.mkdirSync(unpack,{recursive:true})
cp.execFileSync('tar.exe',['-xf',d+'/'+v+'.zip'],{cwd:unpack})
for(let n of [...names,'SHA256SUMS'])if(hash(unpack+'/'+n)!==hash(d+'/'+n))throw Error(n)
const sha=hash(d+'/'+v+'.zip')
write(v+'.zip.sha256',sha+'  '+v+'.zip\n')
console.log({sha,changed:changed.length,added:added.length,items:names.length+1,failed})


