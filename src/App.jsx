import { SignOut } from "./WalletSession";
import React, { useEffect, useState } from "react";
import { formatUnits } from "ethers";
import {
  ArrowDownToLine, ArrowUpRight, BarChart3, Check, ChevronRight, CircleDollarSign,
  Copy, Crown, ExternalLink, Gem, Grid2X2, LayoutDashboard, Link2, Lock,
  Menu, Network, Users, Wallet, X
} from "lucide-react";
import TeamMatrix from "./TeamMatrix";
import { TestnetClaim, useMembership, PoolLevelStatus, PoolUnlockPopup, PoolWithdrawal } from "./MembershipApp";
import NetworkCanvas from "./NetworkCanvas";
import { formatMemberId } from "./membership.js";

const ticket = [
  { key: "matrix", amount: 10, label: "Working matrix", color: "#4cff6a", text: "The updated plan credits $8 to the sponsor and $2 to uplines, except the second referral funds Level 2." },
  { key: "reserve", amount: 9, label: "Non-working matrix", color: "#20cfb1", text: "Recorded in the separate non-working matrix reserve." },
  { key: "direct", amount: 5, label: "Direct reward", color: "#52a7ff", text: "Your sponsor receives $4 automatically after deductions." },
  { key: "crown", amount: 1, label: "Crown reserve", color: "#ffc44c", text: "Set aside for the Crown club, recorded on-chain." },
];

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

