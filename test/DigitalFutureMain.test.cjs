const { expect } = require("chai");
const { ethers, upgrades, artifacts } = require("hardhat");
const { deployMain } = require("../scripts/deploy-membership.cjs");

describe("DigitalFutureMain UUPS", function () {
  it("locks both initializers and separates upgrade authority from sponsorship", async function () {
    const [root, owner, next] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
    const main = await deployMain(root, token, owner.address);
    const implementation = main.attach(await upgrades.erc1967.getImplementationAddress(main.target));
    for (const target of [implementation, main]) {
      await expect(target.initialize(token.target, root.address, root.address))
        .to.be.revertedWithCustomError(main, "InvalidInitialization");
    }
    await expect(main.upgradeToAndCall(implementation.target, "0x"))
      .to.be.revertedWithCustomError(main, "OwnableUnauthorizedAccount");
    await expect(main.connect(owner).upgradeToAndCall(token.target, "0x"))
      .to.be.revertedWithCustomError(main, "ERC1967InvalidImplementation");
    await main.connect(owner).transferOwnership(next.address);
    expect(await main.owner()).to.equal(owner.address);
    await main.connect(next).acceptOwnership();
    expect(await main.owner()).to.equal(next.address);
    expect(await main.root()).to.equal(root.address);
  });

  it("preserves member, matrix, pool, club and token balances across a validated upgrade", async function () {
    const [root, user] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
    const main = await deployMain(root, token);
    for (const wallet of [root, user]) {
      await token.mint(wallet.address, 40_000000n);
      await token.connect(wallet).approve(main.target, 40_000000n);
      if (wallet === user) await main.connect(user).join(root.address);
      await main.connect(wallet).joinPool(1);
    }
    async function snapshot(c) {
      return Promise.all([c.owner(), c.root(), c.paymentToken(), c.members(user.address),
        c.referralTeam(root.address), c.workingSeats(root.address, 1), c.nonWorkingQueueHead(),
        c.claimable(root.address), c.highestPool(user.address), c.poolProgress(1, root.address),
        c.poolReserve(1), c.poolClaimable(root.address), c.nextClubClose(), c.poolNextClubClose(),
        token.balanceOf(c.target)]);
    }
    const before = await snapshot(main);
    const V2 = await ethers.getContractFactory("MockMainV2");
    await upgrades.validateUpgrade(main.target, V2, { kind: "uups" });
    const upgraded = await upgrades.upgradeProxy(main.target, V2, { kind: "uups", call: "initializeV2" });
    expect(upgraded.target).to.equal(main.target);
    expect(await upgraded.versionMarker()).to.equal(2);
    expect(await snapshot(upgraded)).to.deep.equal(before);
    await expect(upgraded.withdraw()).to.be.revertedWithCustomError(upgraded, "NothingToWithdraw");
    await upgraded.withdrawPoolIncome();
    expect(await upgraded.claimable(root.address)).to.equal(0);
    expect(await upgraded.poolClaimable(root.address)).to.equal(0);
    const artifact = await artifacts.readArtifact("DigitalFutureMain");
    expect(ethers.dataLength(artifact.deployedBytecode)).to.be.at.most(24576);
  });
});
