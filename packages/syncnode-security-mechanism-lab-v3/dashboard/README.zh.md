# SMV Lab v3.0 · Vue PWA 控制台

独立只读壳：展示 `STATUS` / MS01 与 G01–G24 门禁 / `evidence/ms01` 快照。  
**不**修改、不代理 SyncNode R5.46–R5.48 生产 PWA。

```bash
cd packages/syncnode-security-mechanism-lab-v3/dashboard
npm install
npm run dev      # http://127.0.0.1:5179
npm run build    # dist/ 可静态托管
```

数据流：`npm run sync-data` 将仓库根 JSON 复制到 `public/data/`，Vue 仅 fetch 本地快照。
