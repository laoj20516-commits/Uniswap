# Security policy

## Audit status

Third-party security audit: **pending**. Existing internal assessments, tests, static analysis,
source verification, and code-hash checks do not constitute an independent audit or guarantee that
the contracts are free of vulnerabilities.

## Reporting a vulnerability

Do not open a public issue for an unpatched vulnerability. Send maintainers a private report with
the affected commit, chain ID and addresses (if deployed), reproduction, impact, and suggested
mitigation. Do not include private keys, seed phrases, credentials, or unnecessary user data.

Maintainers should acknowledge the report, establish a private incident record, assess severity,
and coordinate disclosure after affected deployments are protected.

## Operational authority

- Node emergency pause, unpause, configuration, and rescue actions are owner-only.
- There is no global guardian.
- Factory administration and upgrades use declared roles and the configured timelock.
- Monitoring and planning tools are read-only or emit unsigned calldata; they never send
  transactions.
- On-chain actions cannot be automatically rolled back. Recovery requires separately reviewed and
  authorized follow-up transactions.

Follow `docs/runbooks/monitoring.md`, `docs/runbooks/emergency-response.md`, and
`docs/runbooks/release-and-audit.md`. Keep signing keys out of the repository, audit packages,
logs, and incident attachments. Use least-privilege access and independently verify chain ID,
contract addresses, code hashes, roles, ownership, pause state, calldata, and recipients.
