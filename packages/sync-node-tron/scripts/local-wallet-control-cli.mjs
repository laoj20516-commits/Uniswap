// Independent localhost management CLI. Session cookie is privately stored; never printed or passed on argv.
import fs from 'node:fs';import path from 'node:path';import {randomBytes}from 'node:crypto';import {emitKeypressEvents}from 'node:readline';
import {root}from './chain.mjs';import {resolveInstancePaths}from './local-wallet-instance.mjs';
import {defaultAcl}from './local-wallet-keyfile.mjs';import {writePrivateFileExclusive}from './local-wallet-setup-vault.mjs';
import {createControlClient}from './local-wallet-control-client.mjs';
function hiddenCode(){
 if(!process.stdin.isTTY)throw Error('请在交互终端输入授权码；不接受参数或管道');
 return new Promise((resolve,reject)=>{let value='';const input=process.stdin;const wasRaw=input.isRaw;
 const done=(e)=>{input.off('keypress',onKey);input.setRawMode(!!wasRaw);input.pause();process.stderr.write('\n');e?reject(e):resolve(value);};
 const onKey=(str,key)=>{if(key?.ctrl&&key.name==='c')return done(Error('已取消'));if(key?.name==='return')return done();if(key?.name==='backspace'){value=value.slice(0,-1);return;}if(str&&/^[A-Za-z0-9_-]+$/.test(str)&&value.length+str.length<=32)value+=str;};
 process.stderr.write('输入浏览器显示的 60 秒一次性授权码（不回显）：');emitKeypressEvents(input);input.setRawMode(true);input.resume();input.on('keypress',onKey);
 });
}
async function main(){
 const [command,...args]=process.argv.slice(2);const opts={};const flags=new Set();
 const names=new Set(['--instance','--port','--to','--amount','--request-id','--plan-id']);
 for(let i=0;i<args.length;i++){if(names.has(args[i])){if(!args[i+1]||args[i+1].startsWith('--'))throw Error('参数缺少取值');if(opts[args[i]])throw Error('重复参数');opts[args[i]]=args[++i];}else if(args[i]==='--confirm')flags.add(args[i]);else throw Error('未知参数');}
 if(!['connect','unlock','status','lock','logout','estimate','transfer','plan','cancel','request-id'].includes(command)){console.log('用法：node scripts/local-wallet-control-cli.mjs <connect|unlock|status|lock|logout|estimate|transfer|plan|cancel|request-id> --instance <实例> --port <端口>');return;}
 if(!opts['--instance'])throw Error('必须指定 --instance');
 const port=Number(opts['--port']??8793);if(!Number.isInteger(port)||port<1||port>65535)throw Error('端口无效');
 const paths=resolveInstancePaths({root,instance:opts['--instance']});const origin=`http://localhost:${port}`;
 const dir=path.join(paths.dir,'control-sessions'),file=path.join(dir,`session-${port}.json`),acl=defaultAcl();
 const client=createControlClient({origin,instance:paths.instance,cookieName:paths.sessionCookie});
 const read=()=>{if(!fs.existsSync(file))return;if(fs.lstatSync(file).isSymbolicLink()||!fs.lstatSync(file).isFile()||fs.statSync(file).size>16384||acl.inspect(file).problems.length)throw Error('管理会话文件权限或类型不符合要求');client.bind(JSON.parse(fs.readFileSync(file,'utf8')));};
 const save=s=>{const candidate=`session-${port}-${randomBytes(8).toString('hex')}.json`;writePrivateFileExclusive({dir,fileName:candidate,text:JSON.stringify(s)+'\n',acl,repoRoot:paths.repoRoot});const tmp=path.join(dir,candidate);try{fs.renameSync(tmp,file);if(acl.inspect(file).problems.length)throw Error('管理会话文件权限复核失败');}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}};
 const display=s=>console.log(JSON.stringify({instance:paths.instance,owner:s.owner,authenticated:s.authenticated,locked:s.locked,broadcastEnabled:s.broadcastEnabled,unlockMethod:s.tronlink?.unlockMethod,signingEnabled:s.states?.signingEnabled},null,2));
 if(command==='request-id'){console.log(randomBytes(16).toString('base64url'));return;}
 if(command==='connect'||command==='unlock'){
  if(command==='unlock'&&!flags.has('--confirm'))throw Error('原凭据解锁会打开本人认证窗口；明确执行时添加 --confirm');
  read(); // reject an unsafe existing credential file before replacing it.
  const session=command==='connect'?await client.connect(await hiddenCode()):await client.unlock();try {save(session);display(await client.inspect());} catch(e) {try {await client.call('/local-wallet/lock',{});} catch {} throw e;}return;
 }
 read();
 if(command==='status'){display(await client.inspect());return;}
 if(command==='lock'||command==='logout'){await client.call(command==='lock'?'/local-wallet/lock':'/auth/logout',{});if(fs.existsSync(file))fs.unlinkSync(file);console.log('已锁定或退出；管理会话已撤销。');return;}
 if(command==='estimate'||command==='transfer'){
  if(!opts['--to']||!opts['--amount'])throw Error('必须明确 --to 和 --amount');
  if(command==='transfer'&&(!flags.has('--confirm')||!opts['--request-id']))throw Error('签名广播必须明确 --confirm 和 --request-id；重试同一笔必须沿用相同 request-id');
  const current=await client.inspect();if(command==='transfer'&&!current.broadcastEnabled)throw Error('广播未启用；未提交计划、未签名、未广播');
  const out=await client.call(command==='transfer'?'/local-wallet/transfers':'/local-wallet/estimate',{recipient:opts['--to'],amount:opts['--amount'],...(command==='transfer'?{requestId:opts['--request-id']}:{})});console.log(JSON.stringify(out,null,2));return;
 }
 if(!opts['--plan-id'])throw Error('必须指定 --plan-id');console.log(JSON.stringify(await client.call(command==='plan'?'/local-wallet/status':'/local-wallet/cancel',{planId:opts['--plan-id']}),null,2));
}
main().catch(e=>{console.error(e?.code??'CONTROL_FAILED',e?.message??'本机管理失败');process.exitCode=1;});
