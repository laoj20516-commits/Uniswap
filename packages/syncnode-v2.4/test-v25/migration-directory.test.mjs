import test from 'node:test';
import assert from 'node:assert/strict';
import {selectDirectoryBackup} from '../web/v25/migration-directory.mjs';
const backup={version:3,crypto:{cipher:'aes-128-ctr',kdf:'scrypt'}};
const file=(name,value=backup,size=100)=>({kind:'file',name,getFile:async()=>({name,size,text:async()=>JSON.stringify(value)})});
const directory=entries=>({async *values(){yield* entries;}});
test('finds only a direct encrypted V3 candidate; discovery does not decrypt or traverse directories',async()=>{
 const nested={kind:'directory',name:'private',getFile(){throw Error('must not traverse');}};
 const result=await selectDirectoryBackup(directory([nested,file('notes.json',{version:1}),file('selected.JSON')]));
 assert.equal(result.name,'selected.JSON');
});
test('rejects ambiguous backup selection',async()=>{
 await assert.rejects(selectDirectoryBackup(directory([file('a.json'),file('b.json')])),/多个/);
});
test('ignores plaintext, oversized, mixed crypto and unsupported candidates',async()=>{
 for(const entry of [file('a.json',{...backup,password:'forbidden'}),file('a.json',backup,65537),file('a.json',{...backup,Crypto:backup.crypto}),file('a.json',{version:3,crypto:{cipher:'aes-256-gcm',kdf:'scrypt'}})]){
  await assert.rejects(selectDirectoryBackup(directory([entry])),/没有找到/);
 }
});
test('bounds enumeration and handles revoked directory access without fallback scanning',async()=>{
 await assert.rejects(selectDirectoryBackup(directory(Array.from({length:129},()=>({kind:'directory'})))),/过多/);
 await assert.rejects(selectDirectoryBackup({async *values(){throw Error('access revoked');}}),/access revoked/);
});
