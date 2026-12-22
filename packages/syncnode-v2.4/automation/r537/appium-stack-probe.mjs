/**
 * Probe live Appium hub / session for versions — do not trust env-only evidence fields.
 */
export async function probeAppiumHubStatus(hub='http://127.0.0.1:4723',fetchImpl=globalThis.fetch){
 const base=String(hub).replace(/\/$/,'');
 try{
  const res=await fetchImpl(`${base}/status`,{headers:{accept:'application/json'}});
  const json=await res.json().catch(()=>({}));
  const value=json?.value||json||{};
  const version=value?.build?.version||value?.version||null;
  return {
   ok:res.ok&&value?.ready!==false,
   hub:base,
   ready:value?.ready===true||res.ok,
   appiumVersion:typeof version==='string'?version:null,
   source:'GET /status',
  };
 }catch(e){
  return {ok:false,hub:base,ready:false,appiumVersion:null,code:'APPIUM_STATUS_UNREACHABLE',error:String(e.message||e).slice(0,160)};
 }
}

/**
 * Read session capabilities after create (device-reported platformVersion / udid / automationName).
 */
export async function probeAppiumSession(hub,sessionId,fetchImpl=globalThis.fetch){
 const base=String(hub).replace(/\/$/,'');
 if(!sessionId)return {ok:false,code:'SESSION_ID_REQUIRED'};
 try{
  const res=await fetchImpl(`${base}/session/${encodeURIComponent(sessionId)}`,{headers:{accept:'application/json'}});
  const json=await res.json().catch(()=>({}));
  const caps=json?.value?.capabilities||json?.value||{};
  return {
   ok:res.ok,
   sessionId,
   automationName:caps.automationName||caps['appium:automationName']||null,
   platformVersion:caps.platformVersion||caps['appium:platformVersion']||null,
   udid:caps.udid||caps['appium:udid']||null,
   deviceName:caps.deviceName||caps['appium:deviceName']||null,
   source:'GET /session/:id',
  };
 }catch(e){
  return {ok:false,sessionId,code:'SESSION_PROBE_FAILED',error:String(e.message||e).slice(0,160)};
 }
}

/**
 * Best-effort XCUITest driver version from `appium driver list --installed --json` (Mac PATH).
 * Returns null fields when CLI unavailable — evidence must mark envFallback=false only when probed.
 */
export async function probeXcuiTestDriverVersion({execFile}={}){
 if(typeof execFile!=='function'){
  try{
   const {execFile:ef}=await import('node:child_process');
   const {promisify}=await import('node:util');
   execFile=promisify(ef);
  }catch{
   return {ok:false,xcuitestDriverVersion:null,source:null};
  }
 }
 try{
  const {stdout}=await execFile('appium',['driver','list','--installed','--json'],{timeout:15000,windowsHide:true});
  let parsed;
  try{parsed=JSON.parse(String(stdout||'{}'));}catch{parsed=null;}
  // shapes vary: {xcuitest:{version}} or [{name,version}]
  let version=null;
  if(parsed&&typeof parsed==='object'){
   if(parsed.xcuitest?.version)version=String(parsed.xcuitest.version);
   else if(parsed.drivers?.xcuitest?.version)version=String(parsed.drivers.xcuitest.version);
   else if(Array.isArray(parsed)){
    const row=parsed.find(d=>String(d?.name||d?.driver||'').toLowerCase().includes('xcuitest'));
    if(row?.version)version=String(row.version);
   }else{
    for(const [k,v] of Object.entries(parsed)){
     if(String(k).toLowerCase().includes('xcuitest')&&v&&typeof v==='object'&&v.version){
      version=String(v.version);break;
     }
    }
   }
  }
  return {ok:Boolean(version),xcuitestDriverVersion:version,source:'appium driver list --installed --json'};
 }catch(e){
  return {ok:false,xcuitestDriverVersion:null,source:'appium driver list',error:String(e.message||e).slice(0,160)};
 }
}
