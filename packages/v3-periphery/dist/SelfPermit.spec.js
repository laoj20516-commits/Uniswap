"use strict";

// test/SelfPermit.spec.ts
var import_ethers2 = require("ethers");
var import_hardhat2 = require("hardhat");

// test/shared/loadFixture.ts
var import_hardhat_network_helpers = require("@nomicfoundation/hardhat-network-helpers");
var import_hardhat = require("hardhat");
var fixturesStartedFromGenesis = /* @__PURE__ */ new Set();
async function loadFixture(fixture) {
  if (!fixturesStartedFromGenesis.has(fixture)) {
    await import_hardhat.network.provider.request({ method: "hardhat_reset", params: [] });
    fixturesStartedFromGenesis.clear();
    fixturesStartedFromGenesis.add(fixture);
  }
  return (0, import_hardhat_network_helpers.loadFixture)(fixture);
}

// test/SelfPermit.spec.ts
var import_chai = require("chai");

// test/shared/permit.ts
var import_ethers = require("ethers");
var import_utils = require("ethers/lib/utils");
async function getPermitSignature(wallet, token, spender, value = import_ethers.constants.MaxUint256, deadline = import_ethers.constants.MaxUint256, permitConfig) {
  const [nonce, name, version, chainId] = await Promise.all([
    permitConfig?.nonce ?? token.nonces(wallet.address),
    permitConfig?.name ?? token.name(),
    permitConfig?.version ?? "1",
    permitConfig?.chainId ?? wallet.getChainId()
  ]);
  return (0, import_utils.splitSignature)(
    await wallet._signTypedData(
      {
        name,
        version,
        chainId,
        verifyingContract: token.address
      },
      {
        Permit: [
          {
            name: "owner",
            type: "address"
          },
          {
            name: "spender",
            type: "address"
          },
          {
            name: "value",
            type: "uint256"
          },
          {
            name: "nonce",
            type: "uint256"
          },
          {
            name: "deadline",
            type: "uint256"
          }
        ]
      },
      {
        owner: wallet.address,
        spender,
        value,
        nonce,
        deadline
      }
    )
  );
}

