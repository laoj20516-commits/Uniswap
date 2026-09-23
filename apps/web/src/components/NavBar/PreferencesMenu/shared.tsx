import { styled, YStack } from 'ui/src'

export enum PreferencesView {
  SETTINGS = 'Settings',
  LANGUAGE = 'Language',
  CURRENCY = 'Currency',
}

export const SettingsColumn = styled(YStack, {
  width: '100%',
})
