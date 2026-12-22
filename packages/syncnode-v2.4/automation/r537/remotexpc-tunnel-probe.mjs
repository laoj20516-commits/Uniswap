/**
 * Probe Appium XCUITest Tunnel Registry — do not treat env flags as tunnel ready.
 *
 * Official: GET http://127.0.0.1:<port>/remotexpc/tunnels
 *           GET …/remotexpc/tunnels/<udid>
 */
export async function probeRemoteXpcTunnel({
 udid,
 registryPort=43000,
 fetchImpl=globalThis.fetch,
}={}){
 const port=Number(registryPort)||43000;
 const base=`http://127.0.0.1:${port}`;
 if(typeof udid!=='string'||!udid.trim()){
  return {ok:false,code:'UDID_REQUIRED',registryPort:port,ready:false};
 }
 if(typeof fetchImpl!=='function'){
  return {ok:false,code:'FETCH_UNAVAILABLE',registryPort:port,ready:false};
 }
 try{
  const listRes=await fetchImpl(`${base}/remotexpc/tunnels`,{headers:{accept:'application/json'}});
  const listOk=listRes.ok;
  const listJson=listOk?await listRes.json().catch(()=>null):null;
  const oneRes=await fetchImpl(`${base}/remotexpc/tunnels/${encodeURIComponent(udid)}`,{
   headers:{accept:'application/json'},
  });
  const oneJson=oneRes.ok?await oneRes.json().catch(()=>null):null;
  const hasDevice=Boolean(
   oneJson&&(oneJson.address||oneJson.rsdPort||oneJson.udid||oneJson.device||oneJson.port),
  );
  return {
   ok:hasDevice,
   ready:hasDevice,
   code:hasDevice?null:(listOk?'TUNNEL_UDID_MISSING':'TUNNEL_REGISTRY_UNREACHABLE'),
   registryPort:port,
   registryReachable:listOk,
   udid,
   // Desensitized: ports/presence only — never clipboard
   device:{
    present:hasDevice,
    hasAddress:Boolean(oneJson?.address),
    hasRsdPort:oneJson?.rsdPort!=null,
   },
   tunnelCount:Array.isArray(listJson)?listJson.length:(listJson&&typeof listJson==='object'?Object.keys(listJson).length:null),
  };
 }catch(e){
  return {
   ok:false,
   ready:false,
   code:'TUNNEL_REGISTRY_UNREACHABLE',
   registryPort:port,
   registryReachable:false,
   udid,
   error:String(e.message||e).slice(0,160),
  };
 }
}
