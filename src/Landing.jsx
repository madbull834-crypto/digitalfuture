import { SignOut, useWalletSession } from "./WalletSession";
import React, { useEffect, useState } from "react";
import {
  ArrowRight, ArrowUpRight, CircleDollarSign, Crown, ExternalLink, Gem, Grid2X2,
  Menu, Network, ShieldCheck, Users, Wallet, X
} from "lucide-react";
import NetworkCanvas from "./NetworkCanvas";
import "./landing.css";

export const APP_URL = "?view=app";

const split = [
  { amount: 10, label: "Working matrix", text: "Placed at your sponsor's Level 1 and filled by referrals and spillover.", color: "#4cff6a" },
  { amount: 9, label: "Non-working matrix", text: "Enters a global first-in, first-out queue. No referrals needed.", color: "#20cfb1" },
  { amount: 5, label: "Direct reward", text: "Credited to your sponsor the moment you join.", color: "#52a7ff" },
  { amount: 1, label: "Crown reserve", text: "Set aside for the weekly Crown club.", color: "#ffc44c" },
];

const steps = [
  { icon: Wallet, title: "Connect a wallet", text: "Use any EVM wallet on the supported network. Your wallet address becomes your permanent member ID." },
  { icon: Users, title: "Join with a sponsor", text: "Pay the one-time $25 ticket with your sponsor's link. The contract splits it four ways in the same transaction." },
  { icon: Grid2X2, title: "Grow through two matrices", text: "Referrals fill your working matrix. The non-working matrix fills from the global queue, whoever joins." },
  { icon: CircleDollarSign, title: "Withdraw on-chain", text: "Rewards accrue in the contract until you claim them. Every credit and withdrawal is a public event." },
];

const pools = [15, 25, 50, 100, 200, 500, 1000];

function Logo() {
  return <a className="logo" href="/" aria-label="Digital Future home"><div className="logo-mark"><span /></div><div><b>Digital</b><strong>Future</strong></div></a>;
}

