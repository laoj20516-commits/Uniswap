"""Generate a small self-contained PDF summary; no external data."""
from pathlib import Path

def make_pdf(data,path='evidence/b01/acceptance.pdf'):
 try:
  from reportlab.lib.pagesizes import A4
  from reportlab.pdfgen import canvas
 except ImportError as exc: raise RuntimeError('Install reportlab: pip install reportlab') from exc
 p=Path(path); p.parent.mkdir(parents=True,exist_ok=True); c=canvas.Canvas(str(p),pagesize=A4); w,h=A4
 c.setTitle('SyncNode Defensive Lab B01 v1.0')
 lines=['SyncNode Defensive Lab v1.0 - B01','Scope: SYNTHETIC DEFENSIVE SIMULATION','',f"Scenario: {data.get('scenario','ALL')}",f"Records: {data.get('summary',{}).get('total','n/a')}",f"Passed: {data.get('summary',{}).get('passed','n/a')}",f"Failed: {data.get('summary',{}).get('failed','n/a')}",f"SHA-256: {data.get('sha256','n/a')}",'','L3 Docker / L4 Windows / L5 iOS require separate real-environment evidence.','This report does not claim real iOS validation.']
 y=h-60
 for line in lines: c.drawString(48,y,line[:110]); y-=22
 c.save(); return str(p)
