import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
for (const commit of [false,true]) test(`synthetic database abrupt exit: committed=${commit}`,()=>{
 const dir=mkdtempSync(join(tmpdir(),'sqlite-crash-')); const path=join(dir,'fixture.sqlite');
 try {
  const db=new DatabaseSync(path);db.exec('CREATE TABLE fixture(value INTEGER); INSERT INTO fixture VALUES(1)');db.close();
  const child=spawnSync(process.execPath,['--input-type=module','-e',`import {DatabaseSync} from 'node:sqlite'; const db=new DatabaseSync(process.argv[1]); db.exec('BEGIN; UPDATE fixture SET value=2; ${commit?'COMMIT;':''}'); import {writeSync} from 'node:fs'; writeSync(1,'AT_CRASH'); process.kill(process.pid,'SIGKILL');`,path],{timeout:10000});
  assert.ifError(child.error);
  assert.equal(child.stdout.toString(),'AT_CRASH');
  if (process.platform==='win32') assert.equal(child.status,1,child.stderr.toString());
  else assert.equal(child.signal,'SIGKILL');
  const reopened=new DatabaseSync(path);try{assert.equal(reopened.prepare('SELECT value FROM fixture').get().value,commit?2:1);assert.equal(reopened.prepare('PRAGMA integrity_check').get().integrity_check,'ok');}finally{reopened.close();}
 }finally{rmSync(dir,{recursive:true,force:true});}
});

