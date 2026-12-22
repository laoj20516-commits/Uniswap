import UniswapXBrandMark from 'components/Logo/UniswapXBrandMark'
import Column from 'components/deprecated/Column'
import styled from 'lib/styled-components'
import { Trans } from 'react-i18next'
import { RouterPreference } from 'state/routing/types'
import { useRouterPreference } from 'state/user/hooks'
import { ThemedText } from 'theme/components'
import { ExternalLink } from 'theme/components/Links'
import { Flex, Switch } from 'ui/src'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const InlineLink = styled(ThemedText.BodySmall)`
  color: ${({ theme }) => theme.accent1};
  display: inline;
  cursor: pointer;
  &:hover {
    opacity: 0.8;
  }
`

export default function RouterPreferenceSettings() {
  const [routerPreference, setRouterPreference] = useRouterPreference()

  return (
    <Flex row width="100%" alignItems="center" justifyContent="space-between" gap="$gap8">
      <Flex row position="relative" width="fit-content" alignItems="center">
        <Column gap="xs">
          <ThemedText.BodySecondary>
            <UniswapXBrandMark />
          </ThemedText.BodySecondary>
          <ThemedText.BodySmall color="neutral2">
            <Trans i18nKey="routing.aggregateLiquidity" />{' '}
            <ExternalLink href="https://support.uniswap.org/hc/en-us/articles/17515415311501">
              <InlineLink>Learn more</InlineLink>
            </ExternalLink>
          </ThemedText.BodySmall>
        </Column>
      </Flex>
      <Switch
        testID={TestID.ToggleUniswapXButton}
        checked={routerPreference === RouterPreference.X}
        variant="branded"
        onCheckedChange={() => {
          setRouterPreference(
            routerPreference === RouterPreference.X ? RouterPreference.API : RouterPreference.X,
          )
        }}
      />
    </Flex>
  )
}
