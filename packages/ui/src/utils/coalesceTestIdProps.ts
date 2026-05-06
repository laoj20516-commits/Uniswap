/**
 * `react-native-web` maps `testID` → DOM `data-testid` in `createDOMProps` for plain `View`.
 * Call sites often pass `data-testid` (RTL / web); Tamagui’s RN-targeted split also drops raw
 * `data-*` keys. Coalesce so `testID` is set when only `data-testid` was provided; explicit
 * non-empty `testID` wins over `data-testid` / `data-testId`.
 *
 * **Animated Tamagui frames** use `"animation" in props` to enable the animation driver, which
 * can prevent `testID` from mapping to the DOM host. Callers that need stable `data-testid`
 * omit the `animation` key when a host test id is present (see `resolveHostTestableButtonFrameProps`,
 * `TouchableArea`, web `Switch`).
 */
export type CoalescedTestIdProps<P extends object> = Omit<P, 'data-testid' | 'data-testId'> & {
  testID?: string
}

export function coalesceTestIdProps<P extends object>(props: P): CoalescedTestIdProps<P> {
  const copy = { ...(props as Record<string, unknown>) }
  const fromData = copy['data-testid'] ?? copy['data-testId']
  delete copy['data-testid']
  delete copy['data-testId']
  if (typeof fromData === 'string' && fromData.length > 0) {
    const existing = copy.testID
    if (existing === undefined || existing === null || existing === '') {
      copy.testID = fromData
    }
  }
  return copy as CoalescedTestIdProps<P>
}

/** Resolved host id for test harnesses / Cypress after {@link coalesceTestIdProps}. */
export function getHostTestId(props: Record<string, unknown>): string | undefined {
  const tid = props.testID
  return typeof tid === 'string' && tid.length > 0 ? tid : undefined
}
