import hre, { ethers } from "hardhat";
import { expect } from "chai";
import { BigNumber, Signer, Wallet } from "ethers";

import { BlockchainTime } from "./utils/time";

import type { DutchOrderReactor } from "@laotl5342/uniswapx-sdk";
import {
  DutchOrderBuilder,
  DutchOrderReactor__factory,
  DutchOrderReactorEventWatcher,
  ExclusiveDutchOrderReactor,
  ExclusiveDutchOrderReactor__factory,
  FillData,
  MockERC20,
  MockERC20__factory,
  Permit2,
  Permit2__factory,
  RelayEventWatcher,
  RelayOrderBuilder,
  RelayOrderReactor,
  RelayOrderReactor__factory,
  UniswapXEventWatcher,
} from "@laotl5342/uniswapx-sdk";
import { deployAndReturnPermit2 } from "./utils/permit2";

describe("UniswapXEventWatcher", () => {
  let reactor: ExclusiveDutchOrderReactor;
  let permit2: Permit2;
  let chainId: number;
  let swapper: Wallet;
  let tokenIn: MockERC20;
  let tokenOut: MockERC20;
  let admin: Signer;
  let filler: Signer;
  let watcher: UniswapXEventWatcher;

  before(async () => {
    [admin, filler] = await ethers.getSigners();
    permit2 = await new Permit2__factory(admin).deploy();

    reactor = await new ExclusiveDutchOrderReactor__factory(admin).deploy(
      permit2.address,
      ethers.constants.AddressZero
    );

    chainId = hre.network.config.chainId || 1;

    swapper = ethers.Wallet.createRandom().connect(ethers.provider);
    await admin.sendTransaction({
      to: await swapper.getAddress(),
      value: BigNumber.from(10).pow(18),
    });

    const tokenFactory = new MockERC20__factory(admin);
    tokenIn = await tokenFactory.deploy("TEST A", "ta", 18);

    tokenOut = await tokenFactory.deploy("TEST B", "tb", 18);

    await tokenIn.mint(
      await swapper.getAddress(),
      BigNumber.from(10).pow(18).mul(100)
    );
    await tokenIn
      .connect(swapper)
      .approve(permit2.address, ethers.constants.MaxUint256);

    await tokenOut.mint(
      await filler.getAddress(),
      BigNumber.from(10).pow(18).mul(100)
    );
    await tokenOut
      .connect(filler)
      .approve(reactor.address, ethers.constants.MaxUint256);

    watcher = new UniswapXEventWatcher(ethers.provider, reactor.address);
  });

  it("Fetches fill events", async () => {
    const amount = BigNumber.from(10).pow(18);
    const deadline = await new BlockchainTime().secondsFromNow(1000);
    const order = new DutchOrderBuilder(
      chainId,
      reactor.address,
      permit2.address
    )
      .deadline(deadline)
      .decayEndTime(deadline)
      .decayStartTime(deadline - 100)
      .swapper(await swapper.getAddress())
      .nonce(BigNumber.from(100))
      .input({
        token: tokenIn.address,
        startAmount: amount,
        endAmount: amount,
      })
      .output({
        token: tokenOut.address,
        startAmount: amount,
        endAmount: BigNumber.from(10).pow(17).mul(9),
        recipient: await swapper.getAddress(),
      })
      .build();

    const { domain, types, values } = order.permitData();
    const signature = await swapper._signTypedData(domain, types, values);

    const res = await reactor
      .connect(filler)
      .execute(
        { order: order.serialize(), sig: signature },
      );
    await res.wait();

    const bn = await ethers.provider.getBlockNumber();

    const logs = await watcher.getFillEvents(0, bn);
    expect(logs.length).to.equal(1);
    expect(logs[0].orderHash).to.equal(order.hash());
    expect(logs[0].filler).to.equal(await filler.getAddress());
    expect(logs[0].swapper).to.equal(await swapper.getAddress());
    expect(logs[0].nonce.toString()).to.equal("100");

    const fillInfo = await watcher.getFillInfo(0, bn);
    expect(fillInfo.length).to.equal(1);
    expect(fillInfo[0].blockNumber).to.greaterThan(0);
    expect(fillInfo[0].outputs.length).to.equal(1);
    expect(fillInfo[0].outputs[0].token).to.equal(tokenOut.address);
    expect(fillInfo[0].outputs[0].amount.toString()).to.equal(
      amount.toString()
    );
  });

  it("Handles callbacks on fill events", async () => {
    const amount = BigNumber.from(10).pow(18);
    const deadline = await new BlockchainTime().secondsFromNow(1000);
    const order = new DutchOrderBuilder(
      chainId,
      reactor.address,
      permit2.address
    )
      .deadline(deadline)
      .decayEndTime(deadline)
      .decayStartTime(deadline - 100)
      .swapper(await swapper.getAddress())
      .nonce(BigNumber.from(101))
      .input({
        token: tokenIn.address,
        startAmount: amount,
        endAmount: amount,
      })
      .output({
        token: tokenOut.address,
        startAmount: amount,
        endAmount: BigNumber.from(10).pow(17).mul(9),
        recipient: await swapper.getAddress(),
      })
      .build();

    const { domain, types, values } = order.permitData();
    const signature = await swapper._signTypedData(domain, types, values);

    const swapperAddress = await swapper.getAddress();
    const fillerAddress = await filler.getAddress();
    watcher.onFill((fill: FillData) => {
      expect(fill.filler).to.equal(fillerAddress);
      expect(fill.swapper).to.equal(swapperAddress);
    });
    const res = await reactor
      .connect(filler)
      .execute(
        { order: order.serialize(), sig: signature },
      );
    await res.wait();
  });
});

