import json, pathlib, subprocess, sys, tempfile
root=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'desktop'))
from path_metadata import valid
cases=json.loads((root/'tests/syntax-cases.json').read_text(encoding='utf-8'))
with tempfile.TemporaryDirectory() as out:
    src=root/'app/src/main/java/lab/syncnode/inspector/PathMetadata.java'
    cmd=['javac','-encoding','UTF-8','-d',out,str(src)]
    print('COMMAND',cmd,flush=True); subprocess.run(cmd,check=True); print('EXIT 0',flush=True)
    cmd=['java','-cp',out,'lab.syncnode.inspector.PathMetadata',*[c['path'] for c in cases]]
    print('COMMAND',cmd,flush=True); r=subprocess.run(cmd,check=True,capture_output=True,text=True); print('EXIT 0',flush=True)
    results=r.stdout.splitlines(); assert len(results)==len(cases)
    for i,(c,j) in enumerate(zip(cases,results),1):
        assert valid(c['path']) is c['valid']
        assert j==('VALID_SYNTAX' if c['valid'] else 'REJECTED')
        print(f'PASS {i}: {j}')
print(f'{len(cases)}/{len(cases)} PASS; Java class from Android source tree, not APK or UI execution')
