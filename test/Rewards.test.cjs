const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");
const { deployMain } = require("../scripts/deploy-membership.cjs");

describe("Rewards center", function () {
  it("counts pool income and settled clubs once, including after withdrawals and claims", async function () {
    const { poolRewards, readClubEarnings } = await import("../src/rewardTotals.js");
    const [root, ...team] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
    const main = await deployMain(root, token);
    const { joinedAt } = await main.members(root.address);
    const clubTotals = () => readClubEarnings(main, root.address, joinedAt, () => false);
    const poolTotals = async () => poolRewards({
      progress: [await main.poolProgress(1, root.address)],
      levelEarned: [await main.poolLevelEarned(root.address, 1)],
    });
    await token.mint(root.address, 15_000000n);
    await token.approve(main.target, 15_000000n);
    await main.joinPool(1);
    for (const member of team.slice(0,6)) {
      await token.mint(member.address, 40_000000n);
      await token.connect(member).approve(main.target, 40_000000n);
      await main.connect(member).join(root.address);
      await main.connect(member).joinPool(1);
    }
    const income = await poolTotals();
    expect(income.levelTotal + income.milestoneTotal).to.equal(await main.poolClaimable(root.address));
    await main.withdrawPoolIncome();
    expect(await main.poolClaimable(root.address)).to.equal(0n);
    expect(await poolTotals()).to.deep.equal(income);
    const close = await main.nextClubClose();
    await time.increaseTo(close);
    await main.settleClubWeek();
    const membershipOnly = await clubTotals();
    expect(membershipOnly.crown).to.equal(6_000000n);
    await main.poolSettleClubWeek();
    const before = await clubTotals();
    expect(before.diamond).to.be.greaterThan(membershipOnly.diamond);
    expect(before.weeks).to.deep.equal([close]);
    expect(before.pending).to.equal(before.diamond + before.crown);
    await main.claimClubPayout(close);
    await main.poolClaimClubPayout(close);
    expect(await clubTotals()).to.deep.equal({ ...before, pending: 0n, weeks: [] });
  });
});
