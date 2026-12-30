const { expect } = require("chai");
const { ethers } = require("hardhat");
const deployMembership = require("../scripts/deploy-membership.cjs");

describe("BSC testnet mock USDT", function () {
  it("allows one full registration per wallet and prevents repeat claims after spending", async function () {
    const [genesis, alice, bob] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("TestnetUSDT")).deploy();
    const result = await deployMembership(genesis, token);
    const membership = await ethers.getContractAt("DigitalFutureMain", result.membership);
    expect(token.interface.hasFunction("mint")).to.equal(false);
    expect(await token.totalSupply()).to.equal(0);
    for (const wallet of [alice, bob]) {
      // An approval alone does not provide the tokens required for registration.
      await token.connect(wallet).approve(result.membership, 25_000_000n);
      await expect(membership.connect(wallet).join(genesis.address))
        .to.be.revertedWithCustomError(token, "ERC20InsufficientBalance")
        .withArgs(wallet.address, 0n, 25_000_000n);
      await token.connect(wallet).claim();
      expect(await token.balanceOf(wallet.address)).to.equal(25_000_000n);
      await membership.connect(wallet).join(genesis.address);
      expect(await token.balanceOf(wallet.address)).to.equal(0);
      await expect(token.connect(wallet).claim()).to.be.revertedWithCustomError(token, "AlreadyClaimed");
    }
    expect(await token.totalSupply()).to.equal(50_000_000n);
  });
});
