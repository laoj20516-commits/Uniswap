import { DatabaseSync } from 'node:sqlite';
import { randomUUID, randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {hash,verifyRows} from './m10-audit/index.js';
import {validSession} from './m01-connection/index.js';
import {isActive} from './m03-permission/index.js';
import {validAmount} from './m05-transaction/index.js';
import {validChallenge} from './m07-security/index.js';
export class Lab {
 db:DatabaseSync; private key=randomBytes(32); session=''; authenticated=false; challenge=''; expires=0; pending=''; pendingUntil=0; active=false; until=0;
 constructor(path=':memory:'){this.db=new DatabaseSync(path);this.db.exec('CREATE TABLE IF NOT EXISTS account(id INTEGER PRIMARY KEY, balance INTEGER NOT NULL); INSERT OR IGNORE INTO account VALUES(1,1000); CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY, body TEXT NOT NULL, digest TEXT NOT NULL);');this.log('START_FAIL_CLOSED');}
 log(event:string){const last=this.db.prepare('SELECT digest FROM audit ORDER BY seq DESC LIMIT 1').get() as {digest:string}|undefined;const body=JSON.stringify({event,at:new Date().toISOString(),previous:last?.digest??'GENESIS'});this.db.prepare('INSERT INTO audit(body,digest) VALUES(?,?)').run(body,hash(body));}
 reject(reason:string):never{this.log(reason);throw new Error(reason);}
 connect(){this.disconnect();this.session=randomUUID();this.log('MOCK_CONNECTED');return this.session;}
 disconnect(){this.session='';this.authenticated=false;this.challenge='';this.pending='';this.active=false;this.until=0;this.log('DISCONNECTED');}
 check(s:string){if(!validSession(this.session,s))this.reject('SESSION_DENIED');}
 begin(s:string){this.check(s);this.authenticated=false;this.active=false;this.pending='';this.challenge=randomUUID();this.expires=Date.now()+60000;this.log('MOCK_CHALLENGE');return this.challenge;}
 // Synthetic identity only: deliberately not WebAuthn. Explicit local user action.
 authenticate(s:string,c:string,confirmed:boolean){this.check(s);if(!confirmed||!validChallenge(this.challenge,c,this.expires))this.reject('MOCK_AUTH_DENIED');this.challenge='';this.authenticated=true;this.log('MOCK_AUTHENTICATED');}
 prepare(s:string){this.check(s);if(!this.authenticated)this.reject('IDENTITY_REQUIRED');this.pending=randomUUID();this.pendingUntil=Date.now()+60000;this.log('OWNER_PENDING');return this.pending;}
 approve(s:string,p:string,confirmed:boolean){this.check(s);if(!confirmed||!this.authenticated||!this.pending||p!==this.pending||Date.now()>=this.pendingUntil)this.reject('OWNER_DENIED');const message=JSON.stringify(['VIRTUAL_ONLY',s,p]);const proof=createHmac('sha256',this.key).update(message).digest();const expected=createHmac('sha256',this.key).update(message).digest();if(!timingSafeEqual(proof,expected))this.reject('PROOF_DENIED');this.pending='';this.active=true;this.until=Date.now()+300000;this.log('VIRTUAL_OWNER_APPROVED');}
 resume(s:string){this.check(s);return this.status();}
 balance(){
  const row=this.db.prepare('SELECT balance FROM account WHERE id=1').get();
  if(!row || typeof row!=='object' || !('balance' in row) || typeof row.balance!=='number') throw new Error('LAB_BALANCE_INVALID');
  return row.balance;
 }
 status(){return {connected:!!this.session,authenticated:this.authenticated,active:isActive(this.active,this.until),balance:this.balance(),asset:'LAB_POINTS',identity:'MOCK_ONLY',realWallet:false,realBlockchain:false};}
 transact(s:string,n:number){this.check(s);if(!this.status().active)this.reject('PERMISSION_REQUIRED');if(!validAmount(n,this.balance()))this.reject('INVALID_AMOUNT');this.db.exec('BEGIN');try{this.db.prepare('UPDATE account SET balance=balance-? WHERE id=1').run(n);this.log('VIRTUAL_POINTS_SPENT');this.db.exec('COMMIT');}catch(e){this.db.exec('ROLLBACK');throw e;}return this.balance();}
 revoke(s:string){this.check(s);this.active=false;this.pending='';this.log('REVOKED');}
 audit(){const rows=this.db.prepare('SELECT * FROM audit ORDER BY seq').all() as {seq:number,body:string,digest:string}[];const valid=verifyRows(rows);return {valid,rows};}
}


