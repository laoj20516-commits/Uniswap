// Password-only onboarding: original TronLink ciphertext -> owner check -> existing local signer. No Passkey setup.
import fs from 'node:fs';import path from 'node:path';import net from 'node:net';import {spawn}from 'node:child_process';import {fileURLToPath}from 'node:url';
import {resolveInstancePaths,instanceOwnerConfigProblems}from './local-wallet-instance.mjs';
import {resolveLocalWalletConfig}from './local-wallet-config.mjs';
import {addressBytes,LocalWalletSetupError}from './local-wallet-keyfile.mjs';
import {parseTronlinkSnapshotText}from './local-wallet-tronlink-import.mjs';
import {openSystemBrowser}from './local-wallet-setup-web.mjs';import {freshLocalRequest}from './local-wallet-control-client.mjs';
const fail=(code,message)=>{throw new LocalWalletSetupError(code,message);};
export function passwordStartPlan(argv,{root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),env=process.env}={}){
 const options={};const allowed=new Set(['--instance','--owner','--profile','--port']);
 for(let i=0;i<argv.length;i++){const name=argv[i];if(!allowed.has(name)||options[name]||!argv[i+1]||argv[i+1].startsWith('--'))fail('USAGE','仅接受 --instance、--owner、--profile、--port；密码只能在本机页面输入');options[name]=argv[++i];}
 if(!options['--instance']||!options['--owner']||!options['--profile'])fail('USAGE','请指定 --instance、--owner 和 --profile');
 const owner=options['--owner'];addressBytes(owner);
 const profile=options['--profile'];if(!/^(Default|Profile [1-9][0-9]{0,3})$/.test(profile))fail('PROFILE_NAME','profile 格式无效');
 const port=Number(options['--port']??8794);if(!Number.isInteger(port)||port<1024||port>65535||port===8792)fail('PORT','请使用独立测试端口');
 const paths=resolveInstancePaths({root,instance:options['--instance'],env});
 let needsImport=true;
 if(fs.existsSync(paths.ownerEnvFile)){
  const text=fs.readFileSync(paths.ownerEnvFile,'utf8'),cfg=resolveLocalWalletConfig(text);
  if(cfg.owner&&addressBytes(cfg.owner).toString('hex')!==addressBytes(owner).toString('hex'))fail('OWNER_CONFIG_MISMATCH','此实例已绑定另一地址，不覆盖；请使用独立实例');
  if(instanceOwnerConfigProblems(paths,text).length)fail('INSTANCE_PATH','实例密钥路径不符合隔离要求');
  if(cfg.anyConfigured){
   if(!cfg.complete||cfg.keySource!=='TRONLINK')fail('KEY_SOURCE_PRESENT','本入口只使用已导入的 TronLink 密文，不替换其他来源');
   const file=path.resolve(root,cfg.tronlinkKeyringFile);
   if(!fs.existsSync(file))fail('SNAPSHOT_MISSING','已配置的密文快照无法读取，不覆盖');
   const snapshot=parseTronlinkSnapshotText(fs.readFileSync(file,'utf8'));
   if(snapshot.owner.hex41!==addressBytes(owner).toString('hex'))fail('OWNER_CONFIG_MISMATCH','密文快照绑定地址不匹配');
   needsImport=false;
  }
 }
 return {root,paths,owner,profile,port,needsImport,url:`http://localhost:${port}/wallet-transfer`,
  importArgs:['scripts/local-wallet-admin.mjs','tronlink-import','--instance',paths.instance,'--profile',profile,'--owner',owner],
  serverArgs:['scripts/nile-passkey-server.mjs','--instance',paths.instance,'--port',String(port),'--password-only']};
}
function checkPort(port){return new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',()=>reject(new LocalWalletSetupError('PORT_IN_USE','端口已被占用；不会停止其他实例')));server.listen(port,'127.0.0.1',()=>server.close(resolve));});}
function launch(args,root){const child=spawn(process.execPath,args,{cwd:root,stdio:'inherit',windowsHide:true});const done=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{if(code===0)resolve();else reject(new LocalWalletSetupError('CHILD_STOPPED',signal?'流程已停止':`子步骤退出码 ${code}；不继续`));});});return {child,done};}
export async function runPasswordStart(plan,{ensurePort=checkPort,runImport=async()=>launch(plan.importArgs,plan.root).done,verifyImported=()=>passwordStartPlan(['--instance',plan.paths.instance,'--owner',plan.owner,'--profile',plan.profile,'--port',String(plan.port)],{root:plan.root}),startService=()=>launch(plan.serverArgs,plan.root),waitReady=async service=>{
 for(let i=0;i<80;i++){
  if(service.child.exitCode!==null)fail('SERVICE_STOPPED','服务启动失败');
  try{const response=await freshLocalRequest(`http://localhost:${plan.port}/auth/session`,{signal:AbortSignal.timeout(1500)});const status=await response.json();if(response.ok&&status.instance===plan.paths.instance&&status.owner===plan.owner&&status.passwordOnly===true&&status.locked===true&&status.broadcastEnabled===false)return;}catch{}
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 fail('SERVICE_NOT_READY','服务尚未就绪，请检查终端输出');
},open=openSystemBrowser,log=console.log}={}){
 await ensurePort(plan.port);
 if(plan.needsImport){log('首次使用：只需原 TronLink 密码核对地址并确认导入。不创建通行密钥；Chrome 关闭引导由导入程序处理。');await runImport();const checked=verifyImported();if(checked.needsImport)fail('IMPORT_NOT_COMPLETED','密文导入尚未完成，不启动服务');}
 log(`启动密码解锁模式：A ${plan.owner}；实例 ${plan.paths.instance}；广播关闭。`);
 const service=startService();service.done.catch(()=>{});
 try{await waitReady(service);open(plan.url);log(`请在本机页面选择“解锁本地 KeyVault · B 模式”，输入原 TronLink 密码即可解锁：${plan.url}`);await service.done;}
 catch(e){service.child.kill();throw e;}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.includes('--help'))console.log('用法：node scripts/local-wallet-password-start.mjs --instance <实例> --owner <A> --profile "Profile N" --port 8794；密码仅在本机页面输入，无需开启通行密钥。');
 else {try{await runPasswordStart(passwordStartPlan(process.argv.slice(2)));}catch(e){console.error(`失败［${e.code??'PASSWORD_START'}］：${e.message}`);process.exitCode=1;}}
}
