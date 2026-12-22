import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {canonical} from './policy.mjs';

// Own tables/file, never migrate the existing wallet, recovery or sponsor ledgers.
export function openWorkflowStore(file=':memory:') {
 if(file!==':memory:')fs.mkdirSync(path.dirname(path.resolve(file)),{recursive:true});
 const db=new DatabaseSync(file);db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS wf25_workflows(id TEXT PRIMARY KEY,owner TEXT NOT NULL,active_owner TEXT UNIQUE,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS wf25_operations(id TEXT PRIMARY KEY,workflow TEXT NOT NULL,kind TEXT NOT NULL,request_hash TEXT NOT NULL,state TEXT NOT NULL,owner_slot TEXT UNIQUE,amount TEXT NOT NULL,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS wf25_approvals(hash TEXT PRIMARY KEY,workflow TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS wf25_device_nonces(device TEXT NOT NULL,nonce TEXT NOT NULL,workflow TEXT NOT NULL,PRIMARY KEY(device,nonce));
 CREATE TABLE IF NOT EXISTS wf52_contexts(id TEXT PRIMARY KEY,workflow TEXT NOT NULL UNIQUE,state TEXT NOT NULL,data TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS wf52_counters(credential TEXT PRIMARY KEY,counter INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS wf25_migrations(id TEXT PRIMARY KEY,state TEXT NOT NULL,data TEXT NOT NULL);`);
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}};
 const get=id=>{const row=db.prepare('SELECT data FROM wf25_workflows WHERE id=?').get(id);return row?JSON.parse(row.data):null;};
 const operation=id=>{const row=db.prepare('SELECT data,state FROM wf25_operations WHERE id=?').get(id);return row?{...JSON.parse(row.data),state:row.state}:null;};
 const update=(id,fn)=>transaction(()=>{const row=get(id);if(!row)throw Error('Unknown workflow');const next=fn(row);db.prepare('UPDATE wf25_workflows SET data=? WHERE id=?').run(canonical(next),id);return next;});
 return {
  migration(id){const r=db.prepare('SELECT state,data FROM wf25_migrations WHERE id=?').get(id);return r?{...JSON.parse(r.data),status:r.state}:null;},
  createMigration(row){db.prepare('INSERT INTO wf25_migrations VALUES(?,?,?)').run(row.id,row.status,canonical(row));},
  changeMigration(id,expected,status,patch={}){return transaction(()=>{const r=db.prepare('SELECT state,data FROM wf25_migrations WHERE id=?').get(id);if(!r||!expected.includes(r.state))throw Error('Migration already consumed');const row={...JSON.parse(r.data),...patch,status};db.prepare('UPDATE wf25_migrations SET state=?,data=? WHERE id=?').run(status,canonical(row),id);return row;});},
  counterStore:{get(id){return db.prepare('SELECT counter FROM wf52_counters WHERE credential=?').get(id)?.counter||0;},advance(id,expected,next){return transaction(()=>{const old=db.prepare('SELECT counter FROM wf52_counters WHERE credential=?').get(id)?.counter||0;if(old>expected||(old>0&&next<=old))throw Error('Passkey counter changed or replayed');db.prepare('INSERT INTO wf52_counters VALUES(?,?) ON CONFLICT(credential) DO UPDATE SET counter=excluded.counter').run(id,next);});}},
  context(id){const r=db.prepare('SELECT data FROM wf52_contexts WHERE id=? OR workflow=?').get(id,id);return r?JSON.parse(r.data):null;},
  createContext(c){db.prepare('INSERT INTO wf52_contexts VALUES(?,?,?,?)').run(c.id,c.workflowId,c.status,canonical(c));return c;},
  changeContext(id,expected,status,patch={}){return transaction(()=>{const r=db.prepare('SELECT data,state FROM wf52_contexts WHERE id=?').get(id);if(!r||!expected.includes(r.state))throw Error('Authorization already claimed or state changed');const old=JSON.parse(r.data),out={...old,...patch,status};db.prepare('UPDATE wf52_contexts SET state=?,data=? WHERE id=?').run(status,canonical(out),id);return out;});},
  get,operation,update,
  currentWorkflowId(owner){return db.prepare('SELECT id FROM wf25_workflows WHERE active_owner=?').get(owner)?.id??null;},
  operations(workflow){return db.prepare('SELECT id FROM wf25_operations WHERE workflow=? ORDER BY rowid').all(workflow).map(r=>operation(r.id));},
  create(row){db.prepare('INSERT INTO wf25_workflows VALUES(?,?,?,?)').run(row.id,row.plan.walletAddress,row.plan.walletAddress,canonical(row));return get(row.id);},
  consumeApproval(hash,workflow){return transaction(()=>{const old=db.prepare('SELECT workflow FROM wf25_approvals WHERE hash=?').get(hash);if(old){if(old.workflow!==workflow)throw Error('Approval replayed');return;}db.prepare('INSERT INTO wf25_approvals VALUES(?,?)').run(hash,workflow);});},
  consumeDeviceNonce(device,nonce,workflow){return transaction(()=>{const old=db.prepare('SELECT workflow FROM wf25_device_nonces WHERE device=? AND nonce=?').get(device,nonce);if(old){if(old.workflow!==workflow)throw Error('Device approval replayed');return;}db.prepare('INSERT INTO wf25_device_nonces VALUES(?,?,?)').run(device,nonce,workflow);});},
  retire(id){return transaction(()=>{const row=get(id);if(!row)throw Error('Unknown workflow');if(db.prepare("SELECT id FROM wf25_operations WHERE workflow=? AND state NOT IN ('COMPLETED','REJECTED')").get(id))throw Error('Resolve pending operations before retiring');row.revokedAt=Date.now();row.state='FAILED';row.failure='LOCALLY_REVOKED';db.prepare('UPDATE wf25_workflows SET active_owner=NULL,data=? WHERE id=?').run(canonical(row),id);return row;});},
  reserve({id,workflow,kind,requestHash,owner,amount='0',policy,data={}}){return transaction(()=>{
   const old=operation(id);if(old){if(old.requestHash!==requestHash||old.workflow!==workflow||old.kind!==kind)throw Error('Request ID reused with different terms');return old;}
   const wf=get(workflow);if(!wf||wf.revokedAt)throw Error('Workflow unavailable');
   if(kind==='TRANSFER'){
    const rows=db.prepare("SELECT amount FROM wf25_operations WHERE workflow=? AND kind='TRANSFER'").all(workflow);
    const total=rows.reduce((n,r)=>n+BigInt(r.amount),0n);
    if(rows.length>=policy.maxExecutions||total+BigInt(amount)>BigInt(policy.maxTotal))throw Error('Standing budget exhausted');
   }
   const op={id,workflow,kind,requestHash,amount,...data,state:'RESERVED'};
   db.prepare('INSERT INTO wf25_operations VALUES(?,?,?,?,?,?,?,?)').run(id,workflow,kind,requestHash,'RESERVED',owner,amount,canonical(op));return op;
  });},
  setOperation(id,expected,next,patch={}){return transaction(()=>{
   const old=operation(id);if(!old||!expected.includes(old.state))throw Error('Operation already claimed or state changed');
   const out={...old,...patch,state:next};
   const release=['COMPLETED','REJECTED'].includes(next);
   db.prepare('UPDATE wf25_operations SET state=?,owner_slot=CASE WHEN ? THEN NULL ELSE owner_slot END,data=? WHERE id=? AND state=?').run(next,release?1:0,canonical(out),id,old.state);return out;
  });},
  close(){db.close();},
 };
}
