import React, { useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Lock, LockOpen } from "lucide-react";
import { WorkingProgress, NonWorkingProgress } from "./MembershipApp";
import { formatMemberId, matrixReference, nonWorkingReference } from "./membership";
import { useReferralTeam } from "./TeamMatrix";
import "./matrix.css";

const plans = {
  working: matrixReference.map(([team, entry, turnover, upgrade, income], i) => ({
    team, entry, turnover, retained: i === 14 ? entry * 2 : upgrade, income,
  })),
  nonworking: nonWorkingReference.map(row => ({ ...row, income: row.memberIncome })),
};
const labels = { reached: "Complete", unlocked: "Unlocked", locked: "Locked", preview: "Preview" };
const short = wallet => wallet.slice(0, 6) + "…" + wallet.slice(-4);
const money = value => value.toLocaleString("en-US", { maximumFractionDigits: 3 });

export default function MatrixExplorer({ account, memberId, count, matrices, directCount, busy, submit }) {
  const diagram = useRef(null);
  const [kind, setKind] = useState("working");
  const working = kind === "working";
  const name = working ? "Working" : "Non-Working";
  const progress = matrices?.[working ? "working" : "nonWorking"];
  const slot = matrices?.nonWorking;
  const slotLevel = Number(slot?.current?.activeSlot ?? (slot ? 1 : 0));
  const current = working ? matrices?.working?.level || 0 : slotLevel;
  const occupied = Number(working ? progress?.seats : slot?.current?.filled ?? slot?.slot?.seats);
  const [selection, setSelection] = useState({});
  const level = selection[kind] ?? (current || 1);
  const select = next => setSelection(prev => ({ ...prev, [kind]: next }));
  const plan = plans[kind];
  const row = plan[level - 1];
  const first = working && level === 1;
  const { rows, error, retry } = useReferralTeam({ account, memberId, count: first ? count : undefined });
  const directs = first ? rows?.filter(member => member.level === 1) : null;
  const filled = !current ? 0 : first ? Number(directCount ?? directs?.length ?? (current > 1 ? 2 : occupied))
    : level < current ? row.team : level === current ? occupied : 0;
  const complete = Math.min(filled, row.team);
  const state = n => !current ? "preview" : n < current || (n === current && occupied >= plan[n - 1].team)
    ? "reached" : n === current ? "unlocked" : "locked";
  const positions = Math.max(row.team, filled);
  const stateText = labels[state(level)];

  return <>
    <div className="matrix-switch" role="group" aria-label="Matrix type">
      <button aria-pressed={working} onClick={() => setKind("working")}>
        <b>Working Matrix</b><span>{matrices?.working ? `Level ${matrices.working.level} / 15` : "Referral placements"}</span>
      </button>
      <button aria-pressed={!working} onClick={() => setKind("nonworking")}>
        <b>Non-Working</b><span>{slotLevel ? `Level ${slotLevel} / 15` : "Global queue"}</span>
      </button>
    </div>
    <div className={`pool-matrix-view ${kind}`}>
      <section ref={diagram} className="pool-matrix-focus">
        <div className="pool-arch-head"><small>{name.toUpperCase()} MATRIX</small><h4>Position Architecture</h4></div>
        <div className="pool-level-picker" role="group" aria-label={`${name} levels`}>
          {plan.map((_, i) => {
            const n = i + 1;
            const status = state(n);
            const Icon = status === "reached" ? Check : status === "unlocked" ? LockOpen : Lock;
            return <button key={n} aria-pressed={level === n} title={labels[status]}
              className={status + (level === n ? " active" : "")} onClick={() => select(n)}>
              {current > 0 && <Icon size={11}/>}L{n}
            </button>;
          })}
        </div>
        <div className="pool-position-card">
          <span className="pool-avatar">M</span>
          <div><small>YOUR MATRIX POSITION</small><b title={account}>{account ? short(account) : "Connect wallet"}</b></div>
          <div className="pool-level-stepper">
            <button aria-label="Previous level" disabled={level === 1} onClick={() => select(level - 1)}><ChevronLeft size={15}/></button>
            <strong>Level {level}</strong>
            <button aria-label="Next level" disabled={level === 15} onClick={() => select(level + 1)}><ChevronRight size={15}/></button>
          </div>
        </div>
        <div className="pool-connector"/>
        <div className="pool-completion"><span>Completion positions</span>
          <b aria-live="polite">{current ? `${complete}/${row.team} filled` : `${row.team} positions`} · {stateText}</b>
        </div>
        <div className={`pool-tree${positions > 8 ? " dense" : ""}`} style={{ "--cols": Math.min(positions, 8), "--mobile-cols": positions === 3 ? 3 : 2 }}>
          {Array.from({ length: positions }, (_, i) => {
            const holder = directs?.[i];
            const taken = i < filled;
            return <div key={i} className={`pool-node ${taken ? "filled" : "available"}`} title={holder?.wallet}>
              <i>{taken ? <Check size={14}/> : i + 1}</i>
              <b>{taken ? "FILLED" : !current ? "POSITION" : level > current ? "LOCKED" : "OPEN"}</b>
              <small>{holder ? short(holder.wallet) : `Position ${i + 1}`}</small>
              {holder && <em>Direct #{formatMemberId(holder.id)}</em>}
            </div>;
          })}
        </div>
        {first && error && <button className="ghost" onClick={retry}>Retry direct member lookup</button>}
        <div className="pool-level-copy">
          <b>{first && current ? `${filled} direct referrals · Level 1 completes with your second direct` :
            `${row.team} positions · ${money(row.entry)} USDT per position`}</b>
          <span>{state(level) === "locked" ? `Complete Level ${level - 1} to unlock this level`
            : working ? "Referral placements" : "Global placement queue"}</span>
        </div>
        <div className="pool-focus-progress"><i style={{ width: `${100 * complete / row.team}%` }}/></div>
        <p>{first ? "Your first direct and every direct from the third onward earn you 8 USDT gross in Working income. Only the second funds the 10 USDT Level 2 upgrade."
          : `${working ? "Qualifying upgrades from your network fill these positions." : "The global queue fills these positions in order, regardless of sponsor."} Once all ${row.team} fill, ${money(row.retained)} USDT funds ${level === 15 ? "Assurance" : "Level " + (level + 1)} and your gross income is ${money(row.income)} USDT.`}</p>
        {Boolean(memberId) && <div className="matrix-summary">
          {working ? <WorkingProgress summary progress={progress} busy={busy} submit={submit}/>
            : <NonWorkingProgress summary progress={progress}/>}
        </div>}
      </section>
      <section className="pool-economics">
        <div className="pool-economics-head">
          <div><small>LEVEL INCOME · USDT</small><h4>{name} Matrix</h4></div>
          <div className="pool-selected-summary"><span>Selected Level {level}</span><b>{row.team} positions required</b></div>
        </div>
        <div className="pool-table-wrap">
          <table className="pool-table" aria-label={`${name} level income`}>
            <thead><tr>{["Level", "Team", "ID amount", "Turnover", "Auto upgrade", "Income", "Upline", "Status"].map(label => <th key={label}>{label}</th>)}</tr></thead>
            <tbody>{plan.map(({ team, entry, turnover, retained, income }, index) => {
              const n = index + 1;
              const status = state(n);
              return <tr key={n} className={status + (n === level ? " selected" : "")} onClick={() => {
                select(n);
                diagram.current?.scrollIntoView({ block: "start" });
                diagram.current?.querySelectorAll(".pool-level-picker button")[index]?.focus({ preventScroll: true });
              }}>
                <td><button aria-pressed={level === n}>Level {n}</button></td><td>{team}</td>
                <td>{money(entry)}</td><td>{money(turnover)}</td><td>{money(retained)}{n === 15 && " · Assurance"}</td>
                <td className="income">{money(income)}</td><td>{money(turnover - retained - income)}</td>
                <td><span className="pool-status">{labels[status]}</span></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <p className="tree-disclaimer">Income is gross before deductions. {working
          ? "Level 1 shows the first two referrals. The upline amount goes to the first five uplines at Level 1 and the first two at higher levels."
          : "The first upline receives half of the upline amount. Uplines 2–5 share the other half."} Missing shares remain in reserve.</p>
      </section>
    </div>
  </>;
}
