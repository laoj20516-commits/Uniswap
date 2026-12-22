// Root Lab only receives this restricted client, not a vault or protection adapter.
export function createOwnerSigningClient({origin,grantId,grantToken,fetchImpl=fetch}){
 const url=new URL(origin);
 if(url.protocol!=='https:'||url.origin!==origin||typeof grantId!=='string'||!grantId||typeof grantToken!=='string'||!grantToken)throw Error('HTTPS gateway, grant and restricted grant token required');
 return Object.freeze({async signPlan({workflowId,planHash}){
  if(typeof workflowId!=='string'||!workflowId||!/^[0-9a-f]{64}$/.test(planHash))throw Error('Exact workflow and plan hash required');
  const r=await fetchImpl(new URL('/api/root-lab/owner-signing/'+encodeURIComponent(grantId)+'/sign',origin),{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),headers:{origin,authorization:'Bearer '+grantToken,'content-type':'application/json'},body:JSON.stringify({workflowId,planHash})});
  if(!r.ok)throw Error('Owner gateway rejected operation; inspect grant, do not automatically retry');
  return r.json();
 }});
}

