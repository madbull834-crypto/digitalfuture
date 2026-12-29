import { SignOut } from "./WalletSession";
import React, { useEffect, useState } from "react";
import { formatUnits } from "ethers";
import {
  ArrowDownToLine, ArrowUpRight, BarChart3, Check, ChevronRight, CircleDollarSign,
  Copy, Crown, ExternalLink, Gem, Grid2X2, LayoutDashboard, Link2, Lock,
  Menu, Minus, Network, Plus, ShieldCheck, Users, Wallet, X
} from "lucide-react";
import { TestnetClaim, useMembership, WorkingProgress, NonWorkingProgress, ClubStatus, PoolMilestoneStatus, PoolLevelStatus, PoolUnlockPopup, PoolWithdrawal } from "./MembershipApp";
import NetworkCanvas from "./NetworkCanvas";

const levels = [10, 5, 2, 2, 1];

const ticket = [
  { key: "matrix", amount: 10, label: "Working matrix", color: "#4cff6a", text: "Recorded in the working matrix reserve." },
  { key: "reserve", amount: 9, label: "Non-working matrix", color: "#20cfb1", text: "Recorded in the separate non-working matrix reserve." },
  { key: "direct", amount: 5, label: "Direct reward", color: "#52a7ff", text: "Credited to your sponsor the moment you join." },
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

function NonWorkingMatrix({ progress }) {
  const rows = [1, 2];
  const total = 3;
  const [filled, setFilled] = useState(1);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setFilled(total); setPlaying(false); return; }
    if (!playing) return;
    const id = setInterval(() => setFilled((n) => {
      if (n >= total) { setPlaying(false); return n; }
      return n + 1;
    }), 650);
    return () => clearInterval(id);
  }, [playing]);
  const replay = () => { setFilled(1); setPlaying(true); };
  let seat = 0;
  return <div className="mode-body">
    <p className="mode-intro">Each paid registration fills the oldest open Slot 1 place in the global queue, regardless of sponsor.</p>
    <NonWorkingProgress progress={progress}/>
    <p className="fine-print">Slot 1 placement example</p>
    <div className="global-matrix" aria-label={`${filled - 1} of 2 places filled in the example`}>
      {rows.map((count, r) => {
        const seats = Array.from({ length: count }, () => {
          seat += 1;
          const n = seat;
          const state = n === 1 ? "you" : n <= filled ? "filled" : n === filled + 1 ? "next" : "";
          return <div key={n} className={`gm-seat ${state}`}>{n === 1 ? "You" : n <= filled ? `#${n}` : n === filled + 1 ? <Plus size={13}/> : ""}</div>;
        });
        return <div className={`gm-row r${r}`} key={r}>
          {seats}
        </div>;
      })}
    </div>
    <div className="gm-foot">
      <div className="gm-stat"><b>{filled - 1}</b><span>of {total - 1} global places filled</span></div>
      <button className="ghost" onClick={replay} disabled={playing}>{playing ? "Filling…" : "Replay"}</button>
    </div>
    <div className="matrix-split teal">
      <div><b>$9</b><span>from every join funds this matrix</span></div>
      <div><b>0</b><span>referrals needed</span></div>
      <div><b>2</b><span>entries complete Slot 1</span></div>
    </div>
    <p className="unlock-note">Global Slot 1 placement uses 9 USDT entries. Funded upgrades enter the next slot queue. The second 10% is split equally across uplines 2–5, with missing shares held in reserve.</p>
  </div>;
}

