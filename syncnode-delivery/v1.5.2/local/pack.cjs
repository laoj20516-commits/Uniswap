const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto')
const d=path.dirname(__dirname),local=__dirname,lab='automation/offline-lab152/',prefix='source/packages/syncnode-v2.4/'
const name='SyncNode-R5.48-v1.5.2-Offline-Lab-Integrated'
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')
const write=(f,v)=>fs.writeFileSync(d+'/'+f,typeof v==='string'?v:JSON.stringify(v,null,2)+'\n')
const copy=(a,b)=>{fs.mkdirSync(path.dirname(b),{recursive:true});fs.copyFileSync(a,b)}
const list=p=>fs.readdirSync(p,{recursive:true,withFileTypes:true}).filter(f=>f.isFile()).map(f=>path.relative(p,path.join(f.parentPath,f.name)).replaceAll('\\','/'))
const before=list(local+'/before').filter(f=>!f.startsWith(lab))
const added=['Start-LAB-152.cmd','Test-LAB-152.cmd','test-v25/unified152.test.mjs',...list(lab).filter(f=>/^(?:src|web|fixtures|tests)\//.test(f)&&/\.(ts|mjs|js|html|css)$/.test(f)||/^(package.json|playwright.config.ts|tsconfig.json|runtime.mjs|runtime.d.mts|verify.mjs|README.md)$/.test(f)).map(f=>lab+f)]
const files=[...before,...added,'server/lab/mock-lab-service.mjs']
const post={},original={}
for(const f of files){
 if(before.includes(f)){
  original[f]=hash(local+'/before/'+f)
  copy(local+'/before/'+f,local+'/diff/a/'+f)
 }
 post[f]=hash(f)
 copy(f,d+'/'+prefix+f)
 if(f!=='server/lab/mock-lab-service.mjs')copy(f,local+'/diff/b/'+f)
}
const git=(cwd,...args)=>cp.execFileSync('git',['-c','core.autocrlf=false',...args],{cwd})
git(local+'/diff','init','-q')
const patch=cp.spawnSync('git',['-c','core.autocrlf=false','diff','--no-prefix','--binary','--no-index','a','b'],{cwd:local+'/diff',maxBuffer:2000000})
if(patch.status!==1)throw Error('diff')
fs.writeFileSync(d+'/SOURCE-DIFF.patch',patch.stdout)
const verify=local+'/verify'
fs.cpSync(local+'/diff/a',verify,{recursive:true})
git(verify,'init','-q')
for(const reverse of [false,true]){
 git(verify,'apply','--whitespace=nowarn',...(reverse?['-R']:[]),d+'/SOURCE-DIFF.patch')
 for(const f of [...before,...added])if((fs.existsSync(verify+'/'+f)?hash(verify+'/'+f):undefined)!==(reverse?original:post)[f])throw Error(f)
}
write('SOURCE-MANIFEST.json',{before,added,original,post,patchRoundTrip:true})
const read=n=>fs.readFileSync(local+'/'+n,'utf8')
const exit=n=>Number(read(n+'.exit').trim())
const tests=require('./verified.json')
const report=JSON.parse(fs.readFileSync(lab+'LAB-152-REPORT.json'))
write('LAB-152-REPORT.json',report)
const summary=n=>read(n).split(/\r?\n/).filter(t=>/^(# (tests|fail|pass|skipped)| +\d+ (passed|failed))/.test(t))
write('REGRESSION-REPORT.json',{main:tests,archive:summary('archive3.txt'),browser:summary('browser.txt'),combined:summary('combined.txt'),exit:Object.fromEntries(['scoped','build3','browser','combined','archive3'].map(n=>[n,exit(n)])),initial:{archive:summary('archive.txt'),main:require('./final.json'),tsc:exit('tsc')},priorIssues:['Windows child.signal was null. Verified marker, Windows exit and SQLite recovery.','SQLite row type guard added','Two timeout wording checks restored']})
write('SECURITY-REPORT.json',{scope:'LAB_ONLY',network:'loopback, synthetic RC4.2 transport',realWalletUsed:false,broadcast:false,holderAuthorizationReplaced:false,hostReceiptAvailable:false,sourceArchive:require('../ARCHIVE.json')})
write('IMPLEMENTATION-REPORT.json',{version:'1.5.2',sources:'RC3 fixture, RC3.1 matrix, RC4.2 stubbed block probe, shared Lab runtime from three crash/readiness variants, monorepo Mock Wallet',limits:['LAB 使用单实例内存状态，进程重启丢弃会话。仅供本机实验。','实验金库沿用 Mock 的配置及完整性标志。未验证真实密钥材料。','主机响应提示不能证明在线、送达、界面显示或持有人批准。真实超时根因未确认。','原归档 262 条清单已核对，未复制历史交付包或部署真实服务。']})
write('VERSION-LOCK.json',{node:process.version,pwa:'r548-v1.5.2',base:'1.5.1',packageVersion:require(path.resolve(lab+'package.json')).version})
write('DEPENDENCY-MANIFEST.json',{archiveDevDependencies:require(path.resolve(lab+'package.json')).devDependencies,rootLockHash:hash('../../yarn.lock'),packageLockHash:hash('package-lock.json'),installed:Object.fromEntries(['typescript','@playwright/test','playwright'].map(x=>[x,require(path.resolve('../../node_modules/'+x+'/package.json')).version]))})
write('ACCEPTANCE.json',{...require('../../v1.5.1/ACCEPTANCE.json'),scope:'offline only. Prior gate IDs remain unscored',productionE2ESuccess:false})
write('RELEASE-STATUS.json',{version:'1.5.2',scope:'OFFLINE_LAB_CANDIDATE',finalRelease:'BLOCKED',productionE2ESuccess:false})
write('README.zh-CN.md',`# SyncNode v1.5.2 离线实验
依赖现有 monorepo 的 Node、TypeScript、Playwright Chromium。源码已写入原工作区。请勿重复应用补丁。
在 packages/syncnode-v2.4 下双击 Start-LAB-152.cmd，打开 http://127.0.0.1:18783/ 。点击启动模拟流程，然后选择批准、拒绝或断开，等待 60 秒可观察超时。新一轮实验会重建内存状态。刷新实验状态可恢复当前进程的视图。导出的 JSON 不包含会话和请求标识。
Test-LAB-152.cmd 重新编译实验源码、生成合成场景结果并运行归档测试和 Playwright。测试端口为 18781 和 18782。自动化使用短等待窗口。报告写入 automation/offline-lab152/LAB-152-REPORT.json。
真实 PWA 的批准诊断单独运行。需同时更新服务端和静态页面，检查 /pwa/release.json 的 revision。未部署或重启任何生产服务。主工程测试命令见 REGRESSION-REPORT.json，args 前加 node。
本包为增量源码，仓库构建修复单列于 fix13-14。真实批准仍须持有人确认。请参阅 IMPLEMENTATION-REPORT.json。
`)
write('ROLLBACK.md','先核对 SOURCE-MANIFEST.json 中 post 哈希并备份后续改动。将 before 与 added 对应的当前文件按相对路径复制到仓库外的空目录，执行 git init，然后执行 git -c core.autocrlf=false apply -R 并指定 SOURCE-DIFF.patch 绝对路径。核对 original 后恢复原文件，仅移除本次新增且未被再次修改的文件。不要覆盖其他修改。')
const names=fs.readdirSync(d).filter(n=>/\.(json|md|patch)$/.test(n)).concat(files.map(f=>prefix+f)).sort()
write('SHA256SUMS',names.map(n=>hash(d+'/'+n)+'  '+n+'\n').join(''))
cp.execFileSync('tar.exe',['-a','-cf',name+'.zip','SHA256SUMS',...names],{cwd:d})
const unpack=local+'/unpacked'
fs.mkdirSync(unpack,{recursive:true})
cp.execFileSync('tar.exe',['-xf',d+'/'+name+'.zip'],{cwd:unpack})
for(const f of [...names,'SHA256SUMS'])if(hash(unpack+'/'+f)!==hash(d+'/'+f))throw Error(f)
const sha=hash(d+'/'+name+'.zip')
write(name+'.zip.sha256',sha+'  '+name+'.zip\n')
console.log({sha,changed:before.length,added:added.length,verified:names.length+1})

