import React from 'react'
import { RestoreCloudBackupScreen } from 'src/screens/Import/RestoreCloudBackupScreen'
import renderer from 'react-test-renderer'

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string): string => key }),
}))

jest.mock('src/features/CloudBackup/hooks', () => ({
  useCloudBackups: jest.fn(() => [
    { mnemonicId: '0x1111111111111111111111111111111111111111', createdAt: 1700000000 },
    { mnemonicId: '0x2222222222222222222222222222222222222222', createdAt: 1690000000 },
  ]),
}))

jest.mock('src/features/onboarding/OnboardingScreen', () => ({
  OnboardingScreen: ({ children }: { children?: React.ReactNode }) => children ?? null,
}))

jest.mock('src/utils/useNavigationHeader', () => ({
  useNavigationHeader: jest.fn(),
}))

jest.mock('react-native-gesture-handler', () => ({
  ScrollView: ({ children }: { children?: React.ReactNode }) => children ?? null,
}))

jest.mock('ui/src', () => ({
  Flex: ({ children }: { children?: React.ReactNode }) => children ?? null,
  Text: ({ children }: { children?: React.ReactNode }) => children ?? null,
  TouchableArea: ({ children }: { children?: React.ReactNode }) => children ?? null,
  Unicon: () => null,
  useIsDarkMode: () => false,
}))

jest.mock('ui/src/components/icons', () => ({
  DownloadAlt: () => null,
  RotatableChevron: () => null,
}))

jest.mock('uniswap/src/features/language/localizedDayjs', () => ({
  FORMAT_DATE_TIME_SHORT: 'MMM D, YYYY',
  useLocalizedDayjs: () => ({
    unix: () => ({ format: () => 'Nov 14, 2023' }),
  }),
}))

const setOptionsSpy = jest.fn()
const routeProp = { params: {} } as any

describe(RestoreCloudBackupScreen, () => {
  it('renders correctly', () => {
    const tree = renderer.create(
      <RestoreCloudBackupScreen
        navigation={{ getState: () => ({ index: 0 }), setOptions: setOptionsSpy, navigate: jest.fn() } as any}
        route={routeProp}
      />,
    )
    expect(tree.toJSON()).toBeTruthy()
    tree.unmount()
  })
})
