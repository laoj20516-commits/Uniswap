import { SignerWithAddress } from '@nomiclabs/hardhat-ethers/signers'
import hre, { ethers } from 'hardhat'
import { ERC20, IWETH9, UniversalRouter } from '../../typechain'
import { WETH_ABI } from '../shared/abis'
import { ALICE_ADDRESS } from '../shared/constants'
import deployUniversalRouter from '../shared/deployUniversalRouter'
import { expect } from '../shared/expect'
import { DAI, resetFork, TOKEN_ABI, WETH } from '../shared/mainnetForkHelpers'
import { RoutePlanner } from '../shared/planner'

describe('UniversalRouter Gas Tests', () => {
  let alice: SignerWithAddress
  let _planner: RoutePlanner
  let router: UniversalRouter
  let _daiContract: ERC20
  let _wethContract: IWETH9

  beforeEach(async () => {
    await resetFork()
    alice = await ethers.getSigner(ALICE_ADDRESS)
    await hre.network.provider.request({
      method: 'hardhat_impersonateAccount',
      params: [ALICE_ADDRESS],
    })
    _daiContract = new ethers.Contract(DAI.address, TOKEN_ABI, alice) as ERC20
    _wethContract = new ethers.Contract(WETH.address, WETH_ABI, alice) as IWETH9
    router = (await deployUniversalRouter(alice.address)).connect(alice) as UniversalRouter
    _planner = new RoutePlanner()
  })

  it('gas: bytecode size', async () => {
    expect(((await router.provider.getCode(router.address)).length - 2) / 2).to.matchSnapshot()
  })
})