export default function Landing() {
  const { account, signOut } = useWalletSession();
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const items = document.querySelectorAll(".lp-reveal");
    const io = new IntersectionObserver((entries) => entries.forEach((entry) => {
      if (entry.isIntersecting) { entry.target.classList.add("in"); io.unobserve(entry.target); }
    }), { threshold: 0.12 });
    items.forEach((item) => io.observe(item));
    return () => io.disconnect();
  }, []);

  const links = [["How it works", "#how"], ["The $25 ticket", "#ticket"], ["Pools & clubs", "#pools"], ["Transparency", "#trust"]];

  return <div className="lp">
    <div className="grain" aria-hidden="true"/>

    <header className="lp-top">
      <Logo/>
      <nav className={menu ? "lp-links open" : "lp-links"} aria-label="Sections">
        {links.map(([label, href]) => <a key={href} href={href} onClick={() => setMenu(false)}>{label}</a>)}
      </nav>
      <div className="lp-top-actions">
        {account && <SignOut account={account} onClick={() => { signOut(); setMenu(false); }}/>}
        <a className="primary lp-open" href={APP_URL}>Open app <ArrowRight size={16}/></a>
        <button className="icon-button lp-menu" aria-label={menu ? "Close menu" : "Open menu"} aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={20}/> : <Menu size={20}/>}</button>
      </div>
    </header>

    <main className="lp-main">
      <section className="lp-hero">
        <div className="lp-hero-copy">
          <div className="eyebrow"><span className="live-dot"/> Contract-powered community matrix</div>
          <h1>Your network.<br/><em>Your future.</em></h1>
          <p>Digital Future is a membership community where every payment, placement and reward is handled by a public smart contract. One $25 membership gives you access to seven optional pools.</p>
          <div className="lp-hero-actions">
            <a className="primary" href={APP_URL}>Open the app <ArrowRight size={18}/></a>
            <a className="text-button" href="#how">See how it works <ArrowUpRight size={16}/></a>
          </div>
          <dl className="hero-facts">
            <div><dt>$25</dt><dd>one-time entry</dd></div>
            <div><dt>2</dt><dd>matrices</dd></div>
            <div><dt>7</dt><dd>optional pools</dd></div>
            <div><dt>1</dt><dd>main contract</dd></div>
          </dl>
        </div>
        <div className="lp-hero-visual hero-visual">
          <NetworkCanvas/>
          <p className="visual-hint">Hover a ring to see the plan’s reference rate</p>
        </div>
      </section>

      <section className="lp-section lp-reveal" id="how">
        <div className="lp-head"><span className="section-kicker">How it works</span><h2>Four steps, all on-chain</h2></div>
        <ol className="lp-steps">
          {steps.map(({ icon: Icon, title, text }, i) => <li key={title}>
            <span className="lp-step-no">{String(i + 1).padStart(2, "0")}</span>
            <div className="mini-icon"><Icon/></div>
            <h3>{title}</h3>
            <p>{text}</p>
          </li>)}
        </ol>
      </section>

      <section className="lp-section lp-ticket lp-reveal" id="ticket">
        <div className="lp-head">
          <span className="section-kicker">One-time membership</span>
          <h2>Where the $25 goes</h2>
          <p>The contract splits every ticket the same way, in the same transaction you join with.</p>
        </div>
        <div className="lp-split">
          <div className="lp-bar" role="img" aria-label="$10 working matrix, $9 non-working matrix, $5 direct reward, $1 crown reserve">
            {split.map((s) => <i key={s.label} style={{ flexGrow: s.amount, background: s.color }}/>)}
          </div>
          <ul>
            {split.map((s) => <li key={s.label}>
              <b style={{ color: s.color }}>${s.amount}</b>
              <div><strong>{s.label}</strong><p>{s.text}</p></div>
            </li>)}
          </ul>
        </div>
      </section>

      <section className="lp-section lp-reveal" id="pools">
        <div className="lp-head"><span className="section-kicker">Optional</span><h2>Seven fixed pools and weekly clubs</h2>
          <p>After registering, you can choose to enter Pool 1. Each pool unlocks the next in order, and you can stop at any point.</p></div>
        <div className="lp-pools">
          {pools.map((price, i) => <div key={price}><span>Pool {i + 1}</span><b>{price.toLocaleString()} USDT</b></div>)}
        </div>
        <div className="lp-clubs">
          <div><Crown size={20}/><p><b>Weekly clubs</b><span>Non-Working, Blue, Royal, Supreme, Assurance and Crown clubs settle every Sunday from a share of gross withdrawals.</span></p></div>
          <div><Network size={20}/><p><b>Five referral depths</b><span>Your referral tree is counted at five levels to track club and threshold eligibility.</span></p></div>
        </div>
      </section>

      <section className="lp-section lp-reveal" id="trust">
        <div className="lp-head"><span className="section-kicker">Transparency</span><h2>Rules you can read</h2></div>
        <div className="trust-strip">
          <div><ShieldCheck/><p><b>Upgradeable contract</b><span>The upgrade owner can change membership and pool rules.</span></p></div>
          <div><ExternalLink/><p><b>Fully verifiable</b><span>Balances and reward events are publicly auditable.</span></p></div>
          <div><Gem/><p><b>Stablecoin accounting</b><span>USD-denominated payments with 6-decimal precision.</span></p></div>
        </div>
        <p className="lp-risk">Rewards depend on other people joining and are not guaranteed. The contracts have had an implementation review but no independent security audit yet. Only take part with funds you can afford to lose.</p>
      </section>

      <section className="lp-cta lp-reveal">
        <h2>Ready to look inside?</h2>
        <p>The app shows the live contract, your membership status and the full reference tables. You can explore it before connecting a wallet.</p>
        <a className="primary" href={APP_URL}>Open the app <ArrowRight size={18}/></a>
      </section>

      <footer className="lp-footer"><Logo/><p>Technology should serve people, not individuals.</p><span>© 2026 Digital Future</span></footer>
    </main>
  </div>;
}
