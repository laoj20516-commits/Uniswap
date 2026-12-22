"""Append-only JSONL audit with hash-linked records (local lab evidence)."""
import json, hashlib, time
from pathlib import Path
class AuditLog:
 def __init__(self,path='evidence/b01/audit.jsonl'): self.path=Path(path); self.path.parent.mkdir(parents=True,exist_ok=True)
 def append(self,event,data):
  prev='0'*64
  if self.path.exists():
   lines=self.path.read_text(encoding='utf-8').splitlines()
   if lines: prev=json.loads(lines[-1])['hash']
  body={'time':time.time(),'event':event,'data':data,'previous_hash':prev}
  body['hash']=hashlib.sha256(json.dumps(body,sort_keys=True,separators=(',',':')).encode()).hexdigest()
  with self.path.open('a',encoding='utf-8') as f: f.write(json.dumps(body,ensure_ascii=False)+'\n')
  return body
 def verify(self):
  prev='0'*64
  if not self.path.exists(): return True
  for line in self.path.read_text(encoding='utf-8').splitlines():
   try:
    row=json.loads(line); claimed=row.pop('hash')
    if row.get('previous_hash')!=prev or hashlib.sha256(json.dumps(row,sort_keys=True,separators=(',',':')).encode()).hexdigest()!=claimed:return False
    prev=claimed
   except (ValueError,KeyError,TypeError): return False
  return True
