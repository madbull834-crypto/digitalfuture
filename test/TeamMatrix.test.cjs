const { expect } = require("chai");

describe("Team matrix", function () {
  it("follows sponsor links beyond five levels and loads only new IDs on refresh", async function () {
    const { readTeam } = await import("../src/team.js");
    const sponsors = [0, 0, 1, 1, 2, 3, 4, 6, 7, 8, 9, 2];
    const calls = [];
    const contract = {
      memberWallet(id) {
        calls.push(id);
        return "W" + id;
      },
      members(wallet) {
        const id = BigInt(wallet.slice(1));
        return { id, sponsor: "w" + sponsors[id], joinedAt: 1n };
      },
    };
    const first = await readTeam(contract, "w2", 2n, 10n, null, () => false);
    expect([...first.team.keys()]).to.deep.equal(["w2", "w4", "w6", "w7", "w8", "w9", "w10"]);
    expect(first.team.get("w10").level).to.equal(6);
    calls.length = 0;
    const next = await readTeam(contract, "w2", 2n, 11n, first, () => false);
    expect(calls).to.deep.equal([11n]);
    expect(next.team.get("w11").level).to.equal(1);
    expect(next.team.get("w11").sponsorId).to.equal(2n);
  });
});

describe("Matrix level tables", function () {
  it("matches the Digital Future contract for all 15 Working and Non-Working levels", async function () {
    const { matrixReference, nonWorkingReference } = await import("../src/membership.js");
    const { ethers } = require("hardhat");
    const contract = await (await ethers.getContractFactory("DigitalFutureMain")).deploy();
    const usd = value => ethers.parseUnits(String(value), 6);
    for (let n = 1; n <= 15; n++) {
      const [team, entry, turnover, upgrade, income] = matrixReference[n - 1];
      const retained = n === 15 ? entry * 2 : upgrade;
      expect(await contract.workingPlan(n)).to.deep.equal([BigInt(team), usd(entry), usd(retained)]);
      expect(team * entry).to.equal(turnover);
      expect((turnover - retained) * 8).to.equal(income * 10);
      const slot = nonWorkingReference[n - 1];
      expect(await contract.nonWorkingSlotCapacity(n)).to.equal(slot.team);
      expect(await contract.nonWorkingPlan(n)).to.deep.equal(
        [slot.entry, slot.retained, slot.memberIncome, slot.share].map(usd));
    }
  });
});

describe("Fixed pool positions", function () {
  it("groups only selected second-level entries under the three qualifying pool directs", async function () {
    const { readPoolBranches } = await import("../src/team.js");
    const selected = new Set([3, 4, 5, 6, 7, 9]);
    const contract = {
      runner: { getBlockNumber: async () => 123 },
      async poolProgress(pool, wallet, at) {
        expect(pool).to.equal(2);
        expect(at.blockTag).to.equal(123);
        return { selectedBySponsor: selected.has(wallet) };
      },
    };
    const rows = [2, 3, 4, 5].map(id => ({ id, wallet: id, level: 1 }));
    for (const [id, sponsorId] of [[6, 2], [7, 4], [8, 4], [9, 5]]) {
      rows.push({ id, wallet: id, sponsorId, level: 2 });
    }
    const branches = await readPoolBranches(contract, rows, 2, 3, 2, () => false);
    expect(branches.map(row => row.id)).to.deep.equal([3, 4, 5]);
    expect(branches.map(row => row.children.map(child => child.id))).to.deep.equal([[], [7], [9]]);
  });
});
