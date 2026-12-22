"""Pinned release asset hashes; manifest must be trusted separately."""
import json
from detection import sri
ASSETS=('app.js','app.css','dashboard.html')
def verify_assets(base):
    manifest=json.loads((base/'release-integrity.json').read_text())
    if set(manifest)!=set(ASSETS): raise ValueError('invalid manifest')
    for name in ASSETS:
        if sri((base/name).read_bytes())!=manifest[name]: raise ValueError('asset integrity failure: '+name)
    return manifest
