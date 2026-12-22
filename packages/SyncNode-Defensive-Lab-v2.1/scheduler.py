"""Cooperative cancellation for synthetic replay only."""
import threading
class Scheduler:
    def __init__(self): self.cancel=threading.Event(); self.thread=None
    def start(self,callback,delay=2):
        if self.thread and self.thread.is_alive(): return False
        self.cancel.clear()
        def work():
            if not self.cancel.wait(delay): callback(self.cancel)
        self.thread=threading.Thread(target=work,daemon=True); self.thread.start(); return True
    def stop(self): self.cancel.set()
