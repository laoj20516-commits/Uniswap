import * as acm from 'aws-cdk-lib/aws-certificatemanager'
import * as route53 from 'aws-cdk-lib/aws-route53'
import { Construct } from 'constructs'

export type BackendDnsMode = 'none' | 'route53' | 'cloudflare'

export interface BackendDnsConfig {
  mode: BackendDnsMode
  /** FQDN served by the ALB, e.g. `api.example.com` */
  apiHostname?: string
  /**
   * Route53 hosted zone name (parent zone), e.g. `example.com`.
   * Used for `HostedZone.fromLookup` or `fromHostedZoneAttributes` with `hostedZoneId`.
   */
  hostedZoneName?: string
  /** Avoid lookup during synth when zone id is known */
  hostedZoneId?: string
  /**
   * Existing ACM certificate ARN in the **same region as the ALB**.
   * Required for `cloudflare` mode. Optional for `route53` (DNS-validated cert created when omitted).
   */
  certificateArn?: string
}

export interface ResolvedBackendDns {
  certificate?: acm.ICertificate
  domainName?: string
  domainZone?: route53.IHostedZone
  enableHttps: boolean
}

export function resolveBackendDns(
  scope: Construct,
  dns: BackendDnsConfig | undefined,
): ResolvedBackendDns {
  if (!dns || dns.mode === 'none') {
    return { enableHttps: false }
  }

  const apiHostname = dns.apiHostname?.trim()
  if (!apiHostname) {
    throw new Error('backend dns: apiHostname is required when dnsMode is route53 or cloudflare')
  }

  if (dns.mode === 'cloudflare') {
    const arn = dns.certificateArn?.trim()
    if (!arn) {
      throw new Error('backend dns (cloudflare): certificateArn is required (ACM in ALB region)')
    }
    return {
      enableHttps: true,
      certificate: acm.Certificate.fromCertificateArn(scope, 'AlbCertificate', arn),
    }
  }

  // route53
  const zoneName = dns.hostedZoneName?.trim()
  if (!zoneName && !dns.hostedZoneId?.trim()) {
    throw new Error('backend dns (route53): hostedZoneName or hostedZoneId is required')
  }

  const domainZone = dns.hostedZoneId?.trim()
    ? route53.HostedZone.fromHostedZoneAttributes(scope, 'ApiHostedZone', {
        hostedZoneId: dns.hostedZoneId.trim(),
        zoneName: zoneName ?? apiHostname.split('.').slice(-2).join('.'),
      })
    : route53.HostedZone.fromLookup(scope, 'ApiHostedZone', {
        domainName: zoneName!,
      })

  const certificate = dns.certificateArn?.trim()
    ? acm.Certificate.fromCertificateArn(scope, 'AlbCertificate', dns.certificateArn.trim())
    : new acm.Certificate(scope, 'AlbCertificate', {
        domainName: apiHostname,
        validation: acm.CertificateValidation.fromDns(domainZone),
      })

  return {
    enableHttps: true,
    certificate,
    domainName: apiHostname,
    domainZone,
  }
}
