/**
 * Jest --testPathPattern is a RegExp over file paths. Unescaped "." matches any character.
 * These helpers rewrite user-facing "filename-like" patterns so "foo.test" matches the literal ".test" segment.
 *
 * Used by config/jest-presets/jest/run-jest.mjs (and backend run-backend-tests.mjs).
 * Tests: jestPathPatternTransform.test.mjs
 */

/** Segment looks like user regex (wildcards / char classes) — do not escape dots. */
function segmentHasRegexMeta(segment) {
  return /[*+?^$[{]/.test(segment)
}

/**
 * Escape literal dots for a path fragment, without double-escaping existing "\.".
 */
function escapeLiteralDotsInSegment(segment) {
  if (segmentHasRegexMeta(segment)) {
    return segment
  }
  return segment.replace(/(?<!\\)\./g, '\\.')
}

/**
 * If the pattern contains "(" or ")", assume full regex and pass through.
 * Otherwise split on "|" (OR) and escape dots per branch (unless branch has regex meta).
 */
export function transformTestPathPatternForLiteralPaths(raw) {
  if (raw == null || raw === '') {
    return raw
  }
  if (/[()]/.test(raw)) {
    return raw
  }
  return raw
    .split('|')
    .map((part) => escapeLiteralDotsInSegment(part.trim()))
    .join('|')
}
