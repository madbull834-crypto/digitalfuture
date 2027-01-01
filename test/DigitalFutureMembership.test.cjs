const { deployMain } = require("../scripts/deploy-membership.cjs");
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("DigitalFutureMembership", function () {
  const dollars = (value) => ethers.parseUnits(value, 6);

  async function setup() {
    const [genesis, alice, bob, carol] = await ethers.getSigners();
    const token = await (await ethers.getContractFactory("MockUSDT")).deploy();
    const membership = await deployMain(genesis, token);
    const target = await membership.getAddress();
    for (const user of [alice, bob, carol]) {
      await token.mint(user.address, dollars("25"));
      await token.connect(user).approve(target, dollars("25"));
    }
    return { genesis, alice, bob, carol, token, membership, target };
  }

  it("assigns an ID once and accounts for every unit in independent ledgers", async function () {
    const { genesis, alice, bob, membership, token, target } = await setup();
    await expect(membership.connect(alice).join(bob.address)).to.be.revertedWithCustomError(membership, "InvalidSponsor");
    await expect(membership.connect(alice).join(genesis.address))
      .to.emit(membership, "MembershipAllocated")
      .withArgs(2, dollars("10"), dollars("9"), dollars("5"), dollars("1"));
    await expect(membership.connect(alice).join(genesis.address)).to.be.revertedWithCustomError(membership, "AlreadyRegistered");
    expect(await membership.memberWallet(2)).to.equal(alice.address);
    expect(await membership.matrixLedger(false, 2)).to.deep.equal([dollars("10"), 0n, dollars("2")]);
    expect(await membership.matrixLedger(true, 2)).to.deep.equal([dollars("9"), 0n, dollars("9")]);
    expect(await token.balanceOf(target)).to.equal(dollars("14.6"));
    expect(await membership.directLiability()).to.equal(0n);
    expect(await membership.crownReserve()).to.equal(dollars("1"));
  });

  it("places the join under the sponsor and global receiver while the new member starts empty", async function () {
    const { genesis, alice, bob, membership } = await setup();
    await membership.connect(alice).join(genesis.address);
    await membership.connect(bob).join(alice.address);
    expect(await membership.workingSeats(alice.address, 1)).to.equal(1);
    expect((await membership.nonWorkingSlotOne(3)).placedUnder).to.equal(1);
    expect((await membership.nonWorkingSlotOne(1)).seats).to.equal(2);
    expect((await membership.nonWorkingProgress(1)).activeSlot).to.equal(2);
    expect(await membership.workingSeats(bob.address, 1)).to.equal(0);
    expect((await membership.nonWorkingProgress(3)).filled).to.equal(0);
  });

  it("records depth separately from directs and logs referral thresholds", async function () {
    const { genesis, alice, bob, carol, membership } = await setup();
    await membership.connect(alice).join(genesis.address);
    await membership.connect(bob).join(genesis.address);
    await expect(membership.connect(carol).join(genesis.address))
      .to.emit(membership, "ReferralQualificationUpdated").withArgs(genesis.address, 1);
    expect(await membership.referralTeam(genesis.address)).to.deep.equal([3n, 0n, 0n, 0n, 0n]);
  });

  it("qualifies a paid member for Non-Working Club until their first direct referral", async function () {
    const { genesis, alice, bob, membership } = await setup();
    expect(await membership.clubEligibility(alice.address)).to.deep.equal([false, false]);
    expect(await membership.clubEligibility(genesis.address)).to.deep.equal([false, false]);
    await membership.connect(alice).join(genesis.address);
    expect(await membership.clubEligibility(alice.address)).to.deep.equal([true, false]);
    await membership.connect(bob).join(alice.address);
    expect(await membership.clubEligibility(alice.address)).to.deep.equal([false, false]);
    expect(await membership.clubEligibility(bob.address)).to.deep.equal([true, false]);
  });

  it("qualifies Assurance Club upon reaching Level 15 in either matrix", async function () {
    const { genesis, token } = await setup();
    const fixture = await (await ethers.getContractFactory("MockClubProgress")).deploy(
      await token.getAddress(), genesis.address,
    );
    await fixture.setMatrixProgress(genesis.address, 14, 14);
    expect((await fixture.clubEligibility(genesis.address)).assuranceClub).to.equal(false);
    await fixture.setMatrixProgress(genesis.address, 15, 14);
    expect((await fixture.clubEligibility(genesis.address)).assuranceClub).to.equal(true);
    await fixture.setMatrixProgress(genesis.address, 14, 15);
    expect((await fixture.clubEligibility(genesis.address)).assuranceClub).to.equal(true);
  });

  it("snapshots club qualification and records the 3% and Crown contributions in their periods", async function () {
    const { genesis, alice, bob, membership } = await setup();
    const join = await (await membership.connect(alice).join(genesis.address)).wait();
    const firstTimestamp = (await ethers.provider.getBlock(join.blockNumber)).timestamp;
    const referral = await (await membership.connect(bob).join(alice.address)).wait();
    const boundary = (await ethers.provider.getBlock(referral.blockNumber)).timestamp;
    const before = await membership.clubPeriod(alice.address, firstTimestamp, boundary);
    expect(before.eligibility).to.equal(16);
    expect(before.counts[4]).to.equal(1);
    expect(before.crown).to.equal(dollars("1"));

    await membership.withdraw();
    const close = await time.increase(1);
    const after = await membership.clubPeriod(alice.address, boundary, close);
    expect(after.eligibility).to.equal(0);
    expect(after.counts[4]).to.equal(1);
    expect(after.crown).to.equal(dollars("1"));
    expect(after.diamond).to.equal(dollars("3.18"));
    expect(after.perWithdrawalClub).to.equal(dollars("0.636"));
    await expect(membership.clubPeriod(alice.address, close, close)).to.be.revertedWithCustomError(membership, "InvalidClubWindow");
  });

  it("closes Sunday at 11:59 IST, pays equal shares, and carries an empty Crown allocation", async function () {
    const { genesis, alice, bob, membership, token, target } = await setup();
    const close = await membership.nextClubClose();
    expect(close % 604800n).to.equal(282540n);
    await expect(membership.settleClubWeek()).to.be.revertedWithCustomError(membership, "ClubWeekStillOpen");
    await membership.connect(alice).join(genesis.address);
    await membership.connect(bob).join(genesis.address);
    const gross = dollars("25.2"); // 18 automatic + 7.2 manual
    await membership.withdraw();
    await time.increaseTo(close);
    await membership.settleClubWeek();
    const share = gross * 300n / 10000n / 2n;
    for (const member of [alice, bob]) {
      expect(await membership.previewClubPayout(member.address, close)).to.deep.equal([share, 0n, true, false]);
    }

    const signers = await ethers.getSigners();
    for (const member of signers.slice(4, 8)) {
      await token.mint(member.address, dollars("25"));
      await token.connect(member).approve(target, dollars("25"));
      await membership.connect(member).join(genesis.address);
    }
    await expect(membership.connect(alice).claimClubPayout(close)).to.emit(membership, "ClubPayoutClaimed")
      .withArgs(alice.address, close, share, 0);
    await expect(membership.connect(alice).claimClubPayout(close)).to.be.revertedWithCustomError(membership, "ClubWeekAlreadyClaimed");

    const followingClose = await membership.nextClubClose();
    await time.increaseTo(followingClose);
    await membership.settleClubWeek();
    const payout = await membership.previewClubPayout(genesis.address, followingClose);
    expect(payout.diamond).to.equal((gross + dollars("52")) * 300n / 10000n);
    expect(payout.crown).to.equal(dollars("6"));
    const before = await token.balanceOf(genesis.address);
    await membership.claimClubPayout(followingClose);
    expect(await token.balanceOf(genesis.address)).to.equal(before + payout.diamond + payout.crown);
  });

  it("settles the exact 80/15/5 split without duplicate withdrawals", async function () {
    const { genesis, alice, membership, token, target } = await setup();
    const join = await membership.connect(alice).join(genesis.address);
    await expect(join).to.emit(membership, "Withdrawn")
      .withArgs(genesis.address, dollars("8"), dollars("6.4"), dollars("1.2"), dollars("0.4"));
    await expect(join).to.emit(membership, "Withdrawn")
      .withArgs(genesis.address, dollars("5"), dollars("4"), dollars("0.75"), dollars("0.25"));
    expect(await membership.claimable(genesis.address)).to.equal(0n);
    expect(await token.balanceOf(genesis.address)).to.equal(dollars("10.4"));
    expect(await token.balanceOf(target)).to.equal(dollars("14.6"));
    expect(await membership.diamondReserve()).to.equal(dollars("1.95"));
    expect(await membership.developmentReserve()).to.equal(dollars("0.65"));
    expect(await membership.directLiability()).to.equal(0n);
    await expect(membership.withdraw()).to.be.revertedWithCustomError(membership, "NothingToWithdraw");
  });

  it("credits five uplines on every direct except the one-time second referral upgrade", async function () {
    const { token, membership, target } = await setup();
    const users = await ethers.getSigners();
    async function join(index, sponsor) {
      const user = users[index];
      await token.mint(user.address, dollars("25"));
      await token.connect(user).approve(target, dollars("25"));
      await membership.connect(user).join(sponsor.address);
    }
    for (let i = 1; i <= 5; i++) await join(i, users[i - 1]);
    const sponsor = users[5];
    const balances = () => Promise.all(users.slice(0, 6).reverse().map(user => membership.workingEarned(user.address)));
    const before = await balances();
    const wallets = () => Promise.all(users.slice(0, 6).reverse().map(user => token.balanceOf(user.address)));
    const initial = await wallets();
    for (let direct = 1; direct <= 4; direct++) {
      await join(5 + direct, sponsor);
      const paid = BigInt(direct === 1 ? 1 : direct - 1);
      const split = ["8", "1", "0.25", "0.25", "0.25", "0.25"];
      expect(await balances()).to.deep.equal(before.map((value, i) => value + paid * dollars(split[i])));
      const net = ["6.4", "0.8", "0.2", "0.2", "0.2", "0.2"];
      expect(await wallets()).to.deep.equal(initial.map((value, i) =>
        value + paid * dollars(net[i]) + (i === 0 ? BigInt(direct) * dollars("4") : 0n)));
      expect(await membership.directEarned(sponsor.address)).to.equal(BigInt(direct) * dollars("5"));
      expect(await membership.pendingWorkingEntries()).to.equal(direct === 1 ? 0 : 1);
      expect((await membership.workingUpgrades(sponsor.address, 2)).funding)
        .to.equal(direct === 1 ? 0n : dollars("10"));
    }
  });

  it("leaves old direct and Working balances withdrawable exactly once after automatic payments", async function () {
    const { genesis, alice, token } = await setup();
    const fixture = await (await ethers.getContractFactory("MockClubProgress")).deploy(token.target, genesis.address);
    await token.mint(fixture.target, dollars("13"));
    await fixture.seedLegacyIncome(genesis.address);
    await token.connect(alice).approve(fixture.target, dollars("25"));
    await fixture.connect(alice).join(genesis.address);
    expect(await token.balanceOf(genesis.address)).to.equal(dollars("10.4"));
    expect(await fixture.claimable(genesis.address)).to.equal(dollars("13"));
    await fixture.withdraw();
    expect(await token.balanceOf(genesis.address)).to.equal(dollars("20.8"));
    expect(await fixture.workingLiability()).to.equal(0n);
    expect(await fixture.directLiability()).to.equal(0n);
    await expect(fixture.withdraw()).to.be.revertedWithCustomError(fixture, "NothingToWithdraw");
  });

  it("settles an unpaid legacy first seat when the second direct funds Level 2", async function () {
    const { genesis, alice, token } = await setup();
    const fixture = await (await ethers.getContractFactory("MockClubProgress")).deploy(token.target, genesis.address);
    await token.mint(fixture.target, dollars("10"));
    await fixture.seedLegacyFirstSeat(genesis.address);
    await token.connect(alice).approve(fixture.target, dollars("25"));
    await fixture.connect(alice).join(genesis.address);
    expect(await fixture.workingEarned(genesis.address)).to.equal(dollars("8"));
    expect(await fixture.workingReserve()).to.equal(dollars("12"));
    expect((await fixture.workingUpgrades(genesis.address, 2)).funding).to.equal(dollars("10"));
  });

  it("pays the first and third directs, reserves missing shares and keeps claims solvent", async function () {
    const { genesis, alice, bob, carol, membership, token, target } = await setup();
    const signers = await ethers.getSigners();
    await membership.connect(alice).join(genesis.address);
    await membership.connect(bob).join(alice.address);
    await membership.connect(carol).join(bob.address);
    for (const user of signers.slice(4, 6)) {
      await token.mint(user.address, dollars("25"));
      await token.connect(user).approve(target, dollars("25"));
      await membership.connect(user).join(bob.address);
    }
    expect(await membership.workingSeats(bob.address, 1)).to.equal(3);
    expect(await membership.workingLevel(bob.address)).to.equal(2);
    expect(await membership.workingEarned(bob.address)).to.equal(dollars("16"));
    expect(await membership.workingEarned(alice.address)).to.equal(dollars("10"));
    expect(await membership.workingEarned(genesis.address)).to.equal(dollars("9.5"));
    expect(await membership.excessLevelOneReserve()).to.equal(0n);
    expect(await membership.missingUplineReserve()).to.equal(dollars("4.5"));
    expect(await membership.workingLiability()).to.equal(0n);
    expect(await membership.claimable(bob.address)).to.equal(0n);
    expect(await token.balanceOf(bob.address)).to.equal(dollars("24.8"));
    await expect(membership.connect(bob).withdraw()).to.be.revertedWithCustomError(membership, "NothingToWithdraw");
    const liabilities = await membership.workingReserve() + (await membership.matrixLedger(true, 0)).reserve
      + await membership.directLiability() + await membership.workingLiability() + await membership.nonWorkingLiability() + await membership.crownReserve()
      + await membership.diamondReserve() + await membership.developmentReserve();
    expect(await token.balanceOf(target)).to.equal(liabilities);
  });

  it("holds an entry until a same-level upline is ready, then spills to the root and completes level 2", async function () {
    const { genesis, alice, bob, carol, membership, token, target } = await setup();
    const signers = await ethers.getSigners();
    async function join(user, sponsor) {
      await token.mint(user.address, dollars("25"));
      await token.connect(user).approve(target, dollars("25"));
      await membership.connect(user).join(sponsor.address);
    }
    await membership.connect(alice).join(genesis.address);
    await membership.connect(bob).join(alice.address);
    await membership.connect(carol).join(bob.address);
    await join(signers[4], bob);
    await membership.processWorkingUpgrade(bob.address, 2);
    expect((await membership.workingUpgrades(bob.address, 2)).placedUnder).to.equal(ethers.ZeroAddress);
    await join(signers[5], genesis);
    await expect(membership.processWorkingUpgrade(bob.address, 2)).to.emit(membership, "WorkingPlaced")
      .withArgs(bob.address, genesis.address, 2, 1, true);
    await expect(membership.processWorkingUpgrade(bob.address, 2)).to.be.revertedWithCustomError(membership, "WorkingEntryUnavailable");
    await join(signers[6], alice);
    await membership.processWorkingUpgrade(alice.address, 2);
    await join(signers[7], signers[5]);
    await join(signers[8], signers[5]);
    const beforeUpgrade = await token.balanceOf(genesis.address);
    await expect(membership.processWorkingUpgrade(signers[5].address, 2)).to.emit(membership, "WorkingCompleted")
      .withArgs(genesis.address, 2, dollars("30"), dollars("20"), dollars("8"), dollars("1"));
    expect(await token.balanceOf(genesis.address)).to.equal(beforeUpgrade + dollars("6.4"));
    expect(await membership.workingLevel(genesis.address)).to.equal(3);
    expect(await membership.missingUplineReserve()).to.equal(dollars("6.75"));
    expect(await membership.workingPlan(15)).to.deep.equal([16n, dollars("163840"), dollars("327680")]);
  });

  it("fully funds the Level 7 upgrade and leaves the approved Level 6 payout", async function () {
    const { membership } = await setup();
    const [seats, entry, retained] = await membership.workingPlan(6);
    const [, nextEntry] = await membership.workingPlan(7);
    const distributable = seats * entry - retained;
    expect(seats).to.equal(7n);
    expect(entry).to.equal(dollars("160"));
    expect(retained).to.equal(dollars("640"));
    expect(retained).to.equal(nextEntry);
    expect(distributable * 8n / 10n).to.equal(dollars("384"));
    expect(distributable / 10n).to.equal(dollars("48"));
  });

  it("fills the global Non-Working queue in ID order and credits confirmed shares", async function () {
    const { genesis, alice, bob, carol, membership, token, target } = await setup();
    const [, , , , dan, emma] = await ethers.getSigners();
    for (const user of [dan, emma]) {
      await token.mint(user.address, dollars("25"));
      await token.connect(user).approve(target, dollars("25"));
    }
    await expect(membership.connect(alice).join(genesis.address))
      .to.emit(membership, "NonWorkingPlaced").withArgs(2, 1, 1, 1, dollars("9"));
    await expect(membership.connect(bob).join(alice.address))
      .to.emit(membership, "NonWorkingSlotCompleted").withArgs(1, 1, dollars("18"));
    await expect(membership.connect(carol).join(genesis.address))
      .to.emit(membership, "NonWorkingPlaced").withArgs(4, 2, 1, 1, dollars("9"));
    await expect(membership.connect(dan).join(bob.address))
      .to.emit(membership, "NonWorkingSlotCompleted").withArgs(2, 1, dollars("18"));
    await expect(membership.connect(emma).join(dan.address))
      .to.emit(membership, "NonWorkingPlaced").withArgs(6, 3, 1, 1, dollars("9"));

    expect(await membership.nonWorkingSlotOne(1)).to.deep.equal([2n, 0n, 3n, dollars("18")]);
    expect(await membership.nonWorkingSlotOne(2)).to.deep.equal([2n, 1n, 3n, dollars("18")]);
    expect(await membership.nonWorkingSlotOne(3)).to.deep.equal([1n, 1n, 3n, dollars("9")]);
    expect(await membership.nonWorkingCompletedReserve()).to.equal(dollars("2.7"));
    expect(await membership.nonWorkingReserve()).to.equal(dollars("29.7"));
    expect(await membership.claimable(alice.address)).to.equal(dollars("7.2"));
    expect(await membership.nonWorkingEarned(1)).to.equal(dollars("8.1"));
    expect(await membership.nonWorkingEarned(2)).to.equal(dollars("7.2"));
    expect(await membership.nonWorkingUpperLevelReserve()).to.equal(dollars("1.8"));
    for (let slot = 1; slot <= 15; slot++) {
      expect(await membership.nonWorkingSlotCapacity(slot)).to.equal(BigInt(slot + 1));
    }
  });

  it("automatically places funded Slot 2 entries and upgrades a completed member into Slot 3", async function () {
    const { genesis, membership, token, target } = await setup();
    const signers = await ethers.getSigners();
    for (const user of signers.slice(4, 12)) {
      await token.mint(user.address, dollars("25"));
      await token.connect(user).approve(target, dollars("25"));
      await membership.connect(user).join(genesis.address);
    }
    expect(await membership.nonWorkingUpgradePlacement(1, 2)).to.equal(2);
    expect(await membership.nonWorkingUpgradePlacement(2, 2)).to.equal(1);
    expect(await membership.nonWorkingSlotsFilled(1, 2)).to.equal(3);
    const root = await membership.nonWorkingProgress(1);
    expect(root.activeSlot).to.equal(3);
    expect(root.filled).to.equal(0);
    expect(await membership.nonWorkingEarned(1)).to.equal(dollars("17.1"));
    expect(await membership.nonWorkingUpgradePlacement(1, 3)).to.equal(0);
    await membership.withdraw();
    expect(await membership.nonWorkingLiability()).to.equal(dollars("21.6"));
  });

  it("fully funds every Non-Working upgrade and derives the approved Slot 6 and final splits", async function () {
    const { membership } = await setup();
    expect(await membership.nonWorkingPlan(6)).to.deep.equal(
      ["144", "288", "576", "72"].map(dollars),
    );
    expect(await membership.nonWorkingPlan(7)).to.deep.equal(
      ["288", "1152", "921.6", "115.2"].map(dollars),
    );
    for (let slot = 1; slot < 15; slot++) {
      const [current, next] = await Promise.all([membership.nonWorkingPlan(slot), membership.nonWorkingPlan(slot + 1)]);
      expect(current.retained).to.equal(next.entry);
    }
    expect(await membership.nonWorkingPlan(15)).to.deep.equal(
      ["147456", "294912", "1651507.2", "206438.4"].map(dollars),
    );
  });

  it("splits the second 10% equally across sponsor levels two through five", async function () {
    const { genesis, membership, token, target } = await setup();
    const signers = await ethers.getSigners();
    let sponsor = genesis;
    let lastJoin;
    for (const user of signers.slice(4, 16)) {
      await token.mint(user.address, dollars("25"));
      await token.connect(user).approve(target, dollars("25"));
      lastJoin = await membership.connect(user).join(sponsor.address);
      sponsor = user;
    }
    await expect(lastJoin).to.emit(membership, "NonWorkingReward").withArgs(6, 6, 1, dollars("7.2"));
    await expect(lastJoin).to.emit(membership, "NonWorkingReward").withArgs(5, 6, 1, dollars("0.9"));
    for (const receiverId of [4, 3, 2, 1]) {
      await expect(lastJoin).to.emit(membership, "NonWorkingReward").withArgs(receiverId, 6, 1, dollars("0.225"));
    }
  });
});
