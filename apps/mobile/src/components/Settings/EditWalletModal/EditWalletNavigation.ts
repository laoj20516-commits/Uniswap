import { navigate } from 'src/app/navigation/rootNavigation'
import { ModalName } from 'uniswap/src/features/telemetry/constants'
import { MobileScreens, UnitagScreens } from 'uniswap/src/types/screens/mobile'

export const navigateBackFromEditingWallet = (
  entryPoint: UnitagScreens.UnitagConfirmation | MobileScreens.SettingsWallet,
  address: Address,
): void => {
  if (entryPoint === UnitagScreens.UnitagConfirmation) {
    navigate(ModalName.AccountSwitcher)
  } else {
    navigate(ModalName.ManageWalletsModal, {
      address,
    })
  }
}
