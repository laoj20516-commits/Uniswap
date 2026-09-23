/**
 * Read the typed value from either RN `onChange` (`nativeEvent.text`) or a DOM
 * `input`/`change` event (`target.value`). Tamagui Input is RN-web TextInput;
 * Playwright and real browser typing emit DOM events that must reach `onChangeText`.
 */
export function readInputChangeText(event: unknown): string | undefined {
  if (!event || typeof event !== 'object') {
    return undefined
  }
  const record = event as {
    nativeEvent?: { text?: unknown; target?: { value?: unknown } }
    target?: { value?: unknown }
  }
  if (typeof record.nativeEvent?.text === 'string') {
    return record.nativeEvent.text
  }
  if (typeof record.target?.value === 'string') {
    return record.target.value
  }
  if (typeof record.nativeEvent?.target?.value === 'string') {
    return record.nativeEvent.target.value
  }
  return undefined
}
