// S07: disable one session-security check at a time and require the S07 suites to fail. Restores every file.
// Usage (from packages/syncnode-v2.4): node work/s07/mutate-s07.mjs > work/s07/mutation-s07.log
import fs from 'node:fs';import {spawnSync} from 'node:child_process';
const WF='server/v25-workflow.mjs',KV='../sync-node-tron/scripts/unified-workflow/owner-key-vault.mjs',TH='../sync-node-tron/scripts/unified-workflow/owner-unlock-throttle.mjs';
const SUITES=['test-v25/session-security-s07.test.mjs','../sync-node-tron/test-node/owner-unlock-throttle.test.mjs'];
const mutants=[
 ['SS-1 logout leaves the Owner unlocked',WF,[[`'logout');lockOwnerUnlocks(req.walletSession.owner);`,`'logout');`]]],
 ['SS-2 session end ignores account vaults',WF,[[`accountVaults?.peek?.(owner)?.vault.lockPasswordOwner?.(owner);`,``]]],
 ['SS-3 auth trusts a session closed during the authority read',WF,[[`  if(sessions.get(key)!==session||session.revokedAt||session.expiresAt<=now())return res.status(401).json({error:'Wallet session required'});`,``]]],
 ['SS-4 authority change keeps the unlock',WF,[[`endSession(key,session,'authority_changed');lockOwnerUnlocks(session.owner);`,`endSession(key,session,'authority_changed');`]]],
 ['SS-5 expiry keeps the unlock',WF,[[`&&![...sessions.values()].some(o=>o.owner===s.owner))lockOwnerUnlocks(s.owner);`,`&&false)lockOwnerUnlocks(s.owner);`]]],
 ['SS-6 expiry ignores the Owner\'s other sessions',WF,[[`&&![...sessions.values()].some(o=>o.owner===s.owner))lockOwnerUnlocks(s.owner);`,`)lockOwnerUnlocks(s.owner);`]]],
 ['SS-7 refused password login keeps its unlock',WF,[[`const refuse=(reason,error)=>{ownerVault.lockPassword(unlocked.unlockToken);`,`const refuse=(reason,error)=>{`]]],
 ['SS-8 logout does not end the session',WF,[[`app.delete('/api/session',auth,(req,res)=>{endSession(hash(req.get('authorization').slice(7)),req.walletSession,'logout');`,`app.delete('/api/session',auth,(req,res)=>{(0,'logout');`]]],
 ['SS-9 audit writes the bearer token',WF,[[`sessionAudit({event:'session_opened',method:rc2?'RC2':pairId?'WALLETCONNECT':'WALLET_SIGNATURE',owner:`,`sessionAudit({event:'session_opened',method:rc2?'RC2':pairId?'WALLETCONNECT':'WALLET_SIGNATURE',bearer:token,owner:`]]],
 ['SS-10 login rejections are not audited',WF,[[`const refuse=(reason,error)=>{sessionAudit({event:'session_login_rejected'`,`const refuse=(reason,error)=>{({event:'session_login_rejected'`]]],
 ['TH-1 vault bypasses the throttle',KV,[[`unlocked=await unlockThrottle.run(()=>unlockWithPassword({`,`unlocked=await (async f=>f())(()=>unlockWithPassword({`]]],
 ['TH-2 throttle never blocks',TH,[[`if(failures>=freeFailures)blockedUntil=`,`if(false)blockedUntil=`]]],
 ['TH-3 throttle runs the KDF while blocked',TH,[[`if(wait>0)throw reject('UNLOCK_THROTTLED'`,`if(false)throw reject('UNLOCK_THROTTLED'`]]],
 ['TH-4 throttle allows parallel attempts',TH,[[`if(busy)throw`,`if(false)throw`]]],
 ['TH-5 a right password does not reset the count',TH,[[`failures=0;blockedUntil=0;`,``]]],
];
const originals=new Map();
const restore=()=>{for(const [f,s] of originals)fs.writeFileSync(f,s);};
process.on('exit',restore);process.on('SIGINT',()=>process.exit(130));
let survived=0;
const only=process.argv[2];
const selected=mutants.filter(([label])=>!only||label.startsWith(only));
for(const [label,file,edits] of selected){
 if(!originals.has(file))originals.set(file,fs.readFileSync(file,'utf8'));
 let src=originals.get(file);
 for(const [from,to] of edits){const n=src.split(from).length-1;if(n!==1)throw Error(`${label}: expected one match, found ${n}`);src=src.replace(from,()=>to);}
 fs.writeFileSync(file,src);
 const r=spawnSync(process.execPath,['--test',...SUITES],{encoding:'utf8',maxBuffer:64*1024*1024});
 fs.writeFileSync(file,originals.get(file));
 const fail=Number(/^# fail (\d+)/m.exec(r.stdout)?.[1]??-1),failed=[...r.stdout.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map(m=>m[1]).filter(n=>!/^S07 session security on one/.test(n));
 const caught=fail>0;if(!caught)survived++;
 console.log(`${caught?'CAUGHT  ':'SURVIVED'} ${label} (fail ${fail})`);for(const n of failed.slice(0,6))console.log('   not ok - '+n);
}
restore();
console.log(`\n${selected.length-survived}/${selected.length} mutants caught`);
process.exitCode=survived?1:0;
