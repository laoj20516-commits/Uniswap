// S06-05: route V2.5 artifact stores of tests that build createV25App to a temp dir (one-off edit script).
import fs from 'node:fs';
const files=process.argv.slice(2);
for(const file of files){
 const src=fs.readFileSync(file,'utf8');
 if(src.includes('isolateWorkflowArtifacts'))throw Error(file+': already isolated');
 const lines=src.split('\n');let last=-1,open=false;
 for(let i=0;i<lines.length;i++){
  const l=lines[i];
  if(open){if(/from\s+['"][^'"]+['"]\s*;?\s*$/.test(l)){open=false;last=i;}continue;}
  if(/^import\b/.test(l)){if(/from\s+['"][^'"]+['"]\s*;?\s*$|^import\s+['"]/.test(l))last=i;else open=true;continue;}
  if(l.trim()===''||/^\s*(\/\/|\/\*|\*)/.test(l))continue;
  break;
 }
 if(last<0)throw Error(file+': no imports');
 lines.splice(last+1,0,"import {isolateWorkflowArtifacts} from './helpers/workflow-artifacts.mjs';",'isolateWorkflowArtifacts();');
 fs.writeFileSync(file,lines.join('\n'));
 console.log(file,'after line',last+1,':',lines[last].slice(0,100));
}
