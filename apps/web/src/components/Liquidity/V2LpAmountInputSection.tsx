import { LpAmountInputForm, type LpAmountInputFormProps } from 'components/Liquidity/LpAmountInputForm'
import type { ReactNode } from 'react'
import { Flex, Text } from 'ui/src'

export type V2LpAmountInputSectionProps = LpAmountInputFormProps & {
  /** Optional helper above the LP share input (e.g. migrate description). */
  description?: ReactNode
}

/**
 * V2 LP share input section: requires `pair` on the position / migrate context.
 */
export function V2LpAmountInputSection({
  pair,
  description,
  ...formProps
}: V2LpAmountInputSectionProps) {
  return (
    <Flex gap="$gap12" width="100%">
      {description ? (
        <Text variant="body3" color="$neutral2">
          {description}
        </Text>
      ) : null}
      <LpAmountInputForm pair={pair} {...formProps} />
    </Flex>
  )
}
