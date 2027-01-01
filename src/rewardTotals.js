import { poolMilestones } from "./membership.js";

export function sumIncome(values) {
  return values.some(value => value == null) ? null : values.reduce((total, value) => total + value, 0n);
}

export function poolRewards(income) {
  const milestones = income?.progress.map((progress, i) => {
    const plan = poolMilestones[i];
    return BigInt((progress.firstPaid ? plan.first : 0) + (progress.secondPaid ? plan.second : 0)) * 1_000_000n;
  });
  const levels = income?.levelEarned;
  return {
    milestones, levels,
    milestoneTotal: milestones && sumIncome(milestones),
    levelTotal: levels && sumIncome(levels),
  };
}

// A close belongs to a settled week only if its treasury has advanced past it.
// Membership and pool treasuries may settle on different dates.
export async function readClubEarnings(contract, account, joinedAt, cancelled) {
  const at = { blockTag: await contract.runner.provider.getBlockNumber() };
  const [membership, pools] = await Promise.all([contract.nextClubClose(at), contract.poolNextClubClose(at)]);
  const week = 604800n;
  const totals = { diamond: 0n, crown: 0n, pending: 0n, weeks: [] };
  const last = membership > pools ? membership : pools;
  for (let close = last - week; close > joinedAt; close -= week) {
    if (cancelled()) return;
    const results = await Promise.all([
      close < membership ? contract.previewClubPayout(account, close, at) : null,
      close < pools ? contract.poolPreviewClubPayout(account, close, at) : null,
    ]);
    for (const payout of results) {
      if (!payout?.settled) continue;
      totals.diamond += payout.diamond;
      totals.crown += payout.crown;
      if (!payout.claimed && payout.diamond + payout.crown > 0n) {
        totals.pending += payout.diamond + payout.crown;
        if (totals.weeks.at(-1) !== close) totals.weeks.push(close);
      }
    }
  }
  return totals;
}
