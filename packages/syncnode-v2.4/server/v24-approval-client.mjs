import https from 'node:https';

export function createV24ApprovalClient({origin,ca,adminToken}){
 const u=new URL(origin);if(u.protocol!=='https:'||u.origin!==origin||typeof adminToken!=='string'||adminToken.length<32)throw Error('Exact HTTPS relay origin and admin token required');
 const call=(method,route,body)=>new Promise((resolve,reject)=>{
  const q=https.request(new URL(route,origin),{method,ca,timeout:15000,headers:{authorization:'Bearer '+adminToken,'content-type':'application/json'}},r=>{let raw='';r.on('data',chunk=>{raw+=chunk;if(raw.length>65536){r.destroy();reject(Error('Relay response too large'));}});r.on('end',()=>{if(r.statusCode!==200){let detail='Device relay rejected request';try{const j=JSON.parse(raw);if(j?.error)detail=String(j.error);}catch{/* keep generic */}return reject(Error(detail));}try{resolve(JSON.parse(raw));}catch{reject(Error('Invalid device relay response'));}});});q.on('error',()=>reject(Error('Device relay unavailable')));q.on('timeout',()=>q.destroy());q.end(body?JSON.stringify(body):undefined);
 });
 return {request:body=>call('POST','/admin/device-approvals',body),read:id=>call('GET','/admin/device-approvals/'+encodeURIComponent(id))};
}
