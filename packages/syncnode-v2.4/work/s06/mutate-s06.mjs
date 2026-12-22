// S06-07: disable one security check at a time and require the rewritten suites to fail. Restores every file.
// Usage (from packages/sync-node-tron): node ../syncnode-v2.4/work/s06/mutate-s06.mjs > ../syncnode-v2.4/work/s06/mutation-s06.log
import fs from 'node:fs';import {spawnSync} from 'node:child_process';
const UA='scripts/unified-workflow/unified-authorization.mjs',OM='scripts/unified-workflow/owner-migration.mjs',KV='scripts/unified-workflow/owner-key-vault.mjs';
const SUITES=['test-node/unified-workflow-r52.test.mjs','test-node/unified-workflow-key-import.test.mjs'];
const mutants=[
 ['UA-1 authorize skips the device gate',UA,[[`   await deviceGate.verify(v.plan,deviceApproval);\n`,`\n`],[`fresh(current.c);await deviceGate.verify(current.v.plan,deviceApproval);`,`fresh(current.c);`]]],
 ['UA-2 authorize accepts a missing unlockToken check',UA,[[`if(typeof unlockToken!=='string'||!unlockToken)throw`,`if(false)throw`]]],
 ['UA-3 authorize accepts a Passkey body',UA,[[`if(response!==undefined&&unlockToken===undefined)throw`,`if(false)throw`]]],
 ['UA-4 authorize ignores the approved plan hash',UA,[[`if(planHash!==c.planHash||digest(approvedActions)!==digest(APPROVED_ACTIONS))throw Error('Explicit approval`,`if(digest(approvedActions)!==digest(APPROVED_ACTIONS))throw Error('Explicit approval`]]],
 ['OM-1 commit ignores the canonical consent',OM,[[`if(canonical(consent)!==canonical({migrationId:id`,`if(false&&canonical(consent)!==canonical({migrationId:id`]]],
 ['OM-2 commit ignores the device nonce binding',OM,[[`||deviceApproval.nonce!==p.session.nonce`,``]]],
 ['OM-3 commit skips the device gate',OM,[[`     await deviceGate.verify(row.plan,deviceApproval);`,`     `]]],
 ['OM-4 issue re-initializes a configured vault',OM,[[`if(vault.status().configured)throw reject();`,``]]],
 ['OM-5 issue accepts a decrypted key for another wallet',OM,[[`if(unlocked.address!==session.owner)throw reject();`,``]]],
 ['OM-6 commit accepts a Passkey response',OM,[[`if(response!==undefined)throw reject();`,``]]],
 ['KV-1 revoke ignores the requested owner',KV,[[`  async revokeWithUnlock(owner,unlockToken){\n   const v=held();if(hexAddress(owner)!==v.record.owner)throw reject('OWNER_VAULT_OWNER_MISMATCH','Owner KeyVault does not hold this wallet');`,`  async revokeWithUnlock(owner,unlockToken){\n   const v=held();`],[`  revokeOptions(owner){\n   const v=held();if(hexAddress(owner)!==v.record.owner)throw reject('OWNER_VAULT_OWNER_MISMATCH','Owner KeyVault does not hold this wallet');`,`  revokeOptions(owner){\n   const v=held();`]]],
 ['KV-2 revoke without a live unlock session',KV,[[`    sessions.require(unlockToken,{owner:v.record.owner,vaultId:v.record.vaultId});\n   }else{`,`   }else{`]]],
];
const originals=new Map();
const restore=()=>{for(const [f,s] of originals)fs.writeFileSync(f,s);};
process.on('exit',restore);process.on('SIGINT',()=>process.exit(130));
let survived=0;
const only=process.argv[2];
for(const [label,file,edits] of mutants.filter(([label])=>!only||label.startsWith(only))){
 if(!originals.has(file))originals.set(file,fs.readFileSync(file,'utf8'));
 let src=originals.get(file);
 for(const [from,to] of edits){const n=src.split(from).length-1;if(n!==1)throw Error(`${label}: expected one match, found ${n}`);src=src.replace(from,()=>to);}
 fs.writeFileSync(file,src);
 const r=spawnSync(process.execPath,['--test',...SUITES],{encoding:'utf8',maxBuffer:64*1024*1024});
 fs.writeFileSync(file,originals.get(file));
 const fail=Number(/^# fail (\d+)/m.exec(r.stdout)?.[1]??-1),failed=[...r.stdout.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map(m=>m[1]).filter(n=>!/^test-node/.test(n));
 const caught=fail>0;if(!caught)survived++;
 console.log(`${caught?'CAUGHT  ':'SURVIVED'} ${label} (fail ${fail})`);for(const n of failed.slice(0,6))console.log('   not ok - '+n);
}
restore();
const ran=mutants.filter(([label])=>!only||label.startsWith(only)).length;
console.log(`\n${ran-survived}/${ran} mutants caught`);
process.exitCode=survived?1:0;
