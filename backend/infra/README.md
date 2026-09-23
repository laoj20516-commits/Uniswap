# Backend AWS CDK (`@uniswap/backend-infra`)

Standalone CDK app for the **interface backend** (Express on port 4000), separate from `packages/routing-api` (Lambda quote API).

## Production shape

| Component | AWS resource |
|-----------|----------------|
| Runtime | ECS Fargate task (`backend/Dockerfile`) |
| Ingress | Internet ALB → port 4000 `/health` |
| Secrets | **Secrets Manager** JSON → ECS task env |
| DNS (pick one) | **Route53** alias + ACM DNS validation, or **Cloudflare** CNAME → ALB |
| Metrics | CloudWatch Logs + EMF + `BackendForApiDashboard-{stage}` |

## Prerequisites

- AWS credentials (`CDK_DEFAULT_ACCOUNT`, `CDK_DEFAULT_REGION`)
- Bootstrapped CDK in that account/region
- `yarn install` at repo root

Fast template check (no Docker build): add `-c usePlaceholderImage=true` or `-c containerImageUri=...`.

## Quick deploy

### 1. Dashboard only

```bash
yarn workspace @uniswap/backend-infra deploy:dashboard
```

### 2. Service + new Secrets Manager template

Creates `uniswap-backend/{stage}/env` with placeholder keys (see `config/backend-secret-template.json`). Edit values in AWS Console, then redeploy ECS.

```bash
yarn workspace @uniswap/backend-infra cdk deploy BackendServiceStack \
  -c deployService=true \
  -c createBackendSecret=true \
  -c stage=prod
```

### 3. Route53 + auto ACM (DNS validation)

Hosted zone must exist in the same account. Prefer `hostedZoneId` to avoid `fromLookup` during CI.

```bash
yarn workspace @uniswap/backend-infra cdk deploy BackendServiceStack \
  -c deployService=true \
  -c dnsMode=route53 \
  -c apiHostname=api.example.com \
  -c hostedZoneName=example.com \
  -c hostedZoneId=Z1234567890ABC \
  -c backendSecretArn=arn:aws:secretsmanager:us-east-1:123456789012:secret:uniswap-backend/prod/env-AbCdEf
```

Outputs: `ApiBaseUrl` = `https://api.example.com`, Route53 alias to ALB.

### 4. Cloudflare origin (official pattern for orange-cloud / CDN)

1. Issue an **ACM certificate** in the **same region as the ALB** for `api.example.com` (DNS validation in Cloudflare or email).
2. Deploy with that cert ARN; **no** Route53 record is created.

```bash
yarn workspace @uniswap/backend-infra cdk deploy BackendServiceStack \
  -c deployService=true \
  -c dnsMode=cloudflare \
  -c apiHostname=api.example.com \
  -c certificateArn=arn:aws:acm:us-east-1:123456789012:certificate/xxxxxxxx \
  -c backendSecretArn=arn:aws:secretsmanager:us-east-1:123456789012:secret:uniswap-backend/prod/env-AbCdEf
```

3. In **Cloudflare DNS** for `example.com`:

| Type | Name | Target | Proxy |
|------|------|--------|-------|
| CNAME | `api` | `BackendServiceStack` output `LoadBalancerDNS` (ALB hostname) | Proxied or DNS only |

4. **SSL/TLS** (Cloudflare dashboard):

- **Full (strict)** — recommended when ACM on ALB is valid for `api.example.com`
- Origin server name / SNI: `api.example.com` (see output `CloudflareOriginServerName`)

5. Point the web app at the API:

- `BACKEND_BASE_URL=https://api.example.com`
- `REACT_APP_BACKEND_BASE_URL=https://api.example.com`

Grey-cloud (DNS only): browsers hit ALB directly; still use ACM on ALB.

### 5. ECR image (CI)

```bash
yarn workspace @uniswap/backend-infra cdk deploy BackendServiceStack \
  -c deployService=true \
  -c containerImageUri=123456789012.dkr.ecr.us-east-1.amazonaws.com/uniswap-backend:2026-05-25
```

## Context keys

| Key | Default | Meaning |
|-----|---------|---------|
| `stage` | `prod` | Resource name suffix |
| `deployService` | `false` | Synth/deploy `BackendServiceStack` |
| `containerImageUri` | — | ECR image (else Docker asset build) |
| `createBackendSecret` | `false` | Create SM secret with template keys |
| `backendSecretArn` | — | Import existing secret ARN |
| `backendSecretName` | — | Import by name |
| `dnsMode` | `none` | `none` \| `route53` \| `cloudflare` |
| `apiHostname` | — | FQDN, e.g. `api.example.com` |
| `hostedZoneName` | — | Route53 parent zone (`route53` mode) |
| `hostedZoneId` | — | Route53 zone id (avoids lookup) |
| `certificateArn` | — | ACM in ALB region; **required** for `cloudflare` |

## Secret JSON keys

Injected as ECS environment variables (see `bin/backend-secret-keys.ts`):

`SESSION_SECRET`, `API_KEY`, `TRADING_API_KEY`, `UNISWAP_X_API_KEY`, `DATABASE_URL`, `DATABASE_PASSWORD`, `REDIS_PASSWORD`, `THEGRAPH_API_KEY`, `ALCHEMY_API_KEY`, `BLOCKAID_API_KEY`, `TRM_EXTERNAL_API_KEY`, `FEEDATA_EXTERNAL_API_KEY`, `COINGECKO_API_KEY`

After updating the secret, run **ECS force new deployment** on the service.

## Stacks

- `BackendDashboardStack` — FOR + ECS CloudWatch dashboards
- `BackendServiceStack` — VPC, Fargate, ALB, optional Route53/ACM/Secrets

## Related docs

- [../docs/FOR_OBSERVABILITY.md](../docs/FOR_OBSERVABILITY.md)
- [../README-DEPLOYMENT.md](../README-DEPLOYMENT.md) (VM / PM2 alternative)
