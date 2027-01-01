import React, { useEffect, useState } from "react";
import { formatUnits } from "ethers";
import { ArrowUpRight, Award, Crown, Gem, Grid2X2, Layers, Network, TrendingUp, Users, Wallet } from "lucide-react";
import { membershipReader } from "./MembershipApp";
import { poolRewards, readClubEarnings, sumIncome } from "./rewardTotals.js";
import "./rewards.css";

function formatTokenAmount(value) {
  const [whole, fraction] = formatUnits(value, 6).split(".");
  return BigInt(whole).toLocaleString("en-US") + (fraction === "0" ? "" : "." + fraction);
}

function Tokens({ value }) {
  return value == null ? "—" : <>{formatTokenAmount(value)} <em>USDT</em></>;
}

const share = (amount, total) => total && amount ? Number((amount * 1000n + total / 2n) / total) / 10 : 0;

function useClubEarnings(account, joinedAt) {
  const [clubs, setClubs] = useState(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!joinedAt) return;
    let stopped = false;
    setClubs(null);
    setFailed(false);
    membershipReader().then(contract => readClubEarnings(contract, account, joinedAt, () => stopped))
      .then(result => { if (!stopped) setClubs(result); })
      .catch(() => { if (!stopped) setFailed(true); });
    return () => { stopped = true; };
  }, [account, joinedAt, refresh]);
  return { clubs, failed, reload: () => setRefresh(value => value + 1) };
}

