// Public block metadata only; no account or transaction operations.
const hosts=Object.freeze({Mainnet:'https://api.trongrid.io',Nile:'https://nile.trongrid.io'});
export async function probe(network, transport=fetch){
 if(!Object.hasOwn(hosts,network)) throw new TypeError('UNKNOWN_NETWORK');
 try {
 const r=await transport(hosts[network]+'/wallet/getnowblock',{method:'POST',body:'{}',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json','Content-Type':'application/json'}});
 if(!r.ok)return {network,status:'HTTP_ERROR',httpStatus:r.status};
 let v; try {v=await r.json();} catch{return {network,status:'INVALID_RESPONSE'};}
 const n=v?.block_header?.raw_data?.number,t=v?.block_header?.raw_data?.timestamp;
 if(v?.Error||v?.error||v?.success===false||!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger(t)||t<=0)return {network,status:'INVALID_RESPONSE'};
 return {network,status:'RESPONSE_VALID',height:n,timestamp:t,chainIdentityVerified:false};
 } catch(e){
 const code=e?.cause?.code ?? e?.code;
 const known=['EAI_AGAIN','ENOTFOUND','ECONNREFUSED','ECONNRESET','ENETUNREACH','ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN'];
 const diagnostic=known.includes(code)?code:'UNKNOWN';
 return {network,status:e?.name==='TimeoutError'||e?.name==='AbortError'?'TIMEOUT':'NETWORK_ERROR',diagnostic};
 }

}
