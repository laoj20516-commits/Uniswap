const fs=require('fs'),path=require('path'),src=process.argv[2],w=process.argv[3],hash=f=>require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const rows=fs.readFileSync(src+'/SHA256SUMS.txt','utf8').trim().split(/\r?\n/),bad=[]
for(let row of rows){let name=row.slice(66),p=path.resolve(src,name);if(!p.startsWith(path.resolve(src)+path.sep)||!fs.existsSync(p)||hash(p)!==row.slice(0,64))bad.push(name)}
const refs=fs.readdirSync(src+'/references')
console.log(rows.length,bad.length,bad.slice(0,4),refs.length)
fs.writeFileSync(w+'/ARCHIVE.json',JSON.stringify({rows:rows.length,bad,refs},null,2))
