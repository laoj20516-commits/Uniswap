import { ColorTokens } from 'tamagui'
import { Text } from 'ui/src/components/text/Text'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'

/** Optional inline card copy (heading). */
export type InlineCardOptionalContent = string | JSX.Element | undefined

/** Required inline card copy (description). */
export type InlineCardRequiredContent = string | JSX.Element

/**
 * Values that must not become direct children of Tamagui `Flex` / `View`.
 * Includes `''` from `{value && <Node />}` when `value` is an empty string.
 */
export function isAbsentInlineCardContent(
  content: unknown,
): content is null | undefined | false | '' {
  return content === undefined || content === null || content === false || content === ''
}

/**
 * Coerce string fields into `<Text>`; pass JSX through unchanged.
 * Returns `undefined` for absent / blank strings so callers never render bare text nodes under `Flex`.
 */
export function resolveInlineCardContent(
  content: InlineCardOptionalContent,
  color: ColorTokens,
): JSX.Element | undefined {
  if (isAbsentInlineCardContent(content)) {
    return undefined
  }
  if (typeof content === 'string') {
    const normalized = trimmedNonEmptyOrUndefined(content)
    if (!normalized) {
      return undefined
    }
    return (
      <Text color={color} variant="body3">
        {normalized}
      </Text>
    )
  }
  return content
}

/** Same as {@link resolveInlineCardContent} but description is required at the API boundary. */
export function resolveInlineCardDescription(
  description: InlineCardRequiredContent,
  color: ColorTokens = '$neutral2',
): JSX.Element | undefined {
  if (typeof description === 'string') {
    return resolveInlineCardContent(description, color)
  }
  if (isAbsentInlineCardContent(description)) {
    return undefined
  }
  return description
}

export { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'
