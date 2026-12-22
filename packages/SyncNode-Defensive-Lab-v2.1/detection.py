"""Local synthetic-only rules; no device or credential collection."""
import hashlib, base64
MARKER='LAB_CANARY_NOT_A_SECRET'
def sri(data):
    return 'sha256-'+base64.b64encode(hashlib.sha256(data).digest()).decode()
from privacy import redact, contains
def csp_valid(policy):
    directives={}
    for part in policy.split(';'):
        words=part.split()
        if words:
            if words[0] in directives: return False
            directives[words[0]]=words[1:]
    return all(directives.get(k)==[v] for k,v in {'default-src':"'none'",'script-src':"'self'",'object-src':"'none'",'base-uri':"'none'"}.items()) and not any(k.startswith('script-src-') for k in directives)
POLICY="default-src 'none'; script-src 'self'; object-src 'none'; base-uri 'none'"
RULES={
 'web_integrity':lambda x: csp_valid(x['csp']) and sri(x['script'].encode())==x['integrity'],
 'dwell_replay':lambda x: x['elapsed']>=x['threshold'] and x['event']=='scheduled',
 'permission':lambda x: x['uid']>0 and x['caps']==0 and x['nnp'] is True,
 'sandbox':lambda x: x['network']=='none' and x['readonly'] is True and not x['host_mounts'],
 'wallet_storage':lambda x: x['mode']==0o600 and not contains(x['public']),
 'input_privacy':lambda x: not contains(x['log']),
 'secret_marker':lambda x: not contains(x['public']),
}
def evaluate(module, observation):
    try: return 'PASS' if RULES[module](observation) else 'ALERT'
    except (KeyError,TypeError,ValueError,AttributeError): return 'BLOCK'

def fixtures():
    script='/* harmless lab fixture */'
    return {
      'web_integrity':({'csp':POLICY,'script':script,'integrity':sri(script.encode())},{'csp':POLICY,'script':script+' changed','integrity':sri(script.encode())}),
      'dwell_replay':({'elapsed':2,'threshold':2,'event':'scheduled'},{'elapsed':0,'threshold':2,'event':'scheduled'}),
      'permission':({'uid':65534,'caps':0,'nnp':True},{'uid':0,'caps':0,'nnp':True}),
      'sandbox':({'network':'none','readonly':True,'host_mounts':[]},{'network':'bridge','readonly':True,'host_mounts':[]}),
      'wallet_storage':({'mode':0o600,'public':''},{'mode':0o644,'public':MARKER}),
      'input_privacy':({'log':'[REDACTED]'},{'log':MARKER}),
      'secret_marker':({'public':''},{'public':MARKER})}
