const {spawnSync}=require('child_process'),fs=require('fs'),a='automation/tron-wallet-adapter',stage=process.argv[2],out={};
for(let [name,args] of Object.entries({lab:['--test','test-v25/lab-mock-api.test.mjs','test-v25/lab-mock-api.at01-at40.test.mjs'],ui:['--test',...['device-binding-ui','diagnostics','boot-shell','fix01-state-consistency','fix04-state-semantics'].map(n=>'automation/r548/tests/'+n+'.test.mjs'),a+'/test/read-only.test.mjs',...(true?['test-v25/unified150.test.mjs','test-v25/unified151.test.mjs','test-v25/unified152.test.mjs']:[])]})){
let r=spawnSync(process.execPath,args,{timeout:120000,encoding:'utf8'});fs.writeFileSync(__dirname+'/'+stage+name+'.txt',r.stdout+r.stderr);out[name]={args,exit:r.status,summary:r.stdout.split('\n').filter(l=>/^# (pass|fail|tests|skipped|cancelled)/.test(l))}}
console.log(out);fs.writeFileSync(__dirname+'/'+stage+'.json',JSON.stringify(out))


