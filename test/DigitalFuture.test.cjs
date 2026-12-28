const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("DigitalFuture", function () {
  const u = (n) => ethers.parseUnits(String(n), 6);
  async function fixture() {
    const [genesis, alice, bob, carol] = await ethers.getSigners();
    const Token = await ethers.getContractFactory("MockUSDT");
    const token = await Token.deploy();
    const Future = await ethers.getContractFactory("DigitalFuture");
    const future = await Future.deploy(await token.getAddress(), genesis.address);
    for (const user of [alice, bob, carol]) {
      await token.mint(user.address, u(5000));
      await token.connect(user).approve(await future.getAddress(), ethers.MaxUint256);
    }
    return { genesis, alice, bob, carol, token, future };
  }

  it("registers a member and accounts for the full $25 ticket", async function () {
    const { genesis, alice, future } = await fixture();
    await expect(future.connect(alice).join(genesis.address))
      .to.emit(future, "Joined").withArgs(alice.address, genesis.address, 2);
    expect((await future.members(alice.address)).active).to.equal(true);
    expect(await future.claimable(genesis.address)).to.equal(u(13)); // $5 direct + $8 matrix
    expect(await future.assuranceReserve()).to.equal(u(2));
    expect(await future.nonWorkingReserve()).to.equal(u(9));
    expect(await future.crownReserve()).to.equal(u(1));
  });

  it("rejects duplicate memberships and invalid sponsors", async function () {
    const { genesis, alice, bob, future } = await fixture();
    await expect(future.connect(alice).join(bob.address)).to.be.revertedWithCustomError(future, "InvalidSponsor");
    await future.connect(alice).join(genesis.address);
    await expect(future.connect(alice).join(genesis.address)).to.be.revertedWithCustomError(future, "AlreadyMember");
  });

  it("enforces sequential optional pool activation", async function () {
    const { genesis, alice, future } = await fixture();
    await future.connect(alice).join(genesis.address);
    await expect(future.connect(alice).activatePool(2)).to.be.revertedWithCustomError(future, "PreviousPoolRequired");
    await expect(future.connect(alice).activatePool(1)).to.emit(future, "PoolActivated");
    expect(await future.poolActive(1, alice.address)).to.equal(true);
  });

  it("lets members claim accrued rewards safely", async function () {
    const { genesis, alice, token, future } = await fixture();
    await future.connect(alice).join(genesis.address);
    const before = await token.balanceOf(genesis.address);
    await expect(future.connect(genesis).claim()).to.emit(future, "Claimed");
    expect(await token.balanceOf(genesis.address)).to.equal(before + u(13));
    expect(await future.claimable(genesis.address)).to.equal(0);
  });
});
