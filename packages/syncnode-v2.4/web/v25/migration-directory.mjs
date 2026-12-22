// Read only the explicitly selected directory. Never recurse, persist handles or request write access.
export async function selectDirectoryBackup(directory){
 const candidates=[];let entries=0;
 for await(const entry of directory.values()){
  if(++entries>128)throw Error('目录文件过多，请将待迁移备份放入单独目录');
  if(entry.kind!=='file'||!entry.name.toLowerCase().endsWith('.json'))continue;
  const file=await entry.getFile();
  if(file.size===0||file.size>65536)continue;
  let value;try{value=JSON.parse(await file.text());}catch{continue;}
  const c=value?.crypto??value?.Crypto;
  if(value?.version!==3||Boolean(value.crypto)===Boolean(value.Crypto)||c?.cipher!=='aes-128-ctr'||!['scrypt','pbkdf2'].includes(c.kdf))continue;
  if(['privateKey','privateKeyHex','mnemonic','mnemonicPhrase','password','seed'].some(k=>Object.hasOwn(value,k)))continue;
  candidates.push(file);
  if(candidates.length>1)throw Error('目录中有多个 V3 备份，请使用文件选择框明确选择');
 }
 if(candidates.length!==1)throw Error('目录中没有找到不超过 64 KiB 的加密 V3 JSON，请使用文件选择框');
 return candidates[0];
}