export default function Rewards({ overview, account, member, data, matrices, connect, submit, busy, error }) {
  const { clubs, failed, reload } = useClubEarnings(account, member?.joinedAt);
  const pool = data?.poolStatus?.income;
  const { milestones, levels, milestoneTotal, levelTotal } = poolRewards(pool);
  const team = [
    { name: "Direct referrals", Icon: Users, tone: "blue", amount: data?.earned, note: "5 USDT per registration", meta: data ? `${data.team[0]} directs` : "—", href: "#team" },
    { name: "Working matrix", Icon: Grid2X2, tone: "green", amount: matrices?.working?.earned, note: "Placement and upline rewards", meta: matrices?.working ? `Level ${matrices.working.level} / 15` : "—", href: "#network" },
    { name: "Non-Working matrix", Icon: Network, tone: "purple", amount: matrices?.nonWorking?.current?.earned, note: "Global queue and upline rewards", meta: matrices?.nonWorking?.current ? `Slot ${matrices.nonWorking.current.activeSlot} / 15` : "—", href: "#network" },
  ];
  const sources = [...team,
    { name: "Fixed pool milestones", Icon: Gem, amount: milestoneTotal, note: "Direct and second-level milestones", breakdown: milestones, href: "#pools" },
    { name: "Ten-level pool income", Icon: Layers, amount: levelTotal, note: "Upline rewards across all seven pools", breakdown: levels, href: "#pools" },
    { name: "Diamond clubs", Icon: Award, amount: clubs?.diamond, note: "Settled membership and pool shares", href: "#clubs" },
    { name: "Crown Diamond", Icon: Crown, amount: clubs?.crown, note: "Settled Crown shares", href: "#clubs" },
  ];
  const earned = sources.filter(row => row.amount > 0n).sort((a, b) => a.amount === b.amount ? 0 : a.amount > b.amount ? -1 : 1);
  const idle = sources.filter(row => row.amount === 0n);
  const missing = sources.filter(row => row.amount == null);
  const total = sumIncome(sources.map(row => row.amount));
  const teamTotal = sumIncome(team.map(row => row.amount));
  const fees = ["net", "diamond", "development"].map(key => sumIncome([data?.withdrawal[key], pool?.withdrawal[key]]));
  const gross = sumIncome([data?.claimable, pool?.claimable]);
  if (overview) return <section className="income-overview" aria-label="Earnings overview">
    <div className="income-headline">
      <span className="income-label"><TrendingUp size={18}/> Lifetime gross income</span>
      <strong className="income-total"><Tokens value={total}/></strong>
      {!account ? <p>Connect your wallet to see your earnings.</p>
        : member && !member.id ? <p>Register to start tracking your earnings.</p>
        : <p>Includes paid rewards, available balances and settled club income.</p>}
      <div className="income-balances">
        <div><span>Net available to withdraw</span><b><Tokens value={fees[0]}/></b><small>Membership + fixed pools</small></div>
        <div><span>Club payouts to claim</span><b><Tokens value={clubs?.pending}/></b><small>Settled weeks</small></div>
      </div>
      {!account ? <button className="wallet-button" onClick={connect}><Wallet size={16}/>Connect wallet</button>
        : member && !member.id ? <a className="primary" href="#ticket">Join membership <ArrowUpRight size={16}/></a>
        : <a className="primary" href="#rewards">Open Rewards Center <ArrowUpRight size={16}/></a>}
      {failed && <button className="ghost" onClick={reload}>Retry club totals</button>}
      {(error || data?.poolError) && <p role="alert">{error || data.poolError}</p>}
    </div>
    <div className="income-sources">
      <div className="income-heading"><h3>Income by source</h3><span>USDT</span></div>
      {sources.map(({ Icon, name, amount, href }, index) =>
        <a href={href} key={name} style={{ "--source": ["var(--cyan)", "var(--green)", "var(--violet)", "var(--gold)", "var(--mint)", "var(--blue)", "var(--pink)"][index] }}>
          <i><Icon size={15}/></i><span>{name}</span>
          <div className="income-meter" aria-hidden="true"><i style={{width: share(amount, total) + "%"}}/></div>
          <b>{amount == null ? "—" : formatTokenAmount(amount)}</b>
        </a>)}
    </div>
  </section>;
  const wallets = [
    { title: "Membership balance", Icon: Wallet, value: data?.claimable, net: data?.withdrawal.net, action: "withdraw" },
    { title: "Fixed pool balance", Icon: Layers, value: pool?.claimable, net: pool?.withdrawal.net, action: "pool-withdraw" },
    { title: "Lifetime gross income", Icon: TrendingUp, value: total },
  ];
  return <section className="rewards-view" id="rewards">
    <div className="section-head">
      <div><span className="section-kicker">Earnings</span><h3>Rewards center</h3></div>
      {!account ? <button className="wallet-button" onClick={connect}><Wallet size={16}/>Connect wallet</button>
        : member && !member.id ? <a className="text-button" href="#ticket">Join membership →</a>
        : <a href="?view=details#transaction-history" className="text-button">Transaction history <ArrowUpRight size={15}/></a>}
    </div>
    {!account && <p>Connect your wallet to see your income and available balances.</p>}
    {error && <p role="alert">{error}</p>}
    {data?.poolError && <p role="alert">Pool data unavailable. {data.poolError}</p>}
    <div className="db-summary">
      {wallets.map(({ title, Icon, value, net, action }) => <div key={title} className={action === "withdraw" ? "featured" : ""}>
        <span className="db-sum-icon"><Icon size={17}/></span><small>{title}</small><b><Tokens value={value}/></b>
        {action ? <><span>After deductions · <Tokens value={net}/></span>
          <button className="ghost" disabled={busy || !value} onClick={() => submit(action)}>
            {action === "withdraw" ? "Withdraw rewards" : "Withdraw pool income"} <ArrowUpRight size={14}/>
          </button></> : <span>Includes automatic payouts, unclaimed earnings and settled club income.</span>}
      </div>)}
    </div>
    <section className="ti">
      <div className="ti-hero">
        <div className="ti-headline">
          <span className="ti-eyebrow"><i/> TEAM INCOME</span>
          <b className="ti-total"><Tokens value={teamTotal}/></b>
          <p>Lifetime gross earnings from referrals and both matrices. New direct and Working rewards go to your wallet automatically. Non-Working earnings enter your membership balance.</p>
          <div className="ti-split">{team.map(row => row.amount > 0n && teamTotal != null &&
            <i key={row.name} className={row.tone} style={{ width: share(row.amount, teamTotal) + "%" }}/>)}</div>
          <div className="ti-legend">{team.map(row => <span key={row.name}><i className={row.tone}/>{row.name}</span>)}</div>
        </div>
        <div className="ti-cap">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <defs><linearGradient id="tiRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4cff6a"/><stop offset="1" stopColor="#20cfb1"/></linearGradient></defs>
            <circle cx="50" cy="50" r="44" className="track"/>
            <circle cx="50" cy="50" r="44" className="value" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - share(teamTotal, total)}/>
          </svg>
          <div className="ti-cap-text"><small>TEAM SHARE</small><b>{total ? share(teamTotal, total) + "%" : "—"}</b><span>of lifetime income</span></div>
        </div>
      </div>
      <div className="ti-pools">{team.map(({ name, Icon, tone, amount, note, meta, href }) =>
        <a key={name} className={`ti-pool ${tone}`} href={href}>
          <div className="ti-pool-head"><span className="ti-icon"><Icon size={16}/></span><div><b>{name}</b><small>{note}</small></div></div>
          <div className="ti-amount"><Tokens value={amount}/></div>
          <div className="ti-level"><div><span>{meta}</span><ArrowUpRight size={15}/></div></div>
        </a>)}</div>
    </section>
    <section className="db-card">
      <div className="section-head"><div><span className="section-kicker">Income by source</span><h3>Everything you’ve earned</h3></div>
        {total != null && <span className="verified">{earned.length} of {sources.length} sources active</span>}</div>
      <ul className="src-list">{earned.map(({ Icon, name, note, amount, href, breakdown }) =>
        <li key={name}><span className="src-icon"><Icon size={16}/></span><div className="src-main">
          <a href={href}><div className="src-top"><b>{name}</b><strong><Tokens value={amount}/></strong></div>
            <div className="src-bar"><i style={{ width: share(amount, total) + "%" }}/></div>
            <div className="src-meta"><span>{note}</span><span>{total ? share(amount, total) + "%" : ""} ↗</span></div></a>
          {breakdown && <details><summary>View by pool</summary>{breakdown.map((value, i) => value > 0n &&
            <p key={i}>Pool {i + 1} · <Tokens value={value}/></p>)}</details>}
        </div></li>)}</ul>
      {!!idle.length && <div className="src-idle"><small>NOT EARNED YET</small><div>{idle.map(({name, Icon}) => <span key={name}><Icon size={14}/>{name}</span>)}</div></div>}
      {!!missing.length && <div className="src-idle"><small>{member?.id ? "AWAITING DATA" : "INCOME SOURCES"}</small><div>{missing.map(({name, Icon}) => <span key={name}><Icon size={14}/>{name}</span>)}</div></div>}
    </section>
    <div className="db-two">
      <section className="db-card">
        <span className="section-kicker">Withdrawal breakdown</span><h3>Both available balances</h3>
        <div className="fee-split">{["you","club","dev"].map((name, i) => <i key={name} className={name} style={{ width: [80,15,5][i] + "%" }}/>)}</div>
        <ul className="fee-rows">{["You receive · 80%", "Diamond clubs · 15%", "Development · 5%"].map((label, i) =>
          <li key={label}><span><i className={["you","club","dev"][i]}/>{label}</span><b><Tokens value={fees[i]}/></b></li>)}</ul>
        <div className="fee-total"><span>Combined gross</span><b><Tokens value={gross}/></b></div>
      </section>
      <section className="db-card db-club">
        <span className="section-kicker">Weekly club income</span><h3>Settled payouts</h3>
        <div className="club-amount"><small>Available to claim</small><b><Tokens value={clubs?.pending}/></b></div>
        {failed ? <button className="ghost" onClick={reload}>Retry club income lookup</button>
          : <p>Club payouts are claimed separately for each closed week.</p>}
        {clubs?.weeks.map(close => <a className="text-button" key={String(close)} href={`?view=details&close=${new Date(Number(close) * 1000).toISOString().slice(0,10)}#weekly-club-payouts`}>
          Review {new Date(Number(close) * 1000).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })} <ArrowUpRight size={14}/></a>)}
        <a href="#clubs" className="text-button">View all clubs <ArrowUpRight size={14}/></a>
      </section>
    </div>
  </section>;
}