describe("UniswapXEventWatcher (DutchOrderReactor / DIRECT_FILL)", () => {
  const DIRECT_FILL = "0x0000000000000000000000000000000000000001";
  /** Permit2 AllowanceTransfer max amount (uint160). */
  const MAX_UINT160 = BigNumber.from(
    "0xffffffffffffffffffffffffffffffffffffffff"
  );

  let reactor: DutchOrderReactor;
  let permit2: Permit2;
  let chainId: number;
  let swapper: Wallet;
  let tokenIn: MockERC20;
  let tokenOut: MockERC20;
  let admin: Signer;
  let filler: Signer;
  let watcher: DutchOrderReactorEventWatcher;

  before(async () => {
    [admin, filler] = await ethers.getSigners();
    permit2 = await new Permit2__factory(admin).deploy();

    reactor = await new DutchOrderReactor__factory(admin).deploy(
      permit2.address,
      ethers.constants.AddressZero
    );

    expect(await reactor.DIRECT_FILL()).to.equal(DIRECT_FILL);

    chainId = hre.network.config.chainId || 1;

    swapper = ethers.Wallet.createRandom().connect(ethers.provider);
    await admin.sendTransaction({
      to: await swapper.getAddress(),
      value: BigNumber.from(10).pow(18),
    });

    const tokenFactory = new MockERC20__factory(admin);
    tokenIn = await tokenFactory.deploy("TEST A", "ta", 18);
    tokenOut = await tokenFactory.deploy("TEST B", "tb", 18);

    await tokenIn.mint(
      await swapper.getAddress(),
      BigNumber.from(10).pow(18).mul(100)
    );
    await tokenIn
      .connect(swapper)
      .approve(permit2.address, ethers.constants.MaxUint256);

    await tokenOut.mint(
      await filler.getAddress(),
      BigNumber.from(10).pow(18).mul(100)
    );
    await tokenOut
      .connect(filler)
      .approve(reactor.address, ethers.constants.MaxUint256);
    // UniswapX v1.0 direct fill: outputs move via Permit2 allowance —
    // `CurrencyLibrary.transferFromDirectFiller` calls `permit2.transferFrom(filler, …)`
    // with msg.sender = reactor, so filler must ERC20-approve Permit2 and call
    // `permit2.approve(token, reactor, …)` or execution reverts AllowanceExpired(0).
    await tokenOut
      .connect(filler)
      .approve(permit2.address, ethers.constants.MaxUint256);
    const allowanceExpiration =
      Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365;
    await permit2
      .connect(filler)
      .approve(
        tokenOut.address,
        reactor.address,
        MAX_UINT160,
        allowanceExpiration
      );

    watcher = new DutchOrderReactorEventWatcher(ethers.provider, reactor.address);
  });

  it("Fetches fill events (execute via DIRECT_FILL)", async () => {
    const amount = BigNumber.from(10).pow(18);
    const deadline = await new BlockchainTime().secondsFromNow(1000);
    const order = new DutchOrderBuilder(
      chainId,
      reactor.address,
      permit2.address
    )
      .deadline(deadline)
      .decayEndTime(deadline)
      .decayStartTime(deadline - 100)
      .swapper(await swapper.getAddress())
      .nonce(BigNumber.from(200))
      .input({
        token: tokenIn.address,
        startAmount: amount,
        endAmount: amount,
      })
      .output({
        token: tokenOut.address,
        startAmount: amount,
        endAmount: BigNumber.from(10).pow(17).mul(9),
        recipient: await swapper.getAddress(),
      })
      .build();

    const { domain, types, values } = order.permitData();
    const signature = await swapper._signTypedData(domain, types, values);

    const directFill = await reactor.DIRECT_FILL();
    const res = await reactor.connect(filler).execute(
      { order: order.serialize(), sig: signature },
      directFill,
      "0x"
    );
    await res.wait();

    const bn = await ethers.provider.getBlockNumber();
    const logs = await watcher.getFillEvents(0, bn);
    expect(logs.length).to.equal(1);
    expect(logs[0].orderHash).to.equal(order.hash());
    expect(logs[0].filler).to.equal(await filler.getAddress());
    expect(logs[0].swapper).to.equal(await swapper.getAddress());
    expect(logs[0].nonce.toString()).to.equal("200");

    const fillInfo = await watcher.getFillInfo(0, bn);
    expect(fillInfo.length).to.equal(1);
    expect(fillInfo[0].blockNumber).to.greaterThan(0);
    expect(fillInfo[0].outputs.length).to.equal(1);
    expect(fillInfo[0].outputs[0].token).to.equal(tokenOut.address);
    expect(fillInfo[0].outputs[0].amount.toString()).to.equal(amount.toString());
  });

  it("Handles callbacks on fill events (DIRECT_FILL path)", async () => {
    const amount = BigNumber.from(10).pow(18);
    const deadline = await new BlockchainTime().secondsFromNow(1000);
    const order = new DutchOrderBuilder(
      chainId,
      reactor.address,
      permit2.address
    )
      .deadline(deadline)
      .decayEndTime(deadline)
      .decayStartTime(deadline - 100)
      .swapper(await swapper.getAddress())
      .nonce(BigNumber.from(201))
      .input({
        token: tokenIn.address,
        startAmount: amount,
        endAmount: amount,
      })
      .output({
        token: tokenOut.address,
        startAmount: amount,
        endAmount: BigNumber.from(10).pow(17).mul(9),
        recipient: await swapper.getAddress(),
      })
      .build();

    const { domain, types, values } = order.permitData();
    const signature = await swapper._signTypedData(domain, types, values);

    const swapperAddress = await swapper.getAddress();
    const fillerAddress = await filler.getAddress();
    watcher.onFill((fill: FillData) => {
      expect(fill.filler).to.equal(fillerAddress);
      expect(fill.swapper).to.equal(swapperAddress);
    });

    const directFill = await reactor.DIRECT_FILL();
    const res = await reactor.connect(filler).execute(
      { order: order.serialize(), sig: signature },
      directFill,
      "0x"
    );
    await res.wait();
  });
});

