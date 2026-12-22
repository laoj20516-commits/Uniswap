// Summarize a .cpuprofile: wall span, top self time by function and by file.
import fs from 'node:fs';
for(const file of process.argv.slice(2)){
 const p=JSON.parse(fs.readFileSync(file,'utf8'));
 const byId=new Map(p.nodes.map(n=>[n.id,n]));
 const self=new Map();
 for(let i=0;i<p.samples.length;i++)self.set(p.samples[i],(self.get(p.samples[i])??0)+(p.timeDeltas[i]??0));
 const fn=new Map(),files=new Map();
 for(const [id,us] of self){
  const cf=byId.get(id).callFrame;const where=(cf.url||'(native)').replace(/^file:\/\/\/D:\/my-uniswap-interface-main\//,'');
  const k=`${cf.functionName||'(anon)'} ${where}:${cf.lineNumber+1}`;fn.set(k,(fn.get(k)??0)+us);
  const f=/node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(where)?.[1]??where.split('/').slice(0,4).join('/');files.set(f,(files.get(f)??0)+us);
 }
 const ms=us=>(us/1000).toFixed(0).padStart(7);
 console.log(`\n== ${file}  span ${((p.endTime-p.startTime)/1000).toFixed(0)} ms`);
 console.log('-- by package/file');for(const [k,v] of [...files].sort((a,b)=>b[1]-a[1]).slice(0,15))console.log(ms(v),k);
 console.log('-- by function');for(const [k,v] of [...fn].sort((a,b)=>b[1]-a[1]).slice(0,15))console.log(ms(v),k);
}
