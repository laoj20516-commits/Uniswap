import { TFunction } from 'i18next'
import { UNITAG_SUFFIX, UNITAG_VALID_REGEX } from 'uniswap/src/features/unitags/constants'
import { UnitagErrorCodes } from 'uniswap/src/features/unitags/types'

export function parseUnitagErrorCode(
  t: TFunction,
  unitag: string,
  errorCode: UnitagErrorCodes,
): string {
  const unitagWithSuffix = `${unitag}${UNITAG_SUFFIX}`

  switch (errorCode) {
    case UnitagErrorCodes.UnitagNotAvailable:
      // Include unitag name in the error message for better UX
      return t('unitags.claim.error.unavailable', { unitag: unitagWithSuffix })
    case UnitagErrorCodes.IPLimitReached:
    case UnitagErrorCodes.AddressLimitReached:
    case UnitagErrorCodes.DeviceLimitReached:
      return t('unitags.claim.error.general', { unitag: unitagWithSuffix })
    case UnitagErrorCodes.DeviceActiveLimitReached:
      return t('unitags.claim.error.deviceLimit', { unitag: unitagWithSuffix })
    case UnitagErrorCodes.AddressActiveLimitReached:
      return t('unitags.claim.error.addressLimit', { unitag: unitagWithSuffix })
    default:
      return t('unitags.claim.error.unknown', { unitag: unitagWithSuffix })
  }
}

// Util to handle translations of `yourname`
// If translated string only contains valid Unitag characters, return it lowercased and without spaces
// Otherwise, return 'yourname'
export const getYourNameString = (yourname: string): string => {
  const noSpacesLowercase = yourname.replaceAll(' ', '').toLowerCase()
  if (UNITAG_VALID_REGEX.test(noSpacesLowercase)) {
    return noSpacesLowercase
  }
  return 'yourname'
}
