"""Fictional in-memory keystore. Never stores real wallet material."""
import hashlib, secrets, threading

class MockKeystore:
    def __init__(self):
        self._lock=threading.RLock(); self._items={}; self._unlocked=False; self._audit=[]
    def unlock(self, passphrase):
        if not isinstance(passphrase,str) or passphrase != 'LAB-ONLY-UNLOCK':
            self._audit.append({'action':'unlock','decision':'DENY'}); return False
        with self._lock: self._unlocked=True; self._audit.append({'action':'unlock','decision':'ALLOW'}); return True
    def lock(self):
        with self._lock: self._unlocked=False; self._audit.append({'action':'lock','decision':'ALLOW'})
    def put_canary(self, label='synthetic-seed-canary'):
        if not self._unlocked: raise PermissionError('keystore locked')
        token='CANARY-'+secrets.token_hex(8)
        with self._lock: self._items[label]=hashlib.sha256(token.encode()).hexdigest()
        return {'label':label,'stored':True,'material':'NEVER_EXPORTED'}
    def read_metadata(self,label):
        with self._lock:
            allowed=self._unlocked and label in self._items
            self._audit.append({'action':'read_metadata','label':label,'decision':'ALLOW' if allowed else 'DENY'})
            if not allowed: raise PermissionError('keystore access denied')
            return {'label':label,'digest':self._items[label]}
    def snapshot(self): return {'locked':not self._unlocked,'entries':len(self._items),'audit':list(self._audit)}
