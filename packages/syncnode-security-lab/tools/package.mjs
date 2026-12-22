import fs from 'node:fs';import path from 'node:path';import{createHash}from'node:crypto';import{execFileSync}from'node:child_process';import{fileURLToPath}from'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));process.chdir(root);
const inputs=['package.json','package-lock.json','tsconfig.json','vite.config.ts','index.html','.gitignore','.env.example','README.md','VERIFICATION.md','src','tests','tools','docs','docker','evidence','dist'];
function files(p){return fs.statSync(p).isDirectory()?fs.readdirSync(p).flatMap(n=>files(path.join(p,n))):[p];}
const hashes=Object.fromEntries(inputs.flatMap(files).filter(p=>!p.endsWith('manifest.json')).map(p=>[p.replaceAll('\\','/'),createHash('sha256').update(fs.readFileSync(p)).digest('hex')]));
fs.writeFileSync('evidence/manifest.json',JSON.stringify({algorithm:'SHA-256',files:hashes},null,2)+'\n');fs.mkdirSync('cache',{recursive:true});
const output=path.resolve('cache/SyncNode-Security-Lab-V2.zip');execFileSync('tar',['-a','-cf',output,...inputs],{stdio:'inherit'});console.log(output);
