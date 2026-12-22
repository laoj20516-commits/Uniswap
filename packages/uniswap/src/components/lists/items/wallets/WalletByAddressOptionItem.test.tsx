import {
  OnchainItemListOptionType,
  WalletByAddressOption,
} from 'uniswap/src/components/lists/items/types'
import { WalletByAddressOptionItem } from 'uniswap/src/components/lists/items/wallets/WalletByAddressOptionItem'
import { render, screen } from 'uniswap/src/test/test-utils'

const TEST_ADDRESS = '0x1111111111111111111111111111111111111111'

function renderItem(option: WalletByAddressOption): void {
  render(<WalletByAddressOptionItem walletByAddressOption={option} onPress={jest.fn()} />)
}

describe('WalletByAddressOptionItem', () => {
  it('renders unitag row directly when hydrated unitag exists', () => {
    renderItem({
      type: OnchainItemListOptionType.WalletByAddress,
      address: TEST_ADDRESS,
      unitag: 'alice',
    })

    expect(screen.getByTestId(`wallet-item-Unitag-${TEST_ADDRESS}`)).toBeTruthy()
    expect(screen.queryByTestId(`wallet-item-WalletByAddress-${TEST_ADDRESS}`)).toBeNull()
  })

  it('renders ENS row directly when hydrated ens name exists', () => {
    renderItem({
      type: OnchainItemListOptionType.WalletByAddress,
      address: TEST_ADDRESS,
      ensName: 'alice.eth',
    })

    expect(screen.getByTestId(`wallet-item-ENSAddress-${TEST_ADDRESS}`)).toBeTruthy()
    expect(screen.queryByTestId(`wallet-item-WalletByAddress-${TEST_ADDRESS}`)).toBeNull()
  })

  it('falls back to WalletByAddress row when no hydrated hints are provided', () => {
    renderItem({
      type: OnchainItemListOptionType.WalletByAddress,
      address: TEST_ADDRESS,
    })

    expect(screen.getByTestId(`wallet-item-WalletByAddress-${TEST_ADDRESS}`)).toBeTruthy()
  })
})
