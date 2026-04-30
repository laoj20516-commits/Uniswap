import { MouseoverTooltip } from 'components/Tooltip'
import useCopyClipboard from 'hooks/useCopyClipboard'
import styled from 'lib/styled-components'
import { Trans } from 'react-i18next'
import { ThemedText } from 'theme/components'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

const Container = styled.div`
  width: 100%;
  cursor: pointer;
`

export function GitVersionRow() {
  const [isCopied, staticCopy] = useCopyClipboard()
  const gitCommitHash = readReactAppEnvVar('REACT_APP_GIT_COMMIT_HASH')
  return gitCommitHash ? (
    <Container
      onClick={() => {
        staticCopy(gitCommitHash)
      }}
    >
      <MouseoverTooltip text="Copied" forceShow={isCopied} disabled>
        <ThemedText.BodySmall color="neutral3">
          <Trans i18nKey="account.drawer.gitVersion" />
          {' ' + gitCommitHash.substring(0, 6)}
        </ThemedText.BodySmall>
      </MouseoverTooltip>
    </Container>
  ) : null
}
