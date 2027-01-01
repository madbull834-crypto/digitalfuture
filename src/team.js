// A sponsor must be registered before a child. Reading IDs in order lets us
// follow every referral depth without counting unrelated global placements.
export async function readTeam(contract, account, memberId, count, previous, cancelled) {
  const root = { id: memberId, level: 0 };
  const team = previous && previous.through <= count
    ? new Map(previous.team)
    : new Map([[account.toLowerCase(), root]]);
  const first = previous && previous.through <= count ? previous.through + 1n : memberId + 1n;
  for (let start = first; start <= count; start += 4n) {
    if (cancelled()) return;
    const batch = Array.from({ length: Math.min(4, Number(count - start + 1n)) }, async (_, offset) => {
      const id = start + BigInt(offset);
      const wallet = await contract.memberWallet(id);
      const member = await contract.members(wallet);
      if (member.id !== id) throw new Error("Membership records changed. Please retry.");
      return { id, wallet, sponsor: member.sponsor, joinedAt: member.joinedAt };
    });
    for (const row of await Promise.all(batch)) {
      const parent = team.get(row.sponsor.toLowerCase());
      if (parent) team.set(row.wallet.toLowerCase(), { ...row, sponsorId: parent.id, level: parent.level + 1 });
    }
  }
  return { team, through: count };
}

// Membership order alone does not determine which referrals activated a pool.
export async function readPoolBranches(contract, rows, poolId, directs, second, cancelled) {
  const at = { blockTag: await contract.runner.getBlockNumber() };
  async function selected(candidates, expected) {
    const found = [];
    for (let i = 0; i < candidates.length && found.length < expected; i += 4) {
      if (cancelled()) return [];
      const batch = candidates.slice(i, i + 4);
      const states = await Promise.all(batch.map(row => contract.poolProgress(poolId, row.wallet, at)));
      found.push(...batch.filter((_, index) => states[index].selectedBySponsor));
    }
    if (!cancelled() && found.length !== expected) throw new Error("Pool positions changed. Refresh the branches.");
    return found;
  }
  const parents = await selected(rows.filter(row => row.level === 1), directs);
  const ids = new Set(parents.map(row => row.id));
  const children = await selected(rows.filter(row => row.level === 2 && ids.has(row.sponsorId)), second);
  return parents.map(parent => ({ ...parent, children: children.filter(row => row.sponsorId === parent.id) }));
}
