import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {Lab} from '../dist/lab.js';
const moduleUrl=new URL('../dist/lab.js',import.meta.url).href;
for(const commit of [false,true]) test(`application ledger crash recovery: committed=${commit}`,()=>{
 const dir=mkdtempSync(join(tmpdir(),'lab-app-crash-')); const path=join(dir,'lab.sqlite');
 try {
  const initial=new Lab(path);initial.db.close();
  const script=`import {Lab} from ${JSON.stringify(moduleUrl)}; const lab=new Lab(process.argv[1]); lab.db.exec('BEGIN'); lab.db.prepare('UPDATE account SET balance=975 WHERE id=1').run(); lab.log('SYNTHETIC_CRASH_FIXTURE'); ${commit?"lab.db.exec('COMMIT');":''} import {writeSync} from 'node:fs'; writeSync(1,'AT_CRASH'); process.kill(process.pid,'SIGKILL');`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',script,path],{timeout:10000});
  assert.ifError(child.error);
  assert.equal(child.stdout.toString(),'AT_CRASH');
  if (process.platform==='win32') assert.equal(child.status,1,child.stderr.toString());
  else assert.equal(child.signal,'SIGKILL');
  const lab=new Lab(path);try {
   assert.equal(lab.balance(),commit?975:1000);
   assert.equal(lab.audit().valid,true);
   assert.equal(lab.audit().rows.filter(r=>JSON.parse(r.body).event==='SYNTHETIC_CRASH_FIXTURE').length,commit?1:0);
   assert.equal(lab.db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
   assert.equal(lab.status().connected,false);assert.equal(lab.status().authenticated,false);assert.equal(lab.status().active,false);
  }finally{lab.db.close();}
 }finally{rmSync(dir,{recursive:true,force:true});}
});