function UnlockExplorer({ directs, account }) {
  const [sim, setSim] = useState(directs);
  useEffect(() => setSim(directs), [directs]);
  const allOpen = sim >= 3;
  return <div className="unlock-explorer">
    <div className="direct-slots">
      <div className="slot you"><span>You</span><small>{account ? short(account) : "Your wallet"}</small></div>
      <div className="slot-row">
        {[0, 1, 2].map((i) => <div key={i} className={i < sim ? "slot filled" : "slot empty"}>
          {i < sim ? <><Users size={16} /><small>Direct {i + 1}</small></> : <><Plus size={16} /><small>Open seat</small></>}
        </div>)}
      </div>
    </div>
    <div className="matrix-split">
      <div><b>80%</b><span>Member share</span></div>
      <div><b>10%</b><span>First upline</span></div>
      <div><b>10%</b><span>Second upline</span></div>
    </div>
    <p className="split-caption">The split applies to completed-level turnover after the amount for the next upgrade is set aside.</p>
    <div className="sim-control">
      <span>Try it: directs</span>
      <div className="stepper">
        <button aria-label="Fewer directs" onClick={() => setSim(Math.max(0, sim - 1))} disabled={sim === 0}><Minus size={15} /></button>
        <b>{sim}</b>
        <button aria-label="More directs" onClick={() => setSim(Math.min(6, sim + 1))} disabled={sim === 6}><Plus size={15} /></button>
      </div>
    </div>
    <div className="level-chips">
      {levels.map((rate, i) => {
        const open = allOpen;
        return <div key={rate + "-" + i} className={open ? "chip open" : "chip"} style={{ "--d": `${i * 60}ms` }}>
          <small>Level {i + 1}</small><b>{rate}%</b>{open ? <Check size={13} /> : <Lock size={13} />}
        </div>;
      })}
    </div>
    <p className="unlock-note">{allOpen ? "Illustrated three-direct threshold reached." : `${3 - sim} more qualifying directs to the illustrated threshold.`} Level payouts await approval.</p>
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

function App() {
  const { member, referral, membershipStatus, networkName, account, sponsor, setSponsor, data, error, notice, busy, active, connect, signOut, submit, configured, poolsConfigured } = useMembership();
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
  const [incomeMode, setIncomeMode] = useState("working");

  const nav = [
    [LayoutDashboard, "Overview", "overview"], [Network, "My network", "network"],
    [Grid2X2, "Matrix", "matrix"], [Gem, "Fixed pools", "pools"],
    [Crown, "Clubs", "clubs"], [BarChart3, "Rewards", "rewards"]
  ];

  return <div className="app-shell">
    <div className="grain" aria-hidden="true"/>
    <aside className={mobileNav ? "sidebar open" : "sidebar"}>
      <div className="side-top"><Logo/><button className="icon-button close-nav" aria-label="Close menu" onClick={() => setMobileNav(false)}><X size={20}/></button></div>
      <nav>{nav.map(([Icon, label, anchor], i) => <a className={i === 0 ? "active" : ""} href={`#${anchor}`} key={label} onClick={() => setMobileNav(false)}><Icon size={18}/><span>{label}</span></a>)}</nav>
      <div className="audit-card"><div className="audit-icon"><ShieldCheck size={20}/></div><b>Protocol details</b><p>Review contract balances, income references and transaction history.</p><a className="text-button" href="?view=details#dashboard">Open protocol details <ArrowUpRight size={14}/></a></div>
      <div className="side-footer"><span className="live-dot"/> {demo ? "Preview mode" : data ? "Contract connected" : "Wallet disconnected or unavailable"}</div>
    </aside>

    <main>
      <header>
        <button className="icon-button menu-button" aria-label="Open menu" onClick={() => setMobileNav(true)}><Menu size={21}/></button>
        <div><p>Decentralized community protocol</p><h1>{greeting()}{account ? `, ${short(account)}` : ""}</h1></div>
        <div className="header-actions"><span className="network-pill"><span/> {demo ? "Not configured" : networkName}</span>
          {account ? <SignOut account={account} onClick={signOut} disabled={busy}/>
            : <button className="wallet-button" onClick={connect}><Wallet size={17}/>Connect wallet</button>}</div>
      </header>

      <div className="content">
        <section className="hero" id="overview">
          <div className="hero-copy">
            <div className="eyebrow"><span className="live-dot"/> Digital Future membership</div>
            <h2>Your network.<br/><em>Your future.</em></h2>
            <p>Register once, earn direct referral rewards, and choose whether to join the seven optional pools.</p>
            <div className="hero-actions">
              <a className="primary" href={active ? "#pools" : "#ticket"}>{active ? "Explore optional pools" : account && !member ? "Membership status" : "Join for $25"}<ChevronRight size={18}/></a>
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
            <NetworkCanvas/>
            <p className="visual-hint">Hover a ring to see the plan’s reference rate</p>
          </div>
        </section>

        <section className="stat-grid reveal">
          <article className="spot"><div className="stat-icon green"><Users/></div><div><span>Global members</span><strong>{data?.count.toLocaleString() ?? "—"}</strong><small>Registered IDs</small></div></article>
          <article className="spot"><div className="stat-icon cyan"><CircleDollarSign/></div><div><span>Claimable rewards</span><strong>{claimable}</strong><small>Before deductions</small></div></article>
          <article className="spot"><div className="stat-icon purple"><Network/></div><div><span>Your directs</span><strong>{data ? directs : "—"}</strong><small>{active ? `Member ID #${member.id}` : member ? "Join to start growing" : "Membership status pending"}</small></div></article>
          <article className="spot"><div className="stat-icon gold"><Crown/></div><div><span>Crown threshold</span><strong>{data ? `${directs} / 6` : "—"}</strong><div className="mini-bar"><i style={{ width: `${Math.min(100, directs / 6 * 100)}%` }}/></div><small>Weekly settlement pending</small></div></article>
        </section>

        <section className="panel ticket-panel reveal spot" id="ticket">
          <div className="ticket-copy" id="my-membership">
            <span className="section-kicker">One-time membership</span>
            <h3>Where your $25 goes</h3>
            <p>Every ticket is split the same way, by the contract, the moment you join. Hover a slice to see its path.</p>
            <TestnetClaim data={data} busy={busy} submit={submit}/>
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
                <button className="primary" disabled={busy || (Boolean(account) && !data)}>{!account ? "Connect wallet" : busy ? "Please confirm…" : "Approve & join"}</button>
              </form>}
          </div>
          <TicketDonut/>
        </section>

        <div className="two-col" id="network">
          <section className="panel network-panel reveal spot">
            <div className="section-head">
              <div><span className="section-kicker">Growth engine</span><h3>{incomeMode === "working" ? "Working matrix" : "Non-working matrix"}</h3></div>
              {incomeMode === "working" && <button className="ghost" disabled={!referral} onClick={copyLink}><Copy size={15}/> Copy link</button>}
            </div>
            <div className="mode-switch" role="tablist" aria-label="Matrix type">
              <button role="tab" aria-selected={incomeMode === "working"} className={incomeMode === "working" ? "on" : ""} onClick={() => setIncomeMode("working")}><Users size={16}/> Working matrix<small>Grows with your referrals</small></button>
              <button role="tab" aria-selected={incomeMode === "non-working"} className={incomeMode === "non-working" ? "on" : ""} onClick={() => setIncomeMode("non-working")}><Network size={16}/> Non-working matrix<small>Separate community reserve</small></button>
              <i className={incomeMode === "working" ? "" : "right"} aria-hidden="true"/>
            </div>
            {incomeMode === "working" ? <div className="mode-body" key="working">
              <div className="referral-box"><Link2 size={17}/><span role="status">{referral || membershipStatus}</span></div>
              <WorkingProgress progress={data?.progress} busy={busy} submit={submit}/>
              <UnlockExplorer directs={directs} account={account}/>
            </div> : <NonWorkingMatrix key="non-working" progress={data?.nonWorkingProgress}/>}
          </section>

          <section className="panel rewards-panel reveal spot" id="rewards">
            <div className="section-head"><div><span className="section-kicker">Wallet</span><h3>Rewards center</h3></div><span className="verified"><Check size={13}/> On-chain</span></div>
            <div className="balance"><span>Net available to withdraw</span><strong>{data ? usd(formatUnits(data.withdrawal.net, 6)) : "—"}</strong><small>USDT</small></div>
            <button className="primary wide" disabled={!data?.claimable || busy} onClick={() => submit("withdraw")}>Withdraw rewards <ArrowUpRight size={17}/></button>
            <div className="reward-lines"><p><span>Gross rewards</span><b>{claimable}</b></p><p><span>Diamond allocation · 15%</span><b>{data ? usd(formatUnits(data.withdrawal.diamond, 6)) : "—"}</b></p><p><span>Development allocation · 5%</span><b>{data ? usd(formatUnits(data.withdrawal.development, 6)) : "—"}</b></p></div>
          </section>
        </div>

        <section id="matrix" className="model-section reveal">
          <div className="section-title"><div><span className="section-kicker">Transparent by design</span><h3>How it works</h3></div><p>Every membership follows the same public, deterministic distribution.</p></div>
          <ol className="flow">
            <li className="spot"><span className="step">01</span><div className="mini-icon"><Users/></div><h4>Invite & connect</h4><p>Share your link and grow without a referral cap.</p></li>
            <li className="spot"><span className="step">02</span><div className="mini-icon"><Grid2X2/></div><h4>Working Matrix placement</h4><p>Direct entries and spillover fill levels. The Non-Working Matrix uses a separate reserve.</p></li>
            <li className="spot"><span className="step">03</span><div className="mini-icon"><CircleDollarSign/></div><h4>Earn transparently</h4><p>Rewards accrue on-chain and stay available until claimed.</p></li>
          </ol>
        </section>

        <section id="pools" className="pools-section reveal">
          <div className="section-title" id="seven-fix-pools"><div id="optional-upgrade"><span className="section-kicker">Optional · one entry per pool</span><h3>Fixed pool journey</h3></div><p>Register first, then join Pool 1 for 15 USDT. Higher pools unlock in order.</p></div>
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
                {joined && <PoolMilestoneStatus id={pool.id} status={data?.poolStatus} busy={busy} submit={submit}/>}
                <button disabled={joined || !next || !active || !data?.poolStatus || busy} onClick={() => submit("pool", pool.id)}>{joined ? "Joined" : next ? `Join for ${price.toLocaleString()} USDT` : "Locked"}</button>
              </article>;
            })}</div>
          </div>
          <PoolWithdrawal status={data?.poolStatus} busy={busy} submit={submit}/>
          <a className="text-button" href="?view=details#ten-level-upgrade-income">View ten-level income rates <ArrowUpRight size={14}/></a>
          <p className="fine-print">{data?.poolError || (!poolsConfigured ? "Main contract is not configured for this preview. " : "")} Auto-upgrade follows the nine-entry milestone when that pool has enough upgrade funds.</p>
        </section>

        <section className="panel reveal spot" id="clubs">
          <div className="section-head"><div><span className="section-kicker">Club qualification</span><h3>Diamond clubs</h3></div>
            <a className="text-button" href="?view=details#diamond-club">View all clubs <ArrowUpRight size={14}/></a></div>
          <div className="reward-lines">
            <p><a href="?view=details#non-working-club">Non-Working Club · zero direct referrals</a><b><ClubStatus eligibility={data?.clubs?.nonWorkingClub}/></b></p>
            <p><a href="?view=details#assurance-club">Assurance Club · reach Level 15</a><b><ClubStatus eligibility={data?.clubs?.assuranceClub}/></b></p>
          </div>
          <a className="text-button" href="?view=details#weekly-club-payouts">Weekly club payouts <ArrowUpRight size={14}/></a>
        </section>

        <section className="trust-strip reveal">
          <div><ShieldCheck/><p><b>Upgradeable contract</b><span>The upgrade owner can change membership and pool rules.</span></p></div>
          <div><ExternalLink/><p><b>Fully verifiable</b><span>Balances and reward events are publicly auditable.</span></p></div>
          <div><Gem/><p><b>Stablecoin accounting</b><span>Simple 6-decimal USD-denominated payments.</span></p></div>
        </section>
        <footer><Logo/><p>Technology should serve people, not individuals.</p><span>© 2026 Digital Future</span></footer>
      </div>
    </main>
    {mobileNav && <div className="scrim" onClick={() => setMobileNav(false)}/>}
    {toast && <div className="toast" role="status"><Check size={16}/>{toast}</div>}
    <PoolUnlockPopup account={account} status={data?.poolStatus}/>
  </div>;
}

export default App;
