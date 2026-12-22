# v3.0 完整工程目录基线

包根：`packages/syncnode-security-mechanism-lab-v3/`（对应交付名 SyncNode-Security-Mechanism-Verification-Lab-v3.0）

```text
├── upstream/
│   ├── manifests/
│   ├── version-locks/
│   ├── licenses/
│   ├── supply-chain/
│   └── trees/          # gitignored shallow clones (MS01+)
├── layers/
│   ├── L01-browser/
│   ├── L02-operating-system/
│   │   ├── android-root-lab/    # A01—A16
│   │   └── apple-security-lab/
│   ├── L03-cryptography/
│   ├── L04-identity/
│   ├── L05-authorization/
│   └── L06-formal-verification/
├── infrastructure/     # M01—M12
├── teams/{red,blue,purple,white}/
├── verification/       # V01—V18
├── formal-models/      # INV01—INV10
├── runtime-security/   # S01—S14
├── environments/{windows,wsl,docker,android,macos}/
├── dashboard/          # Vue 3 PWA 只读控制台（STATUS/门禁/证据）
├── scheduler/
├── evidence/
├── recovery/
├── tests/
├── acceptance/G01-G24/
└── release/
```

当前多为占位 README；**禁止**用空壳冒充已集成。最终 ZIP：`SyncNode-Security-Mechanism-Verification-Lab-v3.0-FINAL.zip`（MS08 + G01—G24 全过后方可宣称）。