// Moves a soft highlight under the pointer on any element with class "spot".
function useSpotlight() {
  useEffect(() => {
    const move = (event) => {
      const card = event.target.closest?.(".spot");
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${event.clientX - box.left}px`);
      card.style.setProperty("--my", `${event.clientY - box.top}px`);
    };
    document.addEventListener("pointermove", move);
    return () => document.removeEventListener("pointermove", move);
  }, []);
}

// Fades sections in as they scroll into view.
function useReveal() {
  useEffect(() => {
    const items = document.querySelectorAll(".reveal");
    const io = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add("in"); io.unobserve(entry.target); }
    }), { threshold: 0.12 });
    items.forEach((item) => io.observe(item));
    return () => io.disconnect();
  }, []);
}

function TicketDonut() {
  const [focus, setFocus] = useState(null);
  const size = 220, stroke = 26, r = (size - stroke) / 2, c = 2 * Math.PI * r, gap = 4;
  let offset = 0;
  const current = ticket.find((t) => t.key === focus);
  return <div className="ticket">
    <div className="donut">
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.04)" strokeWidth={stroke} />
        {ticket.map((slice) => {
          const length = (slice.amount / 25) * c;
          const el = <circle key={slice.key} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={slice.color}
            strokeWidth={focus === slice.key ? stroke + 6 : stroke} strokeDasharray={`${Math.max(length - gap, 1)} ${c}`}
            strokeDashoffset={-offset} opacity={focus && focus !== slice.key ? 0.25 : 1}
            onPointerEnter={() => setFocus(slice.key)} onPointerLeave={() => setFocus(null)} />;
          offset += length;
          return el;
        })}
      </svg>
      <div className="donut-center">
        <strong>${current ? current.amount : 25}</strong>
        <span>{current ? current.label : "One-time ticket"}</span>
      </div>
    </div>
    <ul className="ticket-list">
      {ticket.map((slice) => <li key={slice.key} className={focus === slice.key ? "on" : ""}
        onPointerEnter={() => setFocus(slice.key)} onPointerLeave={() => setFocus(null)}
        onFocus={() => setFocus(slice.key)} onBlur={() => setFocus(null)} tabIndex={0}>
        <i style={{ background: slice.color }} />
        <div><b>{slice.label}</b><p>{slice.text}</p></div>
        <strong>${slice.amount}</strong>
      </li>)}
    </ul>
  </div>;
}

const pools = [
  { id: 1, price: 15, reward: 102, color: "lime" },
  { id: 2, price: 25, reward: 159, color: "mint" },
  { id: 3, price: 50, reward: 318, color: "cyan" },
  { id: 4, price: 100, reward: 636, color: "blue" },
  { id: 5, price: 200, reward: 1272, color: "violet" },
  { id: 6, price: 500, reward: 3420, color: "pink" },
  { id: 7, price: 1000, reward: 6840, color: "gold" },
];

const short = (value = "") => value ? `${value.slice(0, 6)}…${value.slice(-4)}` : "";
const usd = (value) => `$${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

function Logo() {
  return <a className="logo" href="/" aria-label="Digital Future home"><div className="logo-mark"><span /></div><div><b>Digital</b><strong>Future</strong></div></a>;
}

const Rewards = React.lazy(() => import("./Rewards.jsx"));
const Clubs = React.lazy(() => import("./Clubs"));
const PoolPositions = React.lazy(() => import("./PoolPositions"));
const MatrixExplorer = React.lazy(() => import("./MatrixExplorer"));

function App() {
  const { matrices, payment, canJoin, member, referral, membershipStatus, networkName, account, sponsor, setSponsor, data, error, notice, busy, active, connect, signOut, submit, configured, poolsConfigured } = useMembership();
  // "#matrix" is the old name of the Team page; keep old links working.
  const sectionFromHash = () => ({ matrix: "team" })[location.hash.slice(1)] ?? (location.hash.slice(1) || "overview");
  const [section, setSection] = useState(sectionFromHash);
  const showNetwork = section === "network";
  const showMatrix = section === "team";
  const showPools = ["pools", "seven-fix-pools", "optional-upgrade"].includes(section);
  const showClubs = section === "clubs";
  const showRewards = section === "rewards";
  const showOverview = !showRewards && !showClubs && !showNetwork && !showMatrix && !showPools;
  useEffect(() => {
    const navigate = () => setSection(sectionFromHash());
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  useEffect(() => {
    if (!showOverview || section === "overview") window.scrollTo(0, 0);
    else document.getElementById(section)?.scrollIntoView();
  }, [section, showOverview]);
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState("");
  const highestPool = data?.poolStatus?.highest ?? 0;
  const directs = Number(data?.team[0] ?? 0n);
  const claimable = data ? usd(formatUnits(data.claimable, 6)) : "—";
  const demo = !configured;

  useEffect(() => { if (error || notice) notify(error || notice); }, [error, notice]);

  function notify(message) {
    setToast(message);
    window.clearTimeout(window.__dfToast);
    window.__dfToast = window.setTimeout(() => setToast(""), 4500);
  }

  async function copyLink() {
    if (!referral) return;
    try {
      await navigator.clipboard.writeText(referral);
      notify("Referral link copied.");
    } catch {
      notify("Copy the referral URL from the network panel.");
    }
  }

  useSpotlight();
  useReveal();


  const nav = [
    [LayoutDashboard, "Overview", "overview"], [Network, "My network", "network"],
    [Users, "Team", "team"], [Gem, "Fixed pools", "pools"],
    [Crown, "Clubs", "clubs"], [BarChart3, "Rewards center", "rewards"]
  ];

  return <div className="app-shell">
    <div className="grain" aria-hidden="true"/>
    <aside className={mobileNav ? "sidebar open" : "sidebar"}>
      <div className="side-top"><Logo/><button className="icon-button close-nav" aria-label="Close menu" onClick={() => setMobileNav(false)}><X size={20}/></button></div>
      <nav>{nav.map(([Icon, label, anchor]) => <a className={(showPools ? "pools" : section) === anchor ? "active" : ""} href={`#${anchor}`} key={label} onClick={() => setMobileNav(false)}><Icon size={18}/><span>{label}</span></a>)}</nav>
      <div className="side-footer"><span className="live-dot"/> {demo ? "Preview mode" : data ? "Contract connected" : "Wallet disconnected or unavailable"}</div>
    </aside>

    <main>
      <header>
        <button className="icon-button menu-button" aria-label="Open menu" onClick={() => setMobileNav(true)}><Menu size={21}/></button>
        <span className="header-logo"><Logo/></span>
        <div className="header-greeting"><p>Digital Future</p><h1>{greeting()}{account ? `, ${short(account)}` : ""}</h1></div>
        <div className="header-actions"><span className="network-pill"><span/> {demo ? "Not configured" : networkName}</span>
          {account ? <SignOut account={account} onClick={signOut} disabled={busy}/>
            : <button className="wallet-button" onClick={connect}><Wallet size={17}/>Connect wallet</button>}</div>
      </header>

      <div className="content" id="overview">
        {(showOverview || showRewards) && <React.Suspense fallback={<p role="status">Loading rewards…</p>}>
          <Rewards overview={showOverview} key={account} account={account} member={member} data={data} matrices={matrices}
            connect={connect} submit={submit} busy={busy} error={error}/>
        </React.Suspense>}
        <div hidden={!showOverview}>
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span className="live-dot"/> Digital Future membership</div>
            <h2>Your network.<br/><em>Your future.</em></h2>
            <p>Register once for 25 USDT. A separate 15 USDT entry starts the seven fixed pools.</p>
            <div className="hero-actions">
              <a className="primary" href={active ? "#pools" : "#ticket"}>{active ? "Explore fixed pools" : account && !member ? "Membership status" : "Join for $25"}<ChevronRight size={18}/></a>
              <a className="text-button" href="#ticket">See where $25 goes <ArrowDownToLine size={16}/></a>
            </div>
            <dl className="hero-facts">
              <div><dt>$25</dt><dd>one-time entry</dd></div>
              <div><dt>5</dt><dd>reward levels</dd></div>
              <div><dt>7</dt><dd>optional pools</dd></div>
              <div><dt>1</dt><dd>main contract</dd></div>
            </dl>
          </div>
          <div className="hero-visual">
            {showOverview && <NetworkCanvas/>}
            <p className="visual-hint">Hover a ring to see the plan’s reference rate</p>
          </div>
        </section>

        <section className="stat-grid reveal">
          <article className="spot"><div className="stat-icon green"><Users/></div><div><span>Global members</span><strong>{data?.count.toLocaleString() ?? "—"}</strong><small>Registered IDs</small></div></article>
          <article className="spot"><div className="stat-icon cyan"><CircleDollarSign/></div><div><span>Membership balance</span><strong>{claimable}</strong><small>Before deductions</small></div></article>
          <article className="spot"><div className="stat-icon purple"><Network/></div><div><span>Your directs</span><strong>{data ? directs : "—"}</strong><small>{active ? `Member ID #${formatMemberId(member.id)}` : member ? "Join to start growing" : "Membership status pending"}</small></div></article>
          <article className="spot"><div className="stat-icon gold"><Crown/></div><div><span>Crown threshold</span><strong>{data ? `${directs} / 6` : "—"}</strong><div className="mini-bar"><i style={{ width: `${Math.min(100, directs / 6 * 100)}%` }}/></div><small>Weekly settlement pending</small></div></article>
        </section>

        <section className="panel ticket-panel reveal spot" id="ticket">
          <div className="ticket-copy" id="my-membership">
            <span className="section-kicker">One-time membership</span>
            <h3>Where your $25 goes</h3>
            <p>Every ticket is split the same way, by the contract, the moment you join. Hover a slice to see its path.</p>
            <TestnetClaim payment={payment} busy={busy} submit={submit}/>
            {active ? <>
              <div className="member-invite">
                <strong>Your referral link</strong>
                <button type="button" className="ghost" onClick={copyLink}><Copy size={15}/> Copy referral link</button>
              </div>
              <div className="referral-box"><Link2 size={17}/><span>{referral}</span></div>
              <a className="text-button" href="#pools">{data?.poolStatus && highestPool === 0 ? "Join Pool 1 for 15 USDT" : "View your pools"} <ArrowUpRight size={15}/></a>
            </> :
              account && !member ? <p role="status">{membershipStatus}</p> :
              <form className="join-form" onSubmit={(event) => { event.preventDefault(); if (account) submit("join"); else connect(); }}>
                <label>Sponsor address<input value={sponsor} onChange={(e) => setSponsor(e.target.value)} placeholder="0x…" spellCheck="false" required={Boolean(account)}/></label>
                <button className="primary" disabled={busy || (Boolean(account) && !canJoin)}>{!account ? "Connect wallet" : busy ? "Please confirm…" : "Approve & join"}</button>
              </form>}
          </div>
          <TicketDonut/>
        </section>

        <a className="text-button rewards-panel" href="#rewards">View income and withdrawals <ArrowUpRight size={16}/></a>

        <section className="model-section reveal">
          <div className="section-title"><div><span className="section-kicker">Transparent by design</span><h3>How it works</h3></div><p>Every membership follows the same public, deterministic distribution.</p></div>
          <ol className="flow">
            <li className="spot"><span className="step">01</span><div className="mini-icon"><Users/></div><h4>Invite & connect</h4><p>Share your link and grow without a referral cap.</p></li>
            <li className="spot"><span className="step">02</span><div className="mini-icon"><Grid2X2/></div><h4>Working Matrix placement</h4><p>Direct entries and spillover fill levels. The Non-Working Matrix fills in registration order.</p></li>
            <li className="spot"><span className="step">03</span><div className="mini-icon"><CircleDollarSign/></div><h4>Earn transparently</h4><p>Direct and Working rewards go straight to your wallet after the 20% deduction.</p></li>
          </ol>
        </section>

        </div>
        {(showNetwork || showMatrix) && <section className="team-view" id={section}>
          <div className="section-head">
            <div><span className="section-kicker">{showNetwork ? "Your placements" : "Referral team"}</span>
              <h3>{showNetwork ? "My network" : "My team"}</h3></div>
            {referral && <button className="ghost" onClick={copyLink}><Copy size={15}/> Copy link</button>}
          </div>
          {!active && <div className="team-message">
            <span>{membershipStatus}</span>
            {!account ? <button className="wallet-button" onClick={connect}>Connect wallet</button>
              : member && <a className="text-button" href="#ticket">Join membership →</a>}
          </div>}
          {showNetwork ? <>
            {referral && <div className="referral-box"><Link2 size={17}/><span>{referral}</span></div>}
            <React.Suspense fallback={<p role="status">Loading matrices…</p>}>
              <MatrixExplorer key={account} account={account} memberId={member?.id} count={active ? data?.count : undefined}
                matrices={matrices} directCount={data?.team[0]} busy={busy} submit={submit}/>
            </React.Suspense>
            <a className="text-button" href="#team">View your entire referral team <ArrowUpRight size={15}/></a>
          </> : <section className="panel spot">
            <h3>All team members</h3>
            <p className="mode-intro">Level 1 lists your direct referrals. Each following level shows the people invited by the level above it.</p>
            {active && (data ? <TeamMatrix key={account} account={account} memberId={member.id} count={data.count}/>
              : <p role="status">{error || "Loading your team…"}</p>)}
          </section>}
        </section>}

        <section hidden={!showPools} id="pools" className="pools-section reveal">
          <div className="section-title" id="seven-fix-pools"><div id="optional-upgrade"><span className="section-kicker">One-time entry · 15 USDT</span><h3>Fixed pools</h3></div><p>Pay once for Pool 1. Pools 2–7 upgrade automatically when milestones are met and funds are available.</p></div>
          {!account ? <button className="wallet-button" onClick={connect}>Connect wallet</button>
            : !active && <a className="text-button" href="#ticket">Complete membership first →</a>}
          {!highestPool && <button className="primary" disabled={!active || busy || data?.poolStatus?.prices[0] !== 15_000000n} onClick={() => submit("pool", 1)}>Join for 15 USDT</button>}
          <PoolLevelStatus data={data}/>
          <div className="journey">
            <div className="journey-track"><i style={{ width: `${(highestPool / pools.length) * 100}%` }}/></div>
            <div className="pool-grid">{pools.map((pool) => {
              const joined = highestPool >= pool.id;
              const next = pool.id === highestPool + 1;
              const livePrice = data?.poolStatus?.prices[pool.id - 1];
              const price = livePrice == null ? pool.price : Number(formatUnits(livePrice, 6));
              return <article className={`pool-card spot ${pool.color} ${joined ? "active" : ""} ${next ? "next" : ""}`} key={pool.id}>
                <span className="stop" aria-hidden="true">{joined ? <Check size={12}/> : pool.id}</span>
                <div className="pool-top"><span>Pool {String(pool.id).padStart(2, "0")}</span><i>{joined ? "Joined" : next ? "Next" : <Lock size={11}/>}</i></div>
                <strong>{price.toLocaleString()} USDT</strong>
                <p>Completion income <b>{usd(pool.reward)}</b></p>
                <p className="pool-state">{joined ? (pool.id < highestPool || data?.poolStatus?.income?.progress[pool.id - 1]?.secondPaid ? "Complete" : "Current pool") : pool.id === 1 ? "One-time entry" : "Automatic upgrade"}</p>
              </article>;
            })}</div>
          </div>
          {showPools && <React.Suspense fallback={<p role="status">Loading pool positions…</p>}>
            <PoolPositions key={account + ":" + highestPool} account={account} data={data} busy={busy} submit={submit}/>
          </React.Suspense>}
          <PoolWithdrawal status={data?.poolStatus} busy={busy} submit={submit}/>
          <a className="text-button" href="?view=details#ten-level-upgrade-income">View ten-level income rates <ArrowUpRight size={14}/></a>
          <p className="fine-print">{data?.poolError || (!poolsConfigured ? "Main contract is not configured for this preview. " : "")} Auto-upgrade follows the nine-entry milestone when that pool has enough upgrade funds.</p>
        </section>

        {showClubs && <React.Suspense fallback={<p role="status">Loading clubs…</p>}>
          <Clubs key={account} account={account} data={data} matrices={matrices} connect={connect}/>
        </React.Suspense>}
        <section className="trust-strip reveal">
          <div><ExternalLink/><p><b>Fully verifiable</b><span>Balances and reward events are publicly auditable.</span></p></div>
          <div><Gem/><p><b>Stablecoin accounting</b><span>Simple 6-decimal USD-denominated payments.</span></p></div>
        </section>
        <footer><Logo/><p>Technology should serve people, not individuals.</p><span>© 2026 Digital Future</span></footer>
      </div>
    </main>
    <nav className="mobile-tabs" aria-label="Primary">
      {nav.filter(([, , anchor]) => anchor !== "team").map(([Icon, label, anchor]) => {
        const current = (showPools ? "pools" : section) === anchor;
        return <a key={anchor} href={`#${anchor}`} className={current ? "active" : ""} aria-current={current ? "page" : undefined}>
          <Icon size={20}/><span>{{ overview: "Home", network: "Network", pools: "Pools", clubs: "Clubs", rewards: "Rewards" }[anchor]}</span>
        </a>;
      })}
    </nav>
    {mobileNav && <div className="scrim" onClick={() => setMobileNav(false)}/>}
    {toast && <div className="toast" role="status"><Check size={16}/>{toast}</div>}
    <PoolUnlockPopup account={account} status={data?.poolStatus}/>
  </div>;
}

export default App;
