import { PreferencesHeader } from 'components/NavBar/PreferencesMenu/Header'
import { PreferencesView } from 'components/NavBar/PreferencesMenu/shared'
import { Trans, useTranslation } from 'react-i18next'
import { ThemeSelector } from 'theme/components/ThemeToggle'
import { Text, XStack, YStack, styled } from 'ui/src'
import { ChevronRight } from 'ui/src/components/icons/ChevronRight'
import { useAppFiatCurrency } from 'uniswap/src/features/fiatCurrency/hooks'
import { useCurrentLanguage, useLanguageInfo } from 'uniswap/src/features/language/hooks'

const Pref = styled(XStack, {
  width: '100%',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: '$gap12',
})

const SelectButtonContainer = styled(XStack, {
  alignItems: 'center',
  gap: '$gap4',
  cursor: 'pointer',
  width: '100%',
  justifyContent: 'flex-end',
})

function SelectButton({ label, onClick }: { label: string; onClick?: () => void }) {
  return (
    <SelectButtonContainer onPress={onClick} group>
      <Text variant="buttonLabel2" color="$neutral1">
        {label}
      </Text>
      <ChevronRight size="$icon.24" color="$neutral1" $group-hover={{ opacity: 0.6 }} />
    </SelectButtonContainer>
  )
}

type SettingItem = {
  label?: string
  component: JSX.Element
}

export function PreferenceSettings({
  setSettingsView,
  showHeader = true,
  showThemeLabel = true,
}: {
  setSettingsView: (view: PreferencesView) => void
  showHeader?: boolean
  showThemeLabel?: boolean
}) {
  const { t } = useTranslation()
  const activeLocalCurrency = useAppFiatCurrency()
  const activeLanguage = useCurrentLanguage()
  const languageInfo = useLanguageInfo(activeLanguage)

  const items: SettingItem[] = [
    {
      label: showThemeLabel ? t('themeToggle.theme') : undefined,
      component: <ThemeSelector compact fullWidth={!showThemeLabel} />,
    },
    {
      label: t('common.language'),
      component: (
        <SelectButton
          label={languageInfo.displayName}
          onClick={() => setSettingsView(PreferencesView.LANGUAGE)}
        />
      ),
    },
    {
      label: t('common.currency'),
      component: (
        <SelectButton
          label={activeLocalCurrency}
          onClick={() => setSettingsView(PreferencesView.CURRENCY)}
        />
      ),
    },
  ]

  return (
    <>
      {showHeader && (
        <PreferencesHeader>
          <Trans i18nKey="globalPreferences.title" />
        </PreferencesHeader>
      )}

      <YStack gap="$gap12">
        {items.map(({ label, component }, index) => (
          <Pref key={`${label}_${index}`}>
            {label && (
              <Text variant="body2" color="$neutral2" textAlign="left">
                {label}
              </Text>
            )}
            {component}
          </Pref>
        ))}
      </YStack>
    </>
  )
}