// test/SelfPermit.spec.ts
describe("SelfPermit", () => {
  let wallet;
  let other;
  const fixture = async () => {
    const tokenFactory = await import_hardhat2.ethers.getContractFactory("TestERC20PermitAllowed");
    const token2 = await tokenFactory.deploy(0);
    const selfPermitTestFactory = await import_hardhat2.ethers.getContractFactory("SelfPermitTest");
    const selfPermitTest2 = await selfPermitTestFactory.deploy();
    return {
      token: token2,
      selfPermitTest: selfPermitTest2
    };
  };
  let token;
  let selfPermitTest;
  before("get signers", async () => {
    const wallets = await import_hardhat2.ethers.getSigners();
    [wallet, other] = wallets;
  });
  beforeEach("load fixture", async () => {
    ;
    ({ token, selfPermitTest } = await loadFixture(fixture));
  });
  it("#permit", async () => {
    const value = 123;
    const { v, r, s } = await getPermitSignature(wallet, token, other.address, value);
    (0, import_chai.expect)(await token.allowance(wallet.address, other.address)).to.be.eq(0);
    await token["permit(address,address,uint256,uint256,uint8,bytes32,bytes32)"](
      wallet.address,
      other.address,
      value,
      import_ethers2.constants.MaxUint256,
      v,
      r,
      s
    );
    (0, import_chai.expect)(await token.allowance(wallet.address, other.address)).to.be.eq(value);
  });
  describe("#selfPermit", () => {
    const value = 456;
    it("works", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, value);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(0);
      await selfPermitTest.selfPermit(token.address, value, import_ethers2.constants.MaxUint256, v, r, s);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(value);
    });
    it("fails if permit is submitted externally", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, value);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(0);
      await token["permit(address,address,uint256,uint256,uint8,bytes32,bytes32)"](
        wallet.address,
        selfPermitTest.address,
        value,
        import_ethers2.constants.MaxUint256,
        v,
        r,
        s
      );
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(value);
      await (0, import_chai.expect)(selfPermitTest.selfPermit(token.address, value, import_ethers2.constants.MaxUint256, v, r, s)).to.be.revertedWith(
        "ERC20Permit: invalid signature"
      );
    });
  });
  describe("#selfPermitIfNecessary", () => {
    const value = 789;
    it("works", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, value);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(0);
      await selfPermitTest.selfPermitIfNecessary(token.address, value, import_ethers2.constants.MaxUint256, v, r, s);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(value);
    });
    it("does not fail if permit is submitted externally", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, value);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(0);
      await token["permit(address,address,uint256,uint256,uint8,bytes32,bytes32)"](
        wallet.address,
        selfPermitTest.address,
        value,
        import_ethers2.constants.MaxUint256,
        v,
        r,
        s
      );
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(value);
      await selfPermitTest.selfPermitIfNecessary(token.address, value, import_ethers2.constants.MaxUint256, v, r, s);
    });
  });
  describe("#selfPermitAllowed", () => {
    it("works", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, import_ethers2.constants.MaxUint256);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(0);
      await (0, import_chai.expect)(selfPermitTest.selfPermitAllowed(token.address, 0, import_ethers2.constants.MaxUint256, v, r, s)).to.emit(token, "Approval").withArgs(wallet.address, selfPermitTest.address, import_ethers2.constants.MaxUint256);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(import_ethers2.constants.MaxUint256);
    });
    it("fails if permit is submitted externally", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, import_ethers2.constants.MaxUint256);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(0);
      await token["permit(address,address,uint256,uint256,bool,uint8,bytes32,bytes32)"](
        wallet.address,
        selfPermitTest.address,
        0,
        import_ethers2.constants.MaxUint256,
        true,
        v,
        r,
        s
      );
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(import_ethers2.constants.MaxUint256);
      await (0, import_chai.expect)(
        selfPermitTest.selfPermitAllowed(token.address, 0, import_ethers2.constants.MaxUint256, v, r, s)
      ).to.be.revertedWith("TestERC20PermitAllowed::permit: wrong nonce");
    });
  });
  describe("#selfPermitAllowedIfNecessary", () => {
    it("works", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, import_ethers2.constants.MaxUint256);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.eq(0);
      await (0, import_chai.expect)(selfPermitTest.selfPermitAllowedIfNecessary(token.address, 0, import_ethers2.constants.MaxUint256, v, r, s)).to.emit(token, "Approval").withArgs(wallet.address, selfPermitTest.address, import_ethers2.constants.MaxUint256);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.eq(import_ethers2.constants.MaxUint256);
    });
    it("skips if already max approved", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, import_ethers2.constants.MaxUint256);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(0);
      await token.approve(selfPermitTest.address, import_ethers2.constants.MaxUint256);
      await (0, import_chai.expect)(
        selfPermitTest.selfPermitAllowedIfNecessary(token.address, 0, import_ethers2.constants.MaxUint256, v, r, s)
      ).to.not.emit(token, "Approval");
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.eq(import_ethers2.constants.MaxUint256);
    });
    it("does not fail if permit is submitted externally", async () => {
      const { v, r, s } = await getPermitSignature(wallet, token, selfPermitTest.address, import_ethers2.constants.MaxUint256);
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(0);
      await token["permit(address,address,uint256,uint256,bool,uint8,bytes32,bytes32)"](
        wallet.address,
        selfPermitTest.address,
        0,
        import_ethers2.constants.MaxUint256,
        true,
        v,
        r,
        s
      );
      (0, import_chai.expect)(await token.allowance(wallet.address, selfPermitTest.address)).to.be.eq(import_ethers2.constants.MaxUint256);
      await selfPermitTest.selfPermitAllowedIfNecessary(token.address, 0, import_ethers2.constants.MaxUint256, v, r, s);
    });
  });
});
