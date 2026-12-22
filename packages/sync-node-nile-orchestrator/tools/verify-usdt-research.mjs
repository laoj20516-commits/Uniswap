import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const root=new URL('../contracts/nile/TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf/',import.meta.url);
let checked=0;
for(const folder of ['reproduction','history']) {
  const dir=new URL(folder+'/',root);
  const sums=JSON.parse(await fs.readFile(new URL('SHA256SUMS.json',dir),'utf8'));
  for(const [name,sum]of Object.entries(sums)) {
    assert.ok(!name.includes('..')&&!name.startsWith('/')&&!name.includes('\\'));
    const bytes=await fs.readFile(new URL(name,dir));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sum,`${folder}/${name}`);checked++;
  }
}
console.log(JSON.stringify({checksummedResearchFiles:checked,verified:true,mode:'offline'}));
