const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const encode=b=>{let s='';const a=new Uint8Array(b);for(let n=0;n<a.length;n+=8192)s+=String.fromCharCode(...a.subarray(n,n+8192));return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const canonical=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
export async function backupDigest(text){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(x=>x.toString(16).padStart(2,'0')).join('');}
export async function encryptMigration(session,keystore,password){
 if(!window.isSecureContext||session.origin!==location.origin||session.purpose!=='SyncNode.V25.OwnerKeyMigration.InitializeOnly'||session.scope!=='INITIALIZE_ONLY_NO_TRANSACTION'||session.expiresAt<=Date.now())throw Error('迁移会话无效或已过期');
 if(!password||new TextEncoder().encode(password).length>1024||new TextEncoder().encode(keystore).length>65536||await backupDigest(keystore)!==session.backupHash)throw Error('备份或密码不符合本次授权');
 if(await backupDigest(JSON.stringify(session.serverPublicKey))!==session.recipientFingerprint)throw Error('接收方公钥指纹不一致');
 const pair=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const server=await crypto.subtle.importKey('spki',decode(session.serverPublicKey),{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:server},pair.privateKey,256));let plain;
 try{
  const material=await crypto.subtle.importKey('raw',shared,'HKDF',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:decode(session.nonce),info:new TextEncoder().encode('SyncNode.V25.OwnerMigration.Transport.v1')},material,{name:'AES-GCM',length:256},false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));plain=new TextEncoder().encode(JSON.stringify({keystore,password}));
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode(canonical(session)),tagLength:128},key,plain);
  return {publicKey:encode(await crypto.subtle.exportKey('spki',pair.publicKey)),iv:encode(iv),ciphertext:encode(ciphertext)};
 }finally{shared.fill(0);plain?.fill(0);}
}