describe("RelayEventWatcher", () => {
  let reactor: RelayOrderReactor;
  let permit2: Permit2;
  let chainId: number;
  let swapper: Wallet;
  let tokenIn: MockERC20;
  let admin: Signer;
  let filler: Signer;
  let inputRecipient: string;
  let watcher: RelayEventWatcher;

  before(async () => {
    [admin, filler] = await ethers.getSigners();

    inputRecipient = await ethers.Wallet.createRandom()
      .connect(ethers.provider)
      .getAddress();

    permit2 = await deployAndReturnPermit2(admin);

    reactor = await new RelayOrderReactor__factory(admin).deploy(
      ethers.constants.AddressZero
    );

    chainId = hre.network.config.chainId || 1;

    swapper = ethers.Wallet.createRandom().connect(ethers.provider);
    await admin.sendTransaction({
      to: await swapper.getAddress(),
      value: BigNumber.from(10).pow(18),
    });

    tokenIn = await new MockERC20__factory(admin).deploy("TEST A", "ta", 18);

    await tokenIn.mint(
      await swapper.getAddress(),
      BigNumber.from(10).pow(18).mul(100)
    );
    await tokenIn
      .connect(swapper)
      .approve(permit2.address, ethers.constants.MaxUint256);

    watcher = new RelayEventWatcher(ethers.provider, reactor.address);
  });

  it("Fetches fill events", async () => {
    const amount = BigNumber.from(10).pow(18);
    const deadline = await new BlockchainTime().secondsFromNow(1000);
    const swapperAddress = await swapper.getAddress();
    const preBuildOrder = new RelayOrderBuilder(
      chainId,
      reactor.address,
      permit2.address
    )
      .deadline(deadline)
      .swapper(swapperAddress)
      .nonce(BigNumber.from(98))
      .input({
        token: tokenIn.address,
        amount: amount,
        recipient: inputRecipient,
      })
      .fee({
        token: tokenIn.address,
        startAmount: BigNumber.from(10).pow(17).mul(9),
        endAmount: amount,
        startTime: deadline - 100,
        endTime: deadline,
      })
      .universalRouterCalldata('0x');

    let order = preBuildOrder.build();

    const { domain, types, values } = order.permitData();
    const signature = await swapper._signTypedData(domain, types, values);

    const res = await reactor
      .connect(filler)
      ["execute((bytes,bytes))"](
        { order: order.serialize(), sig: signature },
      );
    await res.wait();

    const bn = await ethers.provider.getBlockNumber();

    const logs = await watcher.getFillEvents(0, bn);
    expect(logs.length).to.equal(1);
    expect(logs[0].orderHash).to.equal(order.hash());
    expect(logs[0].filler).to.equal(await filler.getAddress());
    expect(logs[0].swapper).to.equal(await swapper.getAddress());
    expect(logs[0].nonce.toString()).to.equal("98");

    const fillInfo = await watcher.getFillInfo(0, bn);
    expect(fillInfo.length).to.equal(1);
    expect(fillInfo[0].blockNumber).to.greaterThan(0);
    // no outputs in this test because no universal router set in test reactor
    expect(fillInfo[0].inputs.length).to.equal(1);
    expect(fillInfo[0].inputs[0].token).to.equal(tokenIn.address);
    // expect swapper paid the fee to the filler
    expect(fillInfo[0].inputs[0].amount.toString()).to.equal(
      BigNumber.from(10).pow(17).mul(9).toString()
    );
  });

  it("Handles callbacks on fill events", async () => {
    const amount = BigNumber.from(10).pow(18);
    const deadline = await new BlockchainTime().secondsFromNow(1000);
    const swapperAddress = await swapper.getAddress();
    const preBuildOrder = new RelayOrderBuilder(
      chainId,
      reactor.address,
      permit2.address
    )
      .deadline(deadline)
      .swapper(swapperAddress)
      .nonce(BigNumber.from(99))
      .input({
        token: tokenIn.address,
        amount: amount,
        recipient: inputRecipient,
      })
      .fee({
        token: tokenIn.address,
        startAmount: BigNumber.from(10).pow(17).mul(9),
        endAmount: amount,
        startTime: deadline - 100,
        endTime: deadline,
      })
      .universalRouterCalldata('0x');

    let order = preBuildOrder.build();

    const { domain, types, values } = order.permitData();
    const signature = await swapper._signTypedData(domain, types, values);

    const fillerAddress = await filler.getAddress();
    watcher.onFill((fill: FillData) => {
      expect(fill.filler).to.equal(fillerAddress);
      expect(fill.swapper).to.equal(swapperAddress);
    });
    const res = await reactor
      .connect(filler)
      ["execute((bytes,bytes))"](
        { order: order.serialize(), sig: signature },
      );
    await res.wait();
  });
});
