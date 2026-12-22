/**
 * When tokenProjects is served from the official interface gateway, nested Token fields
 * must not be re-resolved from local data (standard/feeData/protectionInfo/null decimals).
 *
 * Uses WeakSet (not a property on the object) so JSON compare / Redis cache stay clean.
 */
const officialUpstreamProjects = new WeakSet<object>()
const officialUpstreamTokens = new WeakSet<object>()
const officialUpstreamFeeData = new WeakSet<object>()
const officialUpstreamProtectionInfo = new WeakSet<object>()
const officialUpstreamBlockaidFees = new WeakSet<object>()

export type OfficialTokenProjectsUpstreamMarker = object

export function isOfficialTokenProjectsUpstream(
  parent: OfficialTokenProjectsUpstreamMarker | null | undefined,
): boolean {
  if (parent == null || typeof parent !== 'object') {
    return false
  }
  return officialUpstreamTokens.has(parent) || officialUpstreamProjects.has(parent)
}

/** True when the parent object explicitly set the field (including JSON `null`). */
export function officialUpstreamHasField(
  parent: Record<string, unknown> | null | undefined,
  field: string,
): boolean {
  if (parent == null || typeof parent !== 'object') {
    return false
  }
  return Object.prototype.hasOwnProperty.call(parent, field)
}

function markOfficialNestedTokenFields(token: Record<string, unknown>): void {
  const feeData = token.feeData
  if (feeData != null && typeof feeData === 'object') {
    officialUpstreamFeeData.add(feeData)
  }
  const protectionInfo = token.protectionInfo
  if (protectionInfo != null && typeof protectionInfo === 'object') {
    officialUpstreamProtectionInfo.add(protectionInfo)
    const blockaidFees = (protectionInfo as Record<string, unknown>).blockaidFees
    if (blockaidFees != null && typeof blockaidFees === 'object') {
      officialUpstreamBlockaidFees.add(blockaidFees)
    }
  }
}

export function isOfficialUpstreamFeeData(parent: object | null | undefined): boolean {
  return parent != null && officialUpstreamFeeData.has(parent)
}

export function isOfficialUpstreamProtectionInfo(parent: object | null | undefined): boolean {
  return parent != null && officialUpstreamProtectionInfo.has(parent)
}

export function isOfficialUpstreamBlockaidFees(parent: object | null | undefined): boolean {
  return parent != null && officialUpstreamBlockaidFees.has(parent)
}

export function markOfficialTokenProjectsUpstream<T extends { tokens?: Array<unknown> | null }>(
  projects: T[],
): T[] {
  for (const project of projects) {
    if (project != null && typeof project === 'object') {
      officialUpstreamProjects.add(project)
    }
    const tokens = project?.tokens
    if (!Array.isArray(tokens)) {
      continue
    }
    for (const token of tokens) {
      if (token != null && typeof token === 'object') {
        officialUpstreamTokens.add(token)
        markOfficialNestedTokenFields(token as Record<string, unknown>)
      }
    }
  }
  return projects
}
