import React from 'react'
import { RestoreCloudBackupPasswordScreen } from 'src/screens/Import/RestoreCloudBackupPasswordScreen'
import renderer from 'react-test-renderer'

jest.mock('@react-navigation/core', () => ({
  ...jest.requireActual('@react-navigation/core'),
  useFocusEffect: jest.fn(),
}))

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string): string => key }),
}))

jest.mock('react-redux', () => ({
  useDispatch: () => jest.fn(),
  useSelector: (selector: (state: unknown) => unknown) =>
    selector({
      passwordLockout: {
        passwordAttempts: 0,
        lockoutEndTime: undefined,
      },
    }),
}))

jest.mock('src/components/input/PasswordInput', () => ({
  PasswordInput: () => null,
}))

jest.mock('src/features/onboarding/OnboardingScreen', () => ({
  OnboardingScreen: ({ children }: { children?: React.ReactNode }) => children ?? null,
}))

jest.mock('src/features/onboarding/PasswordError', () => ({
  PasswordError: () => null,
}))

jest.mock('src/utils/useNavigationHeader', () => ({
  useNavigationHeader: jest.fn(),
}))

jest.mock('src/features/CloudBackup/RNCloudStorageBackupsManager', () => ({
  restoreMnemonicFromCloudStorage: jest.fn(async () => 'mock-mnemonic'),
}))

jest.mock('src/screens/Import/onRestoreComplete', () => ({
  onRestoreComplete: jest.fn(),
}))

jest.mock('wallet/src/features/onboarding/OnboardingContext', () => ({
  useOnboardingContext: () => ({
    generateImportedAccounts: jest.fn(async () => undefined),
  }),
}))

jest.mock('ui/src', () => ({
  Button: ({ children }: { children?: React.ReactNode }) => children ?? null,
  Flex: ({ children }: { children?: React.ReactNode }) => children ?? null,
  Text: ({ children }: { children?: React.ReactNode }) => children ?? null,
  TouchableArea: ({ children }: { children?: React.ReactNode }) => children ?? null,
}))

jest.mock('ui/src/components/icons', () => ({
  Cloud: () => null,
}))

const setOptionsSpy = jest.fn()
const routeProp = { params: { mnemonicId: '0x1111111111111111111111111111111111111111' } } as any

describe(RestoreCloudBackupPasswordScreen, () => {
  it('renders correctly', () => {
    const tree = renderer.create(
      <RestoreCloudBackupPasswordScreen
        navigation={{ getState: () => ({ index: 0 }), setOptions: setOptionsSpy, replace: jest.fn() } as any}
        route={routeProp}
      />,
    )
    expect(tree.toJSON()).toBeTruthy()
    tree.unmount()
  })
})
