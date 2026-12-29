const { deployMain } = require("../scripts/deploy-membership.cjs");
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("DigitalFuturePools", function () {
  it("requires membership, keeps payment optional, and records each of the seven pools once", async function () {
    const [genesis, member] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
    const membership = await deployMain(genesis, token);
    const pools = membership;
    const target = await pools.getAddress();
    const usd = (value) => ethers.parseUnits(String(value), 6);
    await token.mint(member.address, usd(2500));
    await expect(pools.connect(member).joinPool(1)).to.be.revertedWithCustomError(pools, "MembershipRequired");
    await token.connect(member).approve(await membership.getAddress(), usd(25));
    await membership.connect(member).join(genesis.address);
    expect(await token.balanceOf(member.address)).to.equal(usd(2475));
    expect(await token.balanceOf(target)).to.equal(usd(25));
    expect(await pools.highestPool(member.address)).to.equal(0);
    await expect(pools.connect(member).joinPool(2)).to.be.revertedWithCustomError(pools, "PreviousPoolRequired");
    await expect(pools.connect(member).joinPool(1)).to.be.reverted;
    expect(await pools.highestPool(member.address)).to.equal(0);

    const prices = [15, 25, 50, 100, 200, 500, 1000];
    for (const [index, price] of prices.entries()) {
      const id = index + 1;
      await token.connect(member).approve(target, usd(price));
      await expect(pools.connect(member).joinPool(id)).to.emit(pools, "PoolJoined").withArgs(member.address, id, usd(price));
      expect(await pools.poolReserve(id)).to.equal(usd(price));
      expect(await pools.poolEntries(id)).to.equal(1);
      expect(await pools.activatedAt(member.address, id)).to.be.greaterThan(0);
      await expect(pools.connect(member).joinPool(id)).to.be.revertedWithCustomError(pools, "PoolAlreadyJoined");
    }
    expect(await pools.highestPool(member.address)).to.equal(7);
    expect(await token.balanceOf(target)).to.equal(usd(1890 + 25));
  });

  it("caps three branches at three second-level entries and settles all seven pools", async function () {
    const [upstream, root, a, b, c, excluded, a1, a2, a3, extraA, b1, b2, b3, c1, c2, c3, excludedChild] = await ethers.getSigners();
    const usd = (value) => ethers.parseUnits(String(value), 6);
    const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
    const membership = await deployMain(upstream, token);
    const pools = membership;
    const membershipAddress = await membership.getAddress();
    const poolAddress = await pools.getAddress();
    await token.mint(upstream.address, usd(1890));
    await token.approve(poolAddress, ethers.MaxUint256);
    for (let id = 1; id <= 7; id++) await pools.joinPool(id);
    await token.mint(root.address, usd(25));
    await token.connect(root).approve(membershipAddress, usd(25));
    await membership.connect(root).join(upstream.address);
    const team = [
      [a, root], [b, root], [c, root], [excluded, root],
      [a1, a], [a2, a], [a3, a], [extraA, a],
      [b1, b], [b2, b], [b3, b], [c1, c], [c2, c], [c3, c], [excludedChild, excluded],
    ];
    for (const [member, sponsor] of team) {
      await token.mint(member.address, usd(2000));
      await token.connect(member).approve(membershipAddress, usd(25));
      await membership.connect(member).join(sponsor.address);
      await token.connect(member).approve(poolAddress, ethers.MaxUint256);
    }
    await token.mint(root.address, usd(15));
    await token.connect(root).approve(poolAddress, usd(15));
    await pools.connect(root).joinPool(1);

    const expected = [[3, 99], [6, 153], [12, 306], [24, 612], [48, 1224], [90, 3330], [180, 6660]];
    let rootIncome = 0n;
    for (const [index, [first, second]] of expected.entries()) {
      const id = index + 1;
      const rate = BigInt((await pools.poolLevelRates(id))[0]) * 10_000n;
      await pools.connect(a1).joinPool(id); // This entry predates its direct sponsor's pool activation.
      await pools.connect(a).joinPool(id);
      await pools.connect(b).joinPool(id);
      await expect(pools.connect(c).joinPool(id))
        .to.emit(pools, "PoolIncomeUnlocked").withArgs(root.address, id, usd(first + second));
      expect(await pools.poolClaimable(root.address)).to.equal(rootIncome + usd(first) + 4n * rate);
      await pools.connect(excluded).joinPool(id);
      await pools.connect(excludedChild).joinPool(id);
      for (const member of [a2, a3, extraA, b1, b2, b3, c1, c2]) await pools.connect(member).joinPool(id);

      const before = await pools.poolProgress(id, root.address);
      expect(before.directs).to.equal(3);
      expect(before.secondLevel).to.equal(8);
      expect(before.secondPaid).to.equal(false);
      expect((await pools.poolProgress(id, excluded.address)).selectedBySponsor).to.equal(false);
      const completion = await pools.connect(c3).joinPool(id);
      await expect(completion).to.emit(pools, "PoolIncomeCredited").withArgs(root.address, id, 2, usd(second));
      if (id < 7) {
        await expect(completion).to.emit(pools, "PoolAutoUpgraded")
          .withArgs(root.address, id, id + 1, await pools.poolPrice(id + 1));
        const nextRate = BigInt((await pools.poolLevelRates(id + 1))[0]) * 10_000n;
        await expect(completion).to.emit(pools, "PoolLevelIncomeCredited")
          .withArgs(upstream.address, root.address, id + 1, 1, nextRate);
      }
      rootIncome += usd(first + second) + 15n * rate;
      expect(await pools.poolLevelEarned(root.address, id)).to.equal(15n * rate);
      expect(await pools.poolClaimable(root.address)).to.equal(rootIncome);
      expect(await pools.highestPool(root.address)).to.equal(Math.min(7, id + 1));
    }

    expect(await token.balanceOf(root.address)).to.equal(0);
    const [net, diamond, development] = await membership.previewWithdrawal(rootIncome);
    await expect(pools.connect(root).withdrawPoolIncome()).to.emit(pools, "PoolIncomeWithdrawn")
      .withArgs(root.address, rootIncome, net, diamond, development);
    const close = await time.increase(1);
    expect(await pools.poolClubPeriod(0, close)).to.deep.equal([diamond, rootIncome * 300n / 10_000n]);
    expect(await token.balanceOf(root.address)).to.equal(net);
    const reserves = await Promise.all(expected.map((_, index) => pools.poolReserve(index + 1)));
    expect(await token.balanceOf(poolAddress)).to.equal(
      usd(25 * (team.length + 1)) + reserves.reduce((sum, reserve) => sum + reserve, 0n) + await pools.poolLiability() + diamond + development,
    );
    await expect(pools.connect(root).withdrawPoolIncome()).to.be.revertedWithCustomError(pools, "NothingToWithdraw");
    const week = await pools.poolNextClubClose();
    await time.increaseTo(week);
    await pools.poolSettleClubWeek();
    const payout = await pools.poolPreviewClubPayout(root.address, week);
    expect(payout.diamond).to.be.greaterThan(0);
    expect(payout.crown).to.equal(0);
    await expect(pools.connect(root).poolClaimClubPayout(week)).to.emit(pools, "PoolClubPayoutClaimed")
      .withArgs(root.address, week, payout.diamond);
    await expect(pools.connect(root).poolClaimClubPayout(week)).to.be.revertedWithCustomError(pools, "ClubWeekAlreadyClaimed");
  });

  it("redirects locked level income permanently and unlocks all seven pools with three membership directs", async function () {
    const [root, sponsor, first, second, third] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
    const membership = await deployMain(root, token);
    const pools = membership;
    async function register(user, referrer) {
      await token.mint(user.address, 2000_000000n);
      await token.connect(user).approve(membership.target, 25_000000n);
      await membership.connect(user).join(referrer.address);
      await token.connect(user).approve(pools.target, ethers.MaxUint256);
    }
    await register(sponsor, root);
    await register(first, sponsor);
    await register(second, sponsor);
    let diverted = 0n;
    for (let id = 1; id <= 7; id++) {
      await pools.connect(sponsor).joinPool(id);
      const rate = (await pools.poolLevelRates(id))[0] * 10_000n;
      await expect(pools.connect(first).joinPool(id)).to.emit(pools, "PoolLevelIncomeCredited")
        .withArgs(root.address, first.address, id, 1, rate);
      diverted += rate;
      expect(await pools.poolLevelEarned(sponsor.address, id)).to.equal(0);
    }
    expect(await pools.poolClaimable(root.address)).to.equal(diverted);
    await register(third, sponsor); // No pool purchase by the third direct.
    expect(await pools.poolClaimable(sponsor.address)).to.equal(0);
    for (let id = 1; id <= 7; id++) {
      const rate = (await pools.poolLevelRates(id))[0] * 10_000n;
      await expect(pools.connect(second).joinPool(id)).to.emit(pools, "PoolLevelIncomeCredited")
        .withArgs(sponsor.address, second.address, id, 1, rate);
      expect(await pools.poolLevelEarned(sponsor.address, id)).to.equal(rate);
      expect(await pools.poolLevelEarned(root.address, id)).to.equal(rate);
    }
    expect(await pools.poolClaimable(sponsor.address)).to.equal(diverted);
    expect(await pools.poolLiability()).to.equal(diverted * 2n);
    await pools.connect(root).withdrawPoolIncome();
    expect(await pools.poolLiability()).to.equal(diverted);
  });

  it("uses the PDF rates, skips inactive uplines without compression, and stops after depth 10", async function () {
    const [root, ...signers] = await ethers.getSigners();
    const team = signers.slice(0, 12);
    const usd = (value) => ethers.parseUnits(String(value), 6);
    const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
    const membership = await deployMain(root, token);
    const pools = membership;
    const poolAddress = await pools.getAddress();
    const membershipAddress = await membership.getAddress();
    const { poolIncomeReference } = await import("../src/membership.js");
    for (let id = 1; id <= 7; id++) {
      const rates = await pools.poolLevelRates(id);
      expect(Array.from(rates)).to.deep.equal(poolIncomeReference.map((row) => BigInt(row[id - 1] * 100)));
      const plan = await pools.poolIncomePlan(id);
      const maxLevelIncome = rates.reduce((total, rate) => total + rate * 10000n, 0n);
      expect(plan.directRate + plan.secondRate + maxLevelIncome).to.equal(await pools.poolPrice(id));
    }
    await token.mint(root.address, usd(15));
    await token.approve(poolAddress, usd(15));
    await pools.joinPool(1);
    let sponsor = root;
    let lastReceipt;
    for (const [index, member] of team.entries()) {
      await token.mint(member.address, usd(40));
      await token.connect(member).approve(membershipAddress, usd(25));
      await membership.connect(member).join(sponsor.address);
      if (index === 11) {
        // Qualify just the tenth upline with two additional membership-only referrals.
        for (const direct of signers.slice(12, 14)) {
          await token.mint(direct.address, usd(25));
          await token.connect(direct).approve(membershipAddress, usd(25));
          await membership.connect(direct).join(team[1].address);
        }
      }
      if (index !== 7) {
        await token.connect(member).approve(poolAddress, usd(15));
        lastReceipt = await (await pools.connect(member).joinPool(1)).wait();
      }
      sponsor = member;
    }
    const credits = lastReceipt.logs
      .filter((log) => log.address === poolAddress)
      .map((log) => pools.interface.parseLog(log))
      .filter((event) => event?.name === "PoolLevelIncomeCredited");
    const depths = [1, 2, 3, 5, 6, 7, 8, 9, 10];
    expect(credits.map(({ args }) => args.depth)).to.deep.equal(depths.map(BigInt));
    for (const [index, depth] of depths.entries()) {
      expect(credits[index].args.receiver).to.equal(depth === 10 ? team[1].address : root.address);
      expect(credits[index].args.amount).to.equal(usd(depth <= 2 ? "0.50" : "0.25"));
    }
  });
});
