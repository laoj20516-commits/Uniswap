"""Replay fixed safe observations through independent rules."""
from lab import digest
from detection import fixtures,evaluate,redact
MODULES=tuple(fixtures())
def report():
    rows=[]
    for module,pair in fixtures().items():
        for observation in pair:
            rows.append({'module':module,'synthetic':True,'observation':redact(observation),'decision':evaluate(module,observation)})
    body={'scope':'SYNTHETIC_ONLY','records':rows}
    return {**body,'sha256':digest(body)}
def verify(value): return value==report()
