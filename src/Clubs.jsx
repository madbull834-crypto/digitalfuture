import React, { useEffect, useState } from "react";
import { Award, Crown, Gem, Network, ShieldCheck, Trophy, Users, Wallet } from "lucide-react";
import { formatUnits } from "ethers";
import { latestClubClose, membershipReader, weeklyClubNames, WeeklyClubReport } from "./MembershipApp";
import "./clubs.css";

const tiers = [
  { index: 0, Icon: Gem, rule: "3 direct referrals", target: 3 },
  { index: 1, Icon: Award, rule: "9 members at referral Level 2", target: 9 },
  { index: 2, Icon: Crown, rule: "27 members at referral Level 3", target: 27 },
  { index: 4, Icon: Network, rule: "Paid membership with zero direct referrals" },
  { index: 5, Icon: ShieldCheck, rule: "Working Level 15 or Non-Working Slot 15", target: 15 },
];

function Tokens({ value }) {
  return value == null ? "—" : <>{formatUnits(value, 6).replace(/\.0$/, "")} <em>USDT</em></>;
}

function useClubFunds(account) {
  const [funds, setFunds] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!account) return;
    let stopped = false;
    let timer;
    async function refresh() {
      try {
        const contract = await membershipReader();
        const block = await contract.runner.getBlock("latest");
        const at = { blockTag: block.number };
        const start = latestClubClose(block.timestamp);
        // The period excludes its end timestamp. Snapshot includes this block.
        const [snapshot, membership, pools] = await Promise.all([
          contract.clubSnapshot(account, block.timestamp + 1, at),
          start === block.timestamp ? null : contract.clubPeriod(account, start, block.timestamp, at),
          start === block.timestamp ? null : contract.poolClubPeriod(start, block.timestamp, at),
        ]);
        if (stopped) return;
        setFunds({
          eligibility: snapshot.eligibility, counts: snapshot.counts,
          perClub: (membership?.perWithdrawalClub ?? 0n) + (pools?.perWithdrawalClub ?? 0n),
          crown: membership?.crown ?? 0n,
        });
        setError("");
      } catch (failure) {
        if (stopped) return;
        setFunds(null);
        setError(failure.shortMessage ?? failure.message);
      }
      if (!stopped) timer = setTimeout(refresh, 15000);
    }
    timer = setTimeout(refresh, 0);
    return () => { stopped = true; clearTimeout(timer); };
  }, [account]);
  return { funds, error };
}

export default function Clubs({ account, data, matrices, connect }) {
  const { funds, error } = useClubFunds(account);
  const qualified = index => funds && Boolean(funds.eligibility & (1n << BigInt(index)));
  const total = funds ? weeklyClubNames.filter((_, i) => qualified(i)).length : null;
  const directs = data?.team[0];
  const highest = matrices?.working && matrices?.nonWorking?.current
    ? Math.max(matrices.working.level, Number(matrices.nonWorking.current.activeSlot)) : null;
  const crown = qualified(3);
  return <section id="clubs" className="clubs-view">
    <div className="section-head">
      <div><span className="section-kicker">Weekly rewards</span><h3>Club income</h3></div>
      {!account ? <button className="wallet-button" onClick={connect}><Wallet size={16}/>Connect wallet</button>
        : <button className="text-button" onClick={() => document.getElementById("club-payouts").scrollIntoView()}>View weekly payouts ↓</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {!account && <p>Connect your wallet to see your progress, club funds and available payouts.</p>}
    <div className="db-summary">
      <div className="featured"><span className="db-sum-icon"><Crown size={18}/></span>
        <small>Your qualified clubs</small><b>{total ?? "—"} <em>of 6</em></b><span>You can qualify for multiple clubs each week.</span></div>
      <div><span className="db-sum-icon"><Award size={18}/></span>
        <small>Diamond funds this week</small><b><Tokens value={funds && funds.perClub * 5n}/></b><span>Five clubs receive 3% each from eligible gross payouts.</span></div>
      <div><span className="db-sum-icon"><Users size={18}/></span>
        <small>Crown fund this week</small><b><Tokens value={funds?.crown}/></b><span>1 USDT from each new paid membership.</span></div>
    </div>
    <section className="club-panel">
      <div className="section-head"><div><span className="section-kicker">Diamond clubs</span><h3>Five weekly funds</h3></div>
        <span className="club-tag">Sunday · 11:59 am IST</span></div>
      <div className="club-grid">
        {tiers.map(({ index, Icon, rule, target }) => {
          const eligible = qualified(index);
          const count = funds?.counts[index];
          const progress = index === 5 ? highest : index === 4 ? directs : data?.team[index];
          return <article key={index} className={`club-tier ${eligible ? "current" : ""}`}>
            <div className="club-tier-head"><span className="club-tier-icon"><Icon size={17}/></span>
              {funds && <em>{eligible ? "Qualified" : "Not qualified"}</em>}</div>
            <b>{weeklyClubNames[index]}</b><small>{rule}</small>
            <ul>
              <li><span>{index === 4 ? "Directs" : "Progress"}</span><strong>{progress == null ? "—" : target ? Math.min(Number(progress), target) : String(progress)}{target && ` / ${target}`}</strong></li>
              <li><span>Fund rate</span><strong>3%</strong></li>
              <li><span>Members</span><strong>{count?.toLocaleString() ?? "—"}</strong></li>
            </ul>
            <div className="club-fund">
              <div><small>Added this week</small><b><Tokens value={funds?.perClub}/></b></div>
              <div><small>Est. per member</small><b><Tokens value={count ? funds.perClub / count : null}/></b></div>
            </div>
          </article>;
        })}
      </div>
      <article className={`superstar-club ${crown ? "leading" : ""}`}>
        <div className="ss-main">
          <span className="ss-trophy"><Trophy size={30}/></span>
          <div><small>THE SIXTH CLUB · WEEKLY</small><h4>Crown Diamond</h4>
            <p>Register six direct referrals to share the Crown fund equally with other qualifying members.</p></div>
          {funds && <em className="ss-badge"><Crown size={14}/>{crown ? "Qualified" : "Not qualified"}</em>}
        </div>
        <div className="ss-stats">
          <div className="ss-prize"><small>Added this week</small><b><Tokens value={funds?.crown}/></b></div>
          <div><small>Your directs</small><b>{directs?.toString() ?? "—"} / 6</b></div>
          <div><small>Qualified members</small><b>{funds?.counts[3].toLocaleString() ?? "—"}</b></div>
          <div><small>Est. per member</small><b><Tokens value={funds?.counts[3] ? funds.crown / funds.counts[3] : null}/></b></div>
        </div>
        <div className="ss-progress"><div className="ss-bar"><i style={{ width: Math.min(100, Number(directs ?? 0n) / 6 * 100) + "%" }}/></div></div>
      </article>
      <p>Estimates divide this week’s new contributions among currently qualified members. Final shares depend on eligibility at closing and any funds carried forward.</p>
    </section>
    <section id="club-payouts" className="club-panel">
      <div className="section-head"><div><span className="section-kicker">Closed weeks</span><h3>Weekly payouts</h3></div></div>
      <WeeklyClubReport account={account} autoLoad/>
    </section>
  </section>;
}
