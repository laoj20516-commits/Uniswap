import React from 'react'
import { BackupScreen } from 'src/screens/Onboarding/BackupScreen'
import { ImportType, OnboardingEntryPoint } from 'uniswap/src/types/onboarding'
import { BackupType } from 'wallet/src/features/wallet/accounts/types'
import { hasBackup, hasExternalBackup } from 'wallet/src/features/wallet/accounts/utils'
import renderer from 'react-test-renderer'

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string): string => key }),
}))

jest.mock('src/app/navigation/types', () => ({
  ...jest.requireActual('src/app/navigation/types'),
  useOnboardingStackNavigation: () => ({ navigate: jest.fn() }),
}))

jest.mock('src/components/buttons/BackButton', () => ({
  BackButton: () => null,
}))

jest.mock('src/components/mnemonic/cloudImportUtils', () => ({
  checkCloudBackupOrShowAlert: jest.fn(async () => true),
}))

jest.mock('src/features/onboarding/OnboardingScreen', () => ({
  OnboardingScreen: ({ children }: { children?: React.ReactNode }) => children ?? null,
}))

jest.mock('src/features/onboarding/OptionCard', () => ({
  OptionCard: () => null,
}))

jest.mock('ui/src', () => ({
  Flex: ({ children }: { children?: React.ReactNode }) => children ?? null,
  Text: ({ children }: { children?: React.ReactNode }) => children ?? null,
  TouchableArea: ({ children }: { children?: React.ReactNode }) => children ?? null,
  useShadowPropsShort: () => ({}),
}))

jest.mock('ui/src/components/icons', () => ({
  Cloud: () => null,
  PenLine: () => null,
  QuestionInCircleFilled: () => null,
  ShieldCheck: () => null,
}))

jest.mock('wallet/src/features/wallet/accounts/utils', () => ({
  hasExternalBackup: jest.fn(),
  hasBackup: jest.fn(),
}))

jest.mock('wallet/src/features/onboarding/OnboardingContext', () => ({
  useOnboardingContext: jest.fn().mockReturnValue({
    getOnboardingOrImportedAccount: jest.fn().mockReturnValue({ address: 'mockedAccountAddress' }),
  }),
  useCreateImportedAccountsFromMnemonicIfNone: jest.fn(),
}))

jest.mock('wallet/src/features/wallet/hooks', () => ({
  useActiveAccount: jest.fn(() => ({ address: '0x1111111111111111111111111111111111111111' })),
}))

const mockedHasBackup = hasBackup as jest.MockedFunction<typeof hasBackup>
const mockedHasExternalBackup = hasExternalBackup as jest.MockedFunction<typeof hasExternalBackup>

const navigationProp = {
  pop: jest.fn(),
  navigate: jest.fn(),
  setOptions: jest.fn(),
} as any
const routeProp = {
  params: {
    importType: ImportType.CreateNew,
    entryPoint: OnboardingEntryPoint.FreshInstallOrReplace,
  },
} as any

describe(BackupScreen, () => {
  beforeEach(() => {
    mockedHasExternalBackup.mockReturnValue(false)
    mockedHasBackup.mockReturnValue(false)
  })

  it('renders backup options when none are completed', () => {
    const tree = renderer.create(<BackupScreen navigation={navigationProp} route={routeProp} />)
    expect(tree.toJSON()).toBeTruthy()
    tree.unmount()
  })

  it('renders backup options when some are completed', () => {
    mockedHasBackup.mockImplementation((backupType) => backupType === BackupType.Cloud)
    const tree = renderer.create(<BackupScreen navigation={navigationProp} route={routeProp} />)
    expect(tree.toJSON()).toBeTruthy()
    tree.unmount()
  })
})
