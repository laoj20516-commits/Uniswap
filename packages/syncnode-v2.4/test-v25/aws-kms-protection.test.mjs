import test from 'node:test';
import assert from 'node:assert/strict';
import {createAwsKmsProtection} from '../server/aws-kms-protection.mjs';

const keyArn='arn:aws:kms:us-east-1:123456789012:key/12345678-1234-1234-1234-123456789abc';
const config={region:'us-east-1',keyArn},binding={owner:'wallet-A',vaultId:'vault',planHashes:['exact'],expiresAt:123456};
function fake({metadata={},encrypt={},decrypt={},error=null}={}){
 const calls=[];let plaintext;
 const client={destroyed:false,destroy(){this.destroyed=true;},async send(command,options){calls.push({name:command.constructor.name,input:command.input,options});if(error)throw Error(error);
 if(command.constructor.name==='DescribeKeyCommand')return {KeyMetadata:{Arn:keyArn,Enabled:true,KeyState:'Enabled',KeyUsage:'ENCRYPT_DECRYPT',KeySpec:'SYMMETRIC_DEFAULT',Origin:'AWS_KMS',...metadata}};
 if(command.constructor.name==='EncryptCommand')return {KeyId:keyArn,EncryptionAlgorithm:'SYMMETRIC_DEFAULT',CiphertextBlob:Buffer.from('ciphertext'),...encrypt};
 plaintext=Buffer.alloc(32,7);return {KeyId:keyArn,EncryptionAlgorithm:'SYMMETRIC_DEFAULT',Plaintext:plaintext,...decrypt};}};
 return {client,calls,get plaintext(){return plaintext;}};
}
test('real SDK commands pin key ARN, bind full context and wipe plaintext buffers',async()=>{
 const f=fake(),p=await createAwsKmsProtection(config,{client:f.client});
 const sealed=await p.protect(Buffer.alloc(32,7),binding),out=await p.unprotect(sealed,binding);
 assert.equal(out.length,32);assert.equal(out[0],7);assert.equal(f.plaintext.every(x=>x===0),true);
 assert.equal(f.calls[1].input.Plaintext.every(x=>x===0),true);assert.equal(f.calls[2].input.KeyId,keyArn);
 assert.deepEqual(f.calls[1].input.EncryptionContext,f.calls[2].input.EncryptionContext);
 assert.equal(f.calls[1].options.abortSignal instanceof AbortSignal,true);
 assert.doesNotMatch(JSON.stringify(sealed),/070707070707|Plaintext/);p.close();assert.equal(f.client.destroyed,true);
});
test('rejects aliases, foreign regions and request-supplied credentials/endpoints',async()=>{
 for(const cfg of [{...config,keyArn:'alias/key'},{...config,region:'eu-west-1'},{...config,endpoint:'https://evil.example'},{...config,credentials:{secretAccessKey:'forbidden'}}])await assert.rejects(createAwsKmsProtection(cfg,{client:fake().client}));
});
test('rejects disabled, wrong-use, imported or mismatched keys at initialization',async()=>{
 for(const metadata of [{KeyState:'Disabled'},{Enabled:false},{KeyUsage:'SIGN_VERIFY'},{Origin:'EXTERNAL'},{Arn:keyArn+'wrong'},{KeySpec:'RSA_2048'}]){const f=fake({metadata});await assert.rejects(createAwsKmsProtection(config,{client:f.client}));assert.equal(f.client.destroyed,true);}
});
test('rejects wrong binding, key, encoding and envelope fields before decrypt',async()=>{
 const f=fake(),p=await createAwsKmsProtection(config,{client:f.client}),sealed=await p.protect(Buffer.alloc(32),binding);
 for(const s of [{...sealed,keyArn:keyArn+'wrong'},{...sealed,ciphertext:'%%%bad'},{...sealed,privateKey:'forbidden'}])await assert.rejects(p.unprotect(s,binding));
 await assert.rejects(p.unprotect(sealed,{...binding,owner:'other'}));assert.equal(f.calls.length,2);
});
test('rejects wrong provider response identity and still wipes returned plaintext',async()=>{
 const f=fake({decrypt:{KeyId:'wrong'}}),p=await createAwsKmsProtection(config,{client:f.client}),sealed=await p.protect(Buffer.alloc(32),binding);
 await assert.rejects(p.unprotect(sealed,binding));assert.equal(f.plaintext.every(x=>x===0),true);
 const e=fake({encrypt:{KeyId:'wrong'}}),q=await createAwsKmsProtection(config,{client:e.client});await assert.rejects(q.protect(Buffer.alloc(32),binding));
});
test('provider errors expose no SDK credential or secret details',async()=>{
 await assert.rejects(createAwsKmsProtection(config,{client:fake({error:'sensitive-provider-detail'}).client}),e=>!e.message.includes('sensitive'));
});
test('deadline bounds calls even if credential/provider transport ignores abort',async()=>{
 const client={destroy(){},send:()=>new Promise(()=>{})};const start=Date.now();await assert.rejects(createAwsKmsProtection({...config,timeoutMs:100},{client}));assert.ok(Date.now()-start<2000);
});

test('plaintext returned after deadline is wiped instead of released',async()=>{
 const f=fake(),original=f.client.send;let late;
 f.client.send=async(command,options)=>{if(command.constructor.name!=='DecryptCommand')return original(command,options);await new Promise(r=>setTimeout(r,160));late=Buffer.alloc(32,9);return {KeyId:keyArn,EncryptionAlgorithm:'SYMMETRIC_DEFAULT',Plaintext:late};};
 const p=await createAwsKmsProtection({...config,timeoutMs:100},{client:f.client}),sealed=await p.protect(Buffer.alloc(32),binding);
 await assert.rejects(p.unprotect(sealed,binding));await new Promise(r=>setTimeout(r,100));assert.equal(late.every(x=>x===0),true);
});
