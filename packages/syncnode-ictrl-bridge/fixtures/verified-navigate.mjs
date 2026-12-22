/** Lab fixture — stands in for a verified Runner navigate() binding in unit tests. */
export async function navigate({ deviceId, step }) {
  return { ok: true, deviceId, step };
}
