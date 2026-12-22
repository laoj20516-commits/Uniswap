"""Only fictional lab markers, never real credential collection."""
MARKERS=('LAB_CANARY_NOT_A_SECRET','LAB_FIXTURE_CACHE','LAB_FIXTURE_INPUT','LAB_FIXTURE_KEYSTORE')
def contains(value):
    if isinstance(value,str): return any(m in value for m in MARKERS)
    if isinstance(value,dict): return any(contains(k) or contains(v) for k,v in value.items())
    if isinstance(value,(list,tuple)): return any(map(contains,value))
    return False

def redact(value):
    if isinstance(value,str):
        for m in MARKERS: value=value.replace(m,'[REDACTED]')
        return value
    if isinstance(value,(list,tuple)): return [redact(v) for v in value]
    if isinstance(value,dict):
        out={}
        for k,v in value.items():
            key=redact(k)
            if key in out: raise ValueError('redacted key collision')
            out[key]=redact(v)
        return out
    return value
