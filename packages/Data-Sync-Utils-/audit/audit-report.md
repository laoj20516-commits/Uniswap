# Security review status

## Current status

**Independent third-party audit: pending.**

No third-party audit report is included in this repository. Prior statements describing a
completed expert audit, resolved audit findings, or an absence of high-risk issues were
unsupported and have been removed.

## Available evidence

The repository contains automated tests, static-analysis configuration, an internal security
assessment, storage-layout baselines, operational checks, and a reproducible audit-package
generator. These materials can support review, but they are not an independent audit,
certification, or warranty.

Generate reviewer evidence with `scripts/release/generate-audit-package.ts` and follow
`docs/runbooks/release-and-audit.md`. The package includes SHA-256 checksums and available build
provenance and must retain the status `pending-third-party-audit`.

## Required before production approval

Define the exact commit and deployment scope, commission an independent smart-contract review,
triage all findings, retest remediations, and publish a verifiable final report or explicitly
document any accepted residual risk. Separately validate operational ownership, factory roles,
timelock delay, pause and rescue authority, implementation addresses, runtime code hashes, and
chain-isolated deployment manifests.
