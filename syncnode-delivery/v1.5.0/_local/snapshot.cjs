const fs=require('fs'),crypto=require('crypto'),path=require('path'),w=__dirname;
const files=['package.json','package-lock.json','server/lab/mock-lab-service.mjs',...['','-v1.1','-v1.2'].flatMap(s=>['src/main.jsx','package.json','package-lock.json'].map(f=>'automation/tron-wallet-adapter'+s+'/'+f)),...['service-worker.js','r548-executor-page.js','r548-executor-boot.js','tronlink-migration-ready.html','device-binding-ui.js','index.html','vue-shell-app.js'].map(f=>'web/pwa/'+f)];
let hashes={};for(let f of files){let dst=w+'/before/'+f;fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(f,dst,1);hashes[f]=crypto.createHash('sha256').update(fs.readFileSync(dst)).digest('hex')}
fs.writeFileSync(w+'/original.json',JSON.stringify(hashes,null,2))
