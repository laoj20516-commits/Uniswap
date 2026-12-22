/**
 * Minimal Appium W3C client for R5.37 Mac host (no webdriverio dependency).
 * Speaks /session + element find/click + mobile: activateApp.
 */
const DEFAULT_HUB=process.env.APPIUM_HUB||'http://127.0.0.1:4723';

async function httpJson(method,url,body,timeoutMs=120000){
 const ctrl=new AbortController();
 const timer=setTimeout(()=>ctrl.abort(),timeoutMs);
 try{
  const res=await fetch(url,{
   method,
   headers:{'content-type':'application/json',accept:'application/json'},
   body:body===undefined?undefined:JSON.stringify(body),
   signal:ctrl.signal,
  });
  const json=await res.json().catch(()=>({}));
  if(!res.ok){
   const msg=json?.value?.message||json?.error||`HTTP ${res.status}`;
   throw Object.assign(Error(msg),{code:'APPIUM_HTTP',status:res.status,json});
  }
  return json;
 }finally{
  clearTimeout(timer);
 }
}

function elementRef(value){
 if(!value||typeof value!=='object')return null;
 return value.ELEMENT||value['element-6066-11e4-a52e-4f735466cecf']||value.elementId||null;
}

/**
 * @param {object} opts
 * @param {string} [opts.hub]
 * @param {object} opts.capabilities W3C alwaysMatch caps
 */
export async function createAppiumW3cDriver({hub=DEFAULT_HUB,capabilities}={}){
 if(!capabilities||typeof capabilities!=='object'){
  throw Object.assign(Error('capabilities required'),{code:'APPIUM_CAPS'});
 }
 const base=hub.replace(/\/$/,'');
 const created=await httpJson('POST',`${base}/session`,{
  capabilities:{alwaysMatch:capabilities,firstMatch:[{}]},
 });
 const sessionId=created?.value?.sessionId||created?.sessionId;
 if(!sessionId)throw Object.assign(Error('No Appium sessionId'),{code:'APPIUM_SESSION'});

 const prefix=`${base}/session/${sessionId}`;

 async function execute(script,args=[]){
  const out=await httpJson('POST',`${prefix}/execute/sync`,{script,args});
  return out?.value;
 }

 async function findElement(using,value){
  const out=await httpJson('POST',`${prefix}/element`,{using,value});
  const id=elementRef(out?.value);
  if(!id)throw Object.assign(Error(`Element not found: ${using}=${value}`),{code:'NO_SUCH_ELEMENT'});
  return id;
 }

 function resolveStrategy(sel){
  if(typeof sel!=='string'||!sel)throw Object.assign(Error('selector string required'),{code:'SELECTORS_REQUIRED'});
  if(sel.startsWith('-ios predicate string:')){
   return {using:'-ios predicate string',value:sel.slice('-ios predicate string:'.length).trim()};
  }
  if(sel.startsWith('-ios class chain:')){
   return {using:'-ios class chain',value:sel.slice('-ios class chain:'.length).trim()};
  }
  if(sel.startsWith('~')){
   return {using:'accessibility id',value:sel.slice(1)};
  }
  if(sel.startsWith('xpath:')||sel.startsWith('//')||sel.startsWith('(')){
   return {using:'xpath',value:sel.replace(/^xpath:/,'')};
  }
  return {using:'accessibility id',value:sel};
 }

 const driver={
  sessionId,
  hub:base,
  async activateApp(bundleId){
   await execute('mobile: activateApp',[{bundleId}]);
  },
  async execute(script,args){return execute(script,args);},
  $(sel){
   return {
    async click(){
     const {using,value}=resolveStrategy(sel);
     const id=await findElement(using,value);
     await httpJson('POST',`${prefix}/element/${id}/click`,{});
    },
    async isDisplayed(){
     try{
      const {using,value}=resolveStrategy(sel);
      const id=await findElement(using,value);
      const out=await httpJson('GET',`${prefix}/element/${id}/displayed`);
      return out?.value===true;
     }catch{
      return false;
     }
    },
   };
  },
  async getPageSource(){
   const out=await httpJson('GET',`${prefix}/source`);
   return out?.value||'';
  },
  async deleteSession(){
   try{await httpJson('DELETE',prefix);}catch{/* already closed */}
  },
 };

 return driver;
}

/**
 * Build XCUITest caps from selectors evidence + env.
 *
 * Windows/Linux (non-macOS): must use preinstalled/prebuilt WDA — set
 * R537_USE_PREINSTALLED_WDA=1 (default on win32) after Mac/GitHub signed install.
 * See Appium guide: run-preinstalled-wda / non-macos-hosts.
 */
export function buildXcuiTestCaps(selectors={},env=process.env){
 const udid=selectors.udid||env.R537_UDID||env.IOS_UDID||undefined;
 const orgId=selectors.xcodeOrgId||env.R537_XCODE_ORG_ID||env.XCODE_ORG_ID||undefined;
 const iosVersion=selectors.platformVersion||env.R537_IOS_VERSION||env.IOS_VERSION||undefined;
 const preinstalledDefault=process.platform==='win32'||process.platform==='linux';
 const usePreinstalled=env.R537_USE_PREINSTALLED_WDA==='1'
  ||(env.R537_USE_PREINSTALLED_WDA!=='0'&&preinstalledDefault);
 const caps={
  platformName:selectors.platformName||'iOS',
  'appium:automationName':selectors.automationName||'XCUITest',
  'appium:bundleId':selectors.appId,
  'appium:wdaLocalPort':Number(env.R537_WDA_LOCAL_PORT||8100),
  'appium:useNewWDA':env.R537_USE_NEW_WDA==='1',
  'appium:noReset':true,
  'appium:newCommandTimeout':240,
 };
 if(udid)caps['appium:udid']=udid;
 if(iosVersion)caps['appium:platformVersion']=String(iosVersion);
 if(usePreinstalled){
  caps['appium:usePreinstalledWDA']=true;
  // Optional path to .app on host (Appium may install/reuse); else already on device.
  if(env.R537_PREBUILT_WDA_PATH)caps['appium:prebuiltWDAPath']=env.R537_PREBUILT_WDA_PATH;
 }else if(orgId){
  caps['appium:xcodeOrgId']=orgId;
  caps['appium:xcodeSigningId']=env.R537_XCODE_SIGNING_ID||'iPhone Developer';
 }
 if(selectors.wdaBundleId)caps['appium:updatedWDABundleId']=selectors.wdaBundleId;
 if(env.R537_WDA_URL)caps['appium:webDriverAgentUrl']=env.R537_WDA_URL;
 // RemoteXPC (iOS 18+) — required for Windows real-device with modern iOS
 if(env.R537_REMOTE_XPC==='1'||usePreinstalled){
  caps['appium:showXcodeLog']=env.R537_SHOW_XCODE_LOG==='1';
 }
 return caps;
}
