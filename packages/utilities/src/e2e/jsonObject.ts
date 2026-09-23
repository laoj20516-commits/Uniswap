import type { E2eJsonObject, E2eJsonObjectWire } from 'utilities/src/e2e/types.js'

/**
 * Merge JSON-serializable E2E payloads without writing `undefined` values.
 * Used by trace issues, diagnostics, and backend request snapshots.
 */
export function mergeE2eJsonObjects(
  ...parts: readonly (E2eJsonObject | undefined)[]
): E2eJsonObject {
  const merged: E2eJsonObject = {}
  for (const part of parts) {
    if (!part) {
      continue
    }
    for (const [key, value] of Object.entries(part)) {
      if (value !== undefined) {
        merged[key] = value
      }
    }
  }
  return merged
}

/** Node/test side: encode {@link E2eJsonObject} for Playwright `page.evaluate`. */
export function encodeE2eJsonObjectForPlaywright(value: E2eJsonObject): E2eJsonObjectWire {
  return JSON.stringify(value)
}

/** App bundle side: decode wire payload written by {@link encodeE2eJsonObjectForPlaywright}. */
export function decodeE2eJsonObjectFromPlaywright(wire: E2eJsonObjectWire): E2eJsonObject {
  const decoded: E2eJsonObject = JSON.parse(wire)
  return decoded
}

/** @deprecated Use {@link encodeE2eJsonObjectForPlaywright} */
export const encodeE2eJsonObjectForEvaluate = encodeE2eJsonObjectForPlaywright

/** @deprecated Use {@link decodeE2eJsonObjectFromPlaywright} */
export const decodeE2eJsonObjectFromEvaluate = decodeE2eJsonObjectFromPlaywright
