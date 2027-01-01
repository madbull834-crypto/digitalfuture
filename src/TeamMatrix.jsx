import React, { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { membershipReader } from "./MembershipApp";
import { readTeam } from "./team";
import { formatMemberId } from "./membership";

export function useReferralTeam({ account, memberId, count }) {
  const cache = useRef(null);
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (count == null || cache.current?.through === count) return;
    let cancelled = false;
    setError("");
    membershipReader().then(contract => readTeam(contract, account, memberId, count, cache.current, () => cancelled)).then(result => {
      if (cancelled) return;
      cache.current = result;
      setRows([...result.team.values()].filter(row => row.level).sort((a, b) => a.level - b.level));
    }).catch(failure => {
      if (!cancelled) setError(failure.shortMessage || failure.message);
    });
    return () => { cancelled = true; };
  }, [account, memberId, count, retry]);

  return { rows, error, retry: () => setRetry(value => value + 1) };
}

export default function TeamMatrix(props) {
  const { rows, error, retry } = useReferralTeam(props);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState(0);
  const [page, setPage] = useState(0);
  if (error) return <div role="alert"><p className="mode-intro">{error}</p>
    <button className="ghost" onClick={retry}>Retry team lookup</button></div>;
  if (!rows) return <p role="status" className="mode-intro">Reading your referral team…</p>;
  if (!rows.length) return <p className="mode-intro">No referrals yet. Share your link from <a href="#network">My network</a> to invite your first member.</p>;

  const totals = new Map();
  for (const row of rows) totals.set(row.level, (totals.get(row.level) || 0) + 1);
  const term = query.trim().toLowerCase().replace(/^#/, "");
  const byId = /^\d+$/.test(term);
  const filtered = rows.filter(row => (!level || row.level === level) &&
    (byId ? BigInt(row.id) === BigInt(term) : row.wallet.toLowerCase().includes(term)));
  const start = page * 20;
  return <>
    <div className="team-stats">
      <div>All members<strong>{rows.length}</strong></div>
      <div>Direct referrals<strong>{totals.get(1)}</strong></div>
      <div>Indirect referrals<strong>{rows.length - totals.get(1)}</strong></div>
      <div>Team levels<strong>{totals.size}</strong></div>
    </div>
    <div className="team-tools">
      <label><Search size={16}/><input type="search" placeholder="6-digit member ID or wallet address" aria-label="Find a team member" value={query}
        onChange={e => { setQuery(e.target.value); setPage(0); }}/></label>
      <select aria-label="Referral level" value={level} onChange={e => { setLevel(Number(e.target.value)); setPage(0); }}>
        <option value={0}>All levels</option>
        {[...totals].map(([depth, total]) => <option key={depth} value={depth}>Level {depth} ({total})</option>)}
      </select>
    </div>
    <div className="team-list">
      <table aria-label="Your referral team">
        <thead><tr><th>Member</th><th>Level</th><th>Sponsor</th><th>Wallet</th><th>Joined</th></tr></thead>
        <tbody>{filtered.slice(start, start + 20).map(row => <tr key={String(row.id)}>
          <td>#{formatMemberId(row.id)}</td><td>{row.level === 1 ? "1 · Direct" : row.level}</td>
          <td>{row.level === 1 ? "You" : "#" + formatMemberId(row.sponsorId)}</td>
          <td><code>{row.wallet}</code></td>
          <td>{new Date(Number(row.joinedAt) * 1000).toLocaleDateString()}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {!filtered.length && <p className="mode-intro">No team members match your filters.</p>}
    {filtered.length > 20 && <div className="team-tools">
      <button className="ghost" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button>
      <span>{start + 1}–{Math.min(start + 20, filtered.length)} of {filtered.length}</span>
      <button className="ghost" disabled={start + 20 >= filtered.length} onClick={() => setPage(page + 1)}>Next</button>
    </div>}
  </>;
}
