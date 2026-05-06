import React, { type ReactElement } from 'react'
import { View } from 'react-native'

export const RotatableChevron = (): ReactElement | null => null
export const Verified = (): ReactElement | null => null

/** Used by `CloseButton` and modals; keep minimal so Jest does not load the full icon bundle. */
export function X(): ReactElement {
  return React.createElement(View)
}
