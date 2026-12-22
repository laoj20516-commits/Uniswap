import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
const root=new URL('../',import.meta.url);
const p=spawnSync(process.execPath,['--stack_size=8192',fileURLToPath(new URL('reproduce-nile-usdt-worker.cjs',import.meta.url))],
  {cwd:fileURLToPath(root),stdio:'inherit',windowsHide:true});
if(p.error)throw p.error;
process.exitCode=p.status??1;
if(p.status===0&&process.argv.includes('--require-full-match')) {
  const report=JSON.parse(fs.readFileSync(new URL('../contracts/nile/TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf/reproduction/report.json',import.meta.url)));
  if(!report.fullRuntimeExact||!report.fullDeploymentWithArgumentsExact){console.error('STRICT_FULL_BYTECODE_MISMATCH: executable code matches, metadata does not.');process.exitCode=2;}
}
