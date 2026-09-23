/**
 * Resolver-level deadlines aligned with `utilities/src/time/time.ts` (`GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS`).
 * Used for optional upstream enrichment — return local/materialized data when the budget is exceeded.
 */

export class ResolverDeadlineError extends Error {
  readonly deadlineMs: number

  constructor(label: string, deadlineMs: number) {
    super(`${label} exceeded ${deadlineMs}ms deadline`)
    this.name = 'ResolverDeadlineError'
    this.deadlineMs = deadlineMs
  }
}

export async function withResolverDeadline<T>(
  label: string,
  deadlineMs: number,
  fn: () => Promise<T>,
): Promise<T> {
  if (!Number.isFinite(deadlineMs) || deadlineMs <= 0) {
    return fn()
  }

  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      fn(),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new ResolverDeadlineError(label, deadlineMs)), deadlineMs)
      }),
    ])
  } finally {
    if (timer != null) {
      clearTimeout(timer)
    }
  }
}
