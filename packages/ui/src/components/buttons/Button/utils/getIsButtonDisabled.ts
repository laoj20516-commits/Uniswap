export const getIsButtonDisabled = ({
  disabled,
  isDisabled: legacyIsDisabled,
  loading,
}: {
  disabled?: boolean
  /** @deprecated Use `disabled` */
  isDisabled?: boolean
  loading?: boolean
}): boolean => ((disabled ?? legacyIsDisabled) || loading) ?? false
