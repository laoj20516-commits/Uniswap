import {KMSClient,DescribeKeyCommand,EncryptCommand,DecryptCommand} from '@aws-sdk/client-kms';
import {digest,onlyKeys} from '../../sync-node-tron/scripts/unified-workflow/policy.mjs';

const fail=()=>Error('AWS KMS protection rejected operation');
// No endpoint, credential or alias supplied by an HTTP caller. SDK workload credentials only.
export async function createAwsKmsProtection(config,{client:injected}={}){
 onlyKeys(config,['region','keyArn','timeoutMs']);
 const {region,keyArn,timeoutMs=10000}=config;
 const arn=typeof keyArn==='string'?keyArn.match(/^arn:(aws|aws-cn|aws-us-gov):kms:([a-z0-9-]+):(\d{12}):key\/([a-f0-9-]{36}|mrk-[a-f0-9]{32})$/):null;
 if(!arn||arn[2]!==region||!Number.isSafeInteger(timeoutMs)||timeoutMs<100||timeoutMs>30000)throw fail();
 const client=injected??new KMSClient({region,maxAttempts:1,requestHandler:{connectionTimeout:Math.min(3000,timeoutMs),requestTimeout:timeoutMs}});
 const send=command=>new Promise((resolve,reject)=>{
  const controller=new AbortController();let settled=false;
  const timer=setTimeout(()=>{settled=true;controller.abort();reject(fail());},timeoutMs);
  Promise.resolve().then(()=>client.send(command,{abortSignal:controller.signal})).then(r=>{
   if(settled){r?.Plaintext?.fill(0);return;}
   settled=true;clearTimeout(timer);resolve(r);
  },()=>{if(!settled){settled=true;clearTimeout(timer);reject(fail());}});
 });
 try{
  const {KeyMetadata:m}=await send(new DescribeKeyCommand({KeyId:keyArn}));
  if(m?.Arn!==keyArn||m.KeyState!=='Enabled'||m.Enabled!==true||m.KeyUsage!=='ENCRYPT_DECRYPT'||m.KeySpec!=='SYMMETRIC_DEFAULT'||!['AWS_KMS','AWS_CLOUDHSM'].includes(m.Origin))throw fail();
 }catch{client.destroy?.();throw fail();}
 const context=binding=>({application:'SyncNode.OwnerCustody.R537',bindingHash:digest(binding)});
 return {
  kind:'KMS',provider:'AWS_KMS',keyArn,
  async protect(key,binding){
   if(!(key instanceof Uint8Array)||key.length!==32)throw fail();
   const plaintext=Buffer.from(key),encryptionContext=context(binding);
   try{
    const r=await send(new EncryptCommand({KeyId:keyArn,EncryptionAlgorithm:'SYMMETRIC_DEFAULT',Plaintext:plaintext,EncryptionContext:encryptionContext}));
    if(r.KeyId!==keyArn||r.EncryptionAlgorithm!=='SYMMETRIC_DEFAULT'||!(r.CiphertextBlob instanceof Uint8Array)||!r.CiphertextBlob.length||r.CiphertextBlob.length>6144)throw fail();
    return {version:1,provider:'AWS_KMS',keyArn,algorithm:'SYMMETRIC_DEFAULT',bindingHash:encryptionContext.bindingHash,ciphertext:Buffer.from(r.CiphertextBlob).toString('base64')};
   }finally{plaintext.fill(0);}
  },
  async unprotect(sealed,binding){
   onlyKeys(sealed,['version','provider','keyArn','algorithm','bindingHash','ciphertext']);
   const encryptionContext=context(binding);
   if(sealed.version!==1||sealed.provider!=='AWS_KMS'||sealed.keyArn!==keyArn||sealed.algorithm!=='SYMMETRIC_DEFAULT'||sealed.bindingHash!==encryptionContext.bindingHash||typeof sealed.ciphertext!=='string'||sealed.ciphertext.length>8192)throw fail();
   const ciphertext=Buffer.from(sealed.ciphertext,'base64');
   if(!ciphertext.length||ciphertext.toString('base64')!==sealed.ciphertext)throw fail();
   const r=await send(new DecryptCommand({KeyId:keyArn,EncryptionAlgorithm:'SYMMETRIC_DEFAULT',CiphertextBlob:ciphertext,EncryptionContext:encryptionContext}));
   try{
    if(r.KeyId!==keyArn||r.EncryptionAlgorithm!=='SYMMETRIC_DEFAULT'||!(r.Plaintext instanceof Uint8Array)||r.Plaintext.length!==32)throw fail();
    return Buffer.from(r.Plaintext);
   }finally{r.Plaintext?.fill(0);}
  },
  close:()=>client.destroy?.(),
 };
}
