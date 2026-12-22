"""Local fictional units only; optional SQLite persistence."""
import sqlite3, threading
class MockWallet:
    def __init__(self,path=':memory:'):
        self.lock=threading.RLock()
        self.db=sqlite3.connect(path,check_same_thread=False)
        self.db.execute('CREATE TABLE IF NOT EXISTS ledger (sequence INTEGER PRIMARY KEY, units INTEGER NOT NULL CHECK(units BETWEEN 1 AND 10))')
        self.db.execute("CREATE TABLE IF NOT EXISTS asset_ledger (sequence INTEGER PRIMARY KEY, asset TEXT NOT NULL CHECK(asset IN ('TRX','USDT-TRC20')), amount_microunits INTEGER NOT NULL CHECK(amount_microunits > 0))")
        self.db.commit()
        self.state='UNLOCKED'
    @property
    def transferred(self): return self.snapshot()['transferred']
    @property
    def balance(self): return self.snapshot()['balance']
    def transfer(self,units,approved=False):
        if approved is not True or type(units) is not int or not 0<units<=10: return False
        with self.lock:
            self.db.execute('BEGIN IMMEDIATE')
            try:
                if self.transferred+units>100: self.db.rollback(); return False
                self.db.execute('INSERT INTO ledger(units) VALUES (?)',(units,)); self.db.commit(); return True
            except Exception: self.db.rollback(); raise
    def set_locked(self): self.state='LOCKED'
    def set_unlocked(self): self.state='UNLOCKED'
    def transfer_asset(self,asset,amount_microunits,approved=False):
        if self.state!='UNLOCKED' or approved is not True or asset not in ('TRX','USDT-TRC20') or type(amount_microunits) is not int or amount_microunits<=0: return False
        with self.lock:
            self.db.execute('INSERT INTO asset_ledger(asset,amount_microunits) VALUES (?,?)',(asset,amount_microunits)); self.db.commit(); return True
    def asset_snapshot(self):
        with self.lock:
            rows=self.db.execute('SELECT asset,amount_microunits FROM asset_ledger ORDER BY sequence').fetchall()
            totals={'TRX':0,'USDT-TRC20':0}
            for asset,amount in rows: totals[asset]+=amount
            return {'transferred_microunits':totals,'ledger_count':len(rows),'wallet_state':self.state}
    def snapshot(self):
        with self.lock:
            ledger=[{'sequence':s,'units':u} for s,u in self.db.execute('SELECT sequence,units FROM ledger ORDER BY sequence')]
            total=sum(x['units'] for x in ledger)
            return {'balance':1000-total,'transferred':total,'ledger':ledger}
    def close(self): self.db.close()
