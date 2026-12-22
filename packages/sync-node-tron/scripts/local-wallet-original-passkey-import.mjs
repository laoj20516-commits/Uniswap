// Explicit local import command. Defaults to preview; only --confirm reads the chosen source copy and writes sidecar.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultAcl } from './local-wallet-keyfile.mjs';
import { parseTronlinkSnapshotText } from './local-wallet-tronlink-import.mjs';
import { defaultChromeUserDataDir, countChromeProcesses } from './local-wallet-tronlink-source.mjs';
import { loadOriginalTronlinkEnvelope } from './local-wallet-tronlink-original-envelope.mjs';
import { saveOriginalNativeEnvelope } from './local-wallet-original-native.mjs';
async function main(){
  const args=process.argv.slice(2),opts={};
  while(args.length){const flag=args.shift();if(flag==='--confirm'){if(opts.confirm)throw Error('参数重复');opts.confirm=true;continue;}
    if(!['--snapshot','--profile','--user-data-dir'].includes(flag)||opts[flag]||!args[0]||args[0].startsWith('--'))throw Error('用法：--snapshot <已配置的密文快照> --profile <Chrome Profile> [--user-data-dir <目录>] [--confirm]');opts[flag]=args.shift();}
  if(!opts['--snapshot']||!opts['--profile'])throw Error('用法：--snapshot <已配置的密文快照> --profile <Chrome Profile> [--user-data-dir <目录>] [--confirm]');
  const snapshotFile=path.resolve(opts['--snapshot']);const snapshot=parseTronlinkSnapshotText(fs.readFileSync(snapshotFile,'utf8'));
  if(!opts.confirm){console.log(JSON.stringify({mode:'PREVIEW',owner:snapshot.owner.base58,profile:opts['--profile'],sourceVersion:snapshot.ciphertextSha256,output:snapshotFile+'.original-envelope.json',walletRead:false,credentialAuthenticated:false,note:'核对后以 --confirm 显式导入；需关闭 Chrome。不会签名或广播。'}));return;}
  const acl=defaultAcl();if(acl.inspect(snapshotFile).problems.length)throw Error('原密文快照权限不符合要求');
  const envelope=await loadOriginalTronlinkEnvelope({userDataDir:opts['--user-data-dir']?path.resolve(opts['--user-data-dir']):defaultChromeUserDataDir(),profile:opts['--profile'],acl,countChrome:()=>countChromeProcesses()});
  const result=saveOriginalNativeEnvelope({envelope,snapshotFile,acl,repoRoot:path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..')});
  console.log(JSON.stringify({...result,mode:'IMPORTED_ENCRYPTED_ONLY',credentialAuthenticated:false,broadcast:false}));
}
main().catch(e=>{console.error(e instanceof Error&&/^用法：/.test(e.message)?e.message:`导入停止［${e?.code??'IMPORT_FAILED'}］；未认证凭据、未签名或广播`);process.exitCode=1;});
