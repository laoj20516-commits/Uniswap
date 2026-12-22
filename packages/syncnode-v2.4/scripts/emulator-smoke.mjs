import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import selfsigned from 'selfsigned';
import {createApp} from '../server/app.mjs';

// Automated confirmation is restricted to a dedicated emulator. Never clear a physical device.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const serial=process.argv[2];
if(!/^emulator-\d+$/.test(serial||''))throw Error('Specify the dedicated SyncNode emulator serial');
const run=promisify(execFile);
const adb=process.env.ADB_PATH||path.join(root,'.toolchain/sdk/platform-tools/adb.exe');
const command=async(...args)=>(await run(adb,['-s',serial,...args],{encoding:'utf8',timeout:20000,maxBuffer:4e6})).stdout.trim();
if(await command('shell','getprop','ro.kernel.qemu')!=='1')throw Error('Refusing a non-emulator');
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const reportDir=path.join(root,'reports/emulator-smoke');fs.mkdirSync(reportDir,{recursive:true});
const token=randomBytes(32).toString('hex');
const cert=selfsigned.generate([{name:'commonName',value:'localhost'}],{keySize:2048,algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:2,value:'localhost'}]}]});
const caFile=path.join(reportDir,'ca.pem');fs.writeFileSync(caFile,cert.cert);
const dataDir=path.join(reportDir,'relay-'+Date.now());
let server=https.createServer({key:cert.private,cert:cert.cert},createApp({dir:dataDir,adminToken:token}));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port=server.address().port;
const api=(method,p,body)=>new Promise((resolve,reject)=>{const q=https.request({hostname:'localhost',port,path:p,method,ca:cert.cert,headers:{authorization:'Bearer '+token,'content-type':'application/json'}},r=>{let b='';r.on('data',c=>b+=c);r.on('end',()=>r.statusCode===200?resolve(JSON.parse(b)):reject(Error(b)))});q.on('error',reject);q.end(body?JSON.stringify(body):undefined)});
const state=()=>fs.existsSync(path.join(dataDir,'state.json'))?JSON.parse(fs.readFileSync(path.join(dataDir,'state.json'))):{devices:{},results:{}};
async function until(check,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){const result=await check();if(result)return result;await delay(500)}throw Error('Timeout: '+label)}
async function nodes(){await command('shell','uiautomator','dump','/sdcard/syncnode-ui.xml');const xml=await command('shell','cat','/sdcard/syncnode-ui.xml');return [...xml.matchAll(/<node\b[^>]*>/g)].map(m=>Object.fromEntries([...m[0].matchAll(/([\w-]+)="([^"]*)"/g)].map(a=>[a[1],a[2]])))}
async function tap(field,value){const list=await nodes();const n=list.find(n=>n[field]===value||(field==='text'&&n[field]?.toLowerCase()===value.toLowerCase()));if(!n)throw Error('UI target missing: '+value);const bounds=n.bounds.match(/\d+/g).map(Number);await command('shell','input','tap',String((bounds[0]+bounds[2])>>1),String((bounds[1]+bounds[3])>>1));await delay(250)}
async function fill(desc,value,clear=false){await tap('content-desc',desc);if(clear){await command('shell','input','keyevent','123');await command('shell','input','keyevent',...Array(60).fill('67'));}for(const [i,line]of value.trim().split(/\r?\n/).entries()){if(i)await command('shell','input','keyevent','66');await command('shell','input','text',line.replaceAll(' ','%s'));}const ime=await command('shell','dumpsys','input_method');if(/mInputShown=true|mIsInputViewShown=true/.test(ime))await command('shell','input','keyevent','4');}
const report={environment:'dedicated Android emulator',serial,confirmation:'automated UI test on fresh emulator app data',rootLab:'not used',physicalDevice:'pending',crossNetwork:'pending',biometricSuccess:'pending'};
try{
 await command('reverse',`tcp:${port}`,`tcp:${port}`);
 await command('shell','pm','clear','com.syncnode.test');
 await command('shell','am','start','-W','-n','com.syncnode.test/.MainActivity');await delay(1000);
 console.log('Testing Android user confirmation and HTTPS enrollment');
 const pair=await api('POST','/admin/pairings',{});
 await fill('syncnode-relay-url',`https://localhost:${port}`,true);
 const actualUrl=(await nodes()).find(n=>n['content-desc']==='syncnode-relay-url')?.text;if(actualUrl!==`https://localhost:${port}`)throw Error('Relay field was not entered correctly: '+actualUrl);console.log('Relay URL entered');
 await fill('syncnode-pair-code',pair.code);const actualCode=(await nodes()).find(n=>n['content-desc']==='syncnode-pair-code')?.text;if(!actualCode)throw Error('Pairing code field is empty');console.log('Pairing code entered');
 await fill('syncnode-relay-ca',cert.cert);console.log('CA certificate entered');
 
 await tap('text','Confirm pairing');await tap('text','Cancel');
 if(Object.keys(state().devices).length)throw Error('Cancel unexpectedly registered a device');report.cancelPairing='passed';
 await tap('text','Confirm pairing');await tap('text','Confirm');
 const deviceId=await until(()=>Object.keys(state().devices)[0],'Keystore enrollment');
 await delay(700);await tap('text','Start DEVICE_INFO session (foreground only)');
 console.log('Testing Android DEVICE_INFO signature and Windows manager');
 const task=await api('POST','/admin/tasks',{deviceId,type:'DEVICE_INFO'});
 await until(()=>state().results[task.taskId],'signed device result');
 const cli=await run(process.execPath,['manager/cli.mjs','state'],{cwd:root,env:{...process.env,ADMIN_TOKEN:token,CA_CERT:caFile,RELAY_URL:`https://localhost:${port}`}});
 if(!JSON.parse(cli.stdout).results[task.taskId].verified)throw Error('Manager result missing');
 const checked=await run(process.execPath,['scripts/verify-device-result.mjs',serial,deviceId,task.taskId],{cwd:root,env:{...process.env,ADB_PATH:adb}});
 report.deviceInfo=JSON.parse(checked.stdout);report.keystoreIdentityAndSignature='passed';report.windowsManager='passed';
 const acceptedScreen=await run(adb,['-s',serial,'exec-out','screencap','-p'],{encoding:'buffer',maxBuffer:10e6});fs.writeFileSync(path.join(reportDir,'device-info-screen.png'),acceptedScreen.stdout);
 await tap('text','Stop session');
 const next=await api('POST','/admin/tasks',{deviceId,type:'DEVICE_INFO'});await delay(2000);
 if(state().results[next.taskId])throw Error('Stopped app executed a new task');report.stopSession='passed';
 await tap('text','Start DEVICE_INFO session (foreground only)');await until(()=>state().results[next.taskId],'restart session');report.restartSession='passed';
 await command('shell','input','keyevent','3');await until(async()=>!(await command('shell','dumpsys','activity','activities')).match(/topResumedActivity=.*com\.syncnode\.test/),'app leaves foreground',15000);await delay(1500);
 const background=await api('POST','/admin/tasks',{deviceId,type:'DEVICE_INFO'});await delay(2000);
 if(state().results[background.taskId])throw Error('Background app executed new task');report.backgroundStop='passed';
 await command('shell','am','start','-W','-n','com.syncnode.test/.MainActivity');await delay(700);
 await tap('text','Start DEVICE_INFO session (foreground only)');await until(()=>state().results[background.taskId],'foreground reconnect');report.foregroundResume='passed';
 console.log('Testing server restart and Android reconnect');
 server.closeAllConnections();await new Promise(r=>server.close(r));await delay(1500);
 server=https.createServer({key:cert.private,cert:cert.cert},createApp({dir:dataDir,adminToken:token}));await new Promise(r=>server.listen(port,'127.0.0.1',r));
 const restartTask=await api('POST','/admin/tasks',{deviceId,type:'DEVICE_INFO'});await until(()=>state().results[restartTask.taskId],'server restart reconnect',60000);report.serverRestartReconnect='passed';
 await tap('text','Stop session');
 await tap('text','Local biometric signature test');await delay(1000);
 report.biometricObservedUi=(await nodes()).filter(n=>n.text).map(n=>n.text);report.biometricSuccess='pending; inspect observed UI, no enrollment performed';
 const png=await run(adb,['-s',serial,'exec-out','screencap','-p'],{encoding:'buffer',maxBuffer:10e6});fs.writeFileSync(path.join(reportDir,'final-screen.png'),png.stdout);
 report.status='passed: listed Android emulator cases only';
 console.log(report.status);
}catch(e){report.status='failed';report.error=e.message;process.exitCode=1;console.error(e.message)}finally{
 const finalEvidence=state();fs.writeFileSync(path.join(reportDir,'final-state.json'),JSON.stringify({devices:finalEvidence.devices,tasks:finalEvidence.tasks||{},results:finalEvidence.results||{}},null,2));
 report.checkedAt=new Date().toISOString();fs.writeFileSync(path.join(reportDir,'acceptance.json'),JSON.stringify(report,null,2));
 await command('shell','am','force-stop','com.syncnode.test').catch(()=>{});
 await command('reverse','--remove',`tcp:${port}`).catch(()=>{});
 server.closeAllConnections();await new Promise(r=>server.close(r));
}
