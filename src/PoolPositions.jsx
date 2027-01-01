import React, { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Lock, LockOpen } from "lucide-react";
import { useReferralTeam } from "./TeamMatrix";
import { membershipReader, PoolMilestoneStatus } from "./MembershipApp";
import { formatMemberId, poolReferencePrices } from "./membership";
import { readPoolBranches } from "./team";
import "./matrix.css";
import "./poolPositions.css";

function Position({ member, label, preview }) {
  return <div className={`pool-node ${member ? "filled" : "available"}`} title={member?.wallet}>
    <i>{member ? <Check size={14}/> : label}</i>
    <b>{member ? "Filled" : preview ? "Position" : "Open"}</b>
    {member && <small>#{formatMemberId(member.id)}</small>}
  </div>;
}

function Branches({ account, data, poolId, directs, second, preview }) {
  const { rows, error, retry } = useReferralTeam({
    account, memberId: data?.member.id, count: directs ? data?.count : undefined,
  });
  const [branches, setBranches] = useState(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!rows || !directs) return;
    let cancelled = false;
    setFailed(false);
    setBranches(null);
    membershipReader().then(contract => readPoolBranches(contract, rows, poolId, directs, second, () => cancelled))
      .then(result => { if (!cancelled) setBranches(result); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [rows, poolId, directs, second, revision]);

  if (directs && !branches) return error || failed
    ? <button className="ghost" onClick={error ? retry : () => setRevision(revision + 1)}>Retry member positions</button>
    : <p role="status">Loading pool members…</p>;
  return <div className="fixed-branches">
    {["A", "B", "C"].map((label, i) => {
      const member = branches?.[i];
      return <div key={label} className="fixed-branch">
        <Position label={label} member={member} preview={preview}/>
        <div className="fixed-children">
          {[1, 2, 3].map(n => <Position key={n} label={label + n} member={member?.children[n - 1]} preview={preview}/>)}
        </div>
      </div>;
    })}
  </div>;
}

export default function PoolPositions({ account, data, busy, submit }) {
  const status = data?.poolStatus;
  const highest = status?.highest ?? 0;
  const [selected, select] = useState(null);
  const id = selected ?? (highest || 1);
  const progress = status?.income?.progress[id - 1];
  const directs = Number(progress?.directs ?? 0);
  const second = Number(progress?.secondLevel ?? 0);
  const state = id > highest ? (id === 1 ? "Entry preview" : "Locked")
    : id < highest ? "Completed" : !progress ? "Loading progress"
    : !progress.secondPaid ? "Current" : id === 7 ? "Completed" : "Upgrade queued";
  return <div className="pool-matrix-view working fixed-positions">
    <div className="pool-matrix-focus">
      <div className="pool-arch-head"><small>FIXED POOL POSITIONS</small>
        <h4>{highest ? `Current pool · ${highest} of 7` : "Pool 1 preview"}</h4></div>
      <div className="pool-level-picker" role="group" aria-label="Fixed pool levels">
        {poolReferencePrices.map((_, index) => {
          const n = index + 1;
          const Icon = n < highest || status?.income?.progress[index]?.secondPaid ? Check : n === highest || n === 1 ? LockOpen : Lock;
          return <button key={n} aria-pressed={id === n} className={`${n === highest ? "current" : n < highest ? "reached" : ""} ${id === n ? "active" : ""}`} onClick={() => select(n)}>
            <Icon size={12}/>Pool {n}
          </button>;
        })}
      </div>
      <div className="pool-position-card">
        <span className="pool-avatar">M</span>
        <div><small>YOUR POOL POSITION</small><b title={account}>{data?.member.id ? `Member #${formatMemberId(data.member.id)}` : "Preview"}</b></div>
        <div className="pool-level-stepper">
          <button aria-label="Previous pool" disabled={id === 1} onClick={() => select(id - 1)}><ChevronLeft size={15}/></button>
          <strong>Pool {id}</strong>
          <button aria-label="Next pool" disabled={id === 7} onClick={() => select(id + 1)}><ChevronRight size={15}/></button>
        </div>
      </div>
      <div className="pool-connector"/>
      <div className="pool-completion" aria-live="polite">
        <span>{progress ? `Directs ${directs}/3 · Second level ${second}/9` : "3 directs · 9 second-level positions"}</span>
        <b>{progress && `${directs + second}/12 filled · `}{state}</b>
      </div>
      <div className="pool-focus-progress"><i style={{ width: `${(directs + second) / 12 * 100}%` }}/></div>
      <Branches key={`${id}-${directs}-${second}`} account={account} data={data} poolId={id} directs={directs} second={second} preview={!progress}/>
      <p>{progress?.secondPaid
        ? id === 7 ? "All seven pools complete." : id < highest ? `Pool ${id + 1} is active.` : `Pool ${id + 1} is queued. Activation depends on queue order and available upgrade funds.`
        : id > highest && id > 1 ? `Complete Pool ${id - 1} to enter the automatic upgrade queue.`
        : "Each of your three qualifying direct members can fill up to three second-level positions."}</p>
      {progress && <div className="matrix-summary"><PoolMilestoneStatus id={id} status={status} busy={busy} submit={submit}/></div>}
    </div>
  </div>;
}
