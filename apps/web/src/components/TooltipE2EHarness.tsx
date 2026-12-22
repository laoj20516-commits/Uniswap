import { MouseoverTooltip } from 'components/Tooltip'
import { Flex } from 'ui/src'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** Playwright-only route (`/__playwright__/tooltip`): real Popover + @reach/portal + react-popper. */
export function TooltipE2EHarness() {
  return (
    <Flex p="$spacing24" data-testid="tooltip-e2e-harness">
      <MouseoverTooltip
        placement="top"
        text={<span data-testid={TestID.TooltipE2EBody}>E2E tooltip copy</span>}
      >
        <button type="button" data-testid={TestID.TooltipE2ETrigger}>
          Hover for tooltip
        </button>
      </MouseoverTooltip>
    </Flex>
  )
}
