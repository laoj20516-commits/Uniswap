const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
// PRF travels only in the HTTPS assertion request. Never store or include it in downloadable audit results.
export async function assertPasskey(options){
 if(!window.isSecureContext||!navigator.credentials?.get)throw Error('此浏览器不支持安全 Passkey 认证');
 const publicKey={...options,challenge:decode(options.challenge),allowCredentials:options.allowCredentials.map(c=>({...c,id:decode(c.id)})),extensions:{prf:{eval:{first:decode(options.extensions.prf.eval.first)}}}};
 const c=await navigator.credentials.get({publicKey});if(!c)throw Error('Passkey 已取消');const r=c.response,first=c.getClientExtensionResults()?.prf?.results?.first;
 if(!first||first.byteLength!==32)throw Error('此设备未提供所需 PRF；不会降级为仅生物识别通过');
 const out={id:c.id,rawId:encode(c.rawId),type:c.type,response:{clientDataJSON:encode(r.clientDataJSON),authenticatorData:encode(r.authenticatorData),signature:encode(r.signature),...(r.userHandle?{userHandle:encode(r.userHandle)}:{})},clientExtensionResults:{prf:{results:{first:encode(first)}}}};
 new Uint8Array(first).fill(0);return out;
}
// Owner KeyVault migration: the new passkey must support PRF, because its PRF output (with the server key) seals the key.
export async function registerPasskey(options){
 if(!window.isSecureContext||!navigator.credentials?.create)throw Error('此浏览器不支持安全 Passkey 注册');
 const publicKey={...options,challenge:decode(options.challenge),user:{...options.user,id:decode(options.user.id)},excludeCredentials:(options.excludeCredentials||[]).map(c=>({...c,id:decode(c.id)})),extensions:{...options.extensions,prf:{}}};
 const c=await navigator.credentials.create({publicKey});if(!c)throw Error('Passkey 注册已取消');
 if(c.getClientExtensionResults()?.prf?.enabled!==true)throw Error('此 Passkey 不支持 PRF；服务器 KeyVault 需要 PRF，不能继续迁移');
 const r=c.response;
 return {id:c.id,rawId:encode(c.rawId),type:c.type,response:{clientDataJSON:encode(r.clientDataJSON),attestationObject:encode(r.attestationObject),transports:typeof r.getTransports==='function'?r.getTransports():[]},clientExtensionResults:{prf:{enabled:true}},...(c.authenticatorAttachment?{authenticatorAttachment:c.authenticatorAttachment}:{})};
}
