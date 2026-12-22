# SyncNode Bypass Security Lab v1.0

防御实验集成基线见 [BASELINE.zh.md](BASELINE.zh.md)。仅合成样本与虚拟账户；不访问真实钱包密钥或生产数据；不宣称生产 E2E。

## 复用关系

- 继承 **Defensive Lab v2.2** 的 R01—R10 / 四队审批 / SQLite 检查点语义（本包内重实现，路径独立）。
- **统一授权六层**在 `src/unified_auth.py`（磁盘上未检出独立「Unified Authorization Lab v1.0」包时以本模块承载）。

## Windows

```powershell
$py = 'C:\Program Files\Python310\python.exe'
cd packages\SyncNode-Bypass-Security-Lab-v1.0
& $py -B tools\fetch_upstream_wrapper.py   # 或: node tools\fetch-upstream.mjs
cd web; npm ci --ignore-scripts; cd ..
& $py -B tools\run_acceptance.py
& $py -B tools\package_release.py
```

## 验收物

- `ACCEPTANCE-REPORT.zh.md`
- `UPSTREAM-MANIFEST.json`
- `TEST-REPORT.json`
- `dist/SyncNode-Bypass-Security-Lab-Full-Integrated.zip`
- `dist/SyncNode-Bypass-Security-Lab-Full-Integrated.sha256`

## Docker

```text
docker compose build
docker compose run --rm bypass-lab
```

WSL / Docker / iOS 真机必须各自留运行证据；未出证不得标 PASS。
