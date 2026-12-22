export type RecordE2eBackendIssueInput = {
  severity: 'warn' | 'error'
  code: string
  message: string
  requestId: string
  correlationId?: string
  method?: string
  url?: string
  statusCode?: number
  context?: Record<string, unknown>
}

export function recordE2eBackendIssue(input: RecordE2eBackendIssueInput): string | null
