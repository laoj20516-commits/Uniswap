import http from 'node:http';import path from 'node:path';import {randomBytes} from 'node:crypto';import {parseArgs} from 'node:util';import {fileURLToPath} from 'node:url';
import {createProbeApp} from './passkey-probe-app.mjs';
import {createPasskeyProbe} from '../../sync-node-tron/scripts/unified-workflow/passkey-probe.mjs';
import {Trx} from '../../sync-node-tron/scripts/unified-workflow/tron-adapters.mjs';
import {writePrivateFileExclusive} from '../../sync-node-tron/scripts/local-wallet-setup-vault.mjs';
import {defaultAcl,ensurePrivateDir} from '../../sync-node-tron/scripts/local-wallet-keyfile.mjs';

// node server/passkey-probe-main.mjs --origin https://<tailnet 域名> --port 8790 --evidence-dir <仓库外绝对路径> --owner <A>
// then: tailscale funnel --bg --https=443 http://127.0.0.1:8790   (stop: tailscale funnel --https=443 off)
// Open the printed link (with #t=…); without the token the API refuses every call.
const {values}=parseArgs({options:{origin:{type:'string'},port:{type:'string'},'evidence-dir':{type:'string'},owner:{type:'string'}},strict:true});
const origin=values.origin,port=Number(values.port),evidenceDir=values['evidence-dir'];
if(!origin)throw Error('--origin is required (the exact public https origin the phone opens)');
if(!Number.isInteger(port)||port<1||port>65535)throw Error('--port must be the local loopback port');
if(typeof evidenceDir!=='string'||!path.isAbsolute(evidenceDir))throw Error('--evidence-dir must be an absolute path outside the repository');
if(!values.owner)throw Error('--owner is required: the wallet signature must recover the original wallet A');
const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..'),acl=defaultAcl();
ensurePrivateDir(evidenceDir,{acl,repoRoot});
const probe=createPasskeyProbe({rpId:new URL(origin).hostname,origin,verifyMessage:(m,s)=>Trx.verifyMessageV2(m,s),expectedOwner:values.owner});
const saveEvidence=report=>{
 const fileName=`probe-${new Date().toISOString().replace(/[:.]/g,'-')}-${report.runId.slice(0,8)}.json`;
 writePrivateFileExclusive({dir:evidenceDir,fileName,text:JSON.stringify(report,null,2)+'\n',acl,repoRoot});
 console.log(`探测报告已保存：${fileName}`);return fileName;
};
const accessToken=randomBytes(32).toString('base64url');
const server=http.createServer(createProbeApp({probe,origin,accessToken,saveEvidence}));
server.listen(port,'127.0.0.1',()=>console.log(`SyncNode V2.5 Passkey 探测页（本机 127.0.0.1:${port}，经 TLS 代理提供；令牌仅本次启动有效）：\n${origin}/probe/#t=${accessToken}`));
const stop=()=>{server.closeAllConnections();server.close(()=>{process.exitCode=0;});};process.on('SIGINT',stop);process.on('SIGTERM',stop);
