# Audit evidence package

The generated package is a reproducible inventory for an independent reviewer. The project has
**not completed a third-party security audit**. Internal tests, static checks, code hashes, and this
package are not substitutes for one.

Generate with:

```text
ts-node scripts/release/generate-audit-package.ts
```

The output directory contains:

- `audit-package.json`: package status, file inventory, chain-manifest provenance, and generator
  environment.
- `SHA256SUMS`: SHA-256 checksums over each source file, using repository-relative paths.
- `PROVENANCE.json`: generation time, generator checksum, Node/platform, commit when available,
  and a hash of Git status (the status text itself is omitted).

Validate `audit-package.json` against `security/audit-package.schema.json`. Independently recompute
all checksums from the exact review checkout. A null commit or working-tree state means Git
provenance was unavailable and must be documented by the reviewer.

Deployment manifests are included only from chain-isolated `deployments/v2/<chainId>.json` and
`deployments/v3/<chainId>.json` locations. Legacy network-name files are intentionally excluded.
Never add `.env`, keys, monitoring output, transaction plans, or incident evidence containing
sensitive data to an audit package.
