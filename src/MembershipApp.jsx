import { SignOut, useWalletSession } from "./WalletSession";
import React, { useEffect, useState } from "react";
import { BrowserProvider, Contract, formatUnits, getAddress, isAddress, ZeroAddress } from "ethers";
import { formatMemberId, membershipAbi, matrixReference, nonWorkingReference, poolIncomeReference, poolMilestones, poolReferencePrices } from "./membership.js";
import { TOKEN_ABI } from "./contract.js";
import "./membership.css";

// A clean server build has no private .env. Only use the public proxy on chain 97.
const chainId = import.meta.env.VITE_MEMBERSHIP_CHAIN_ID?.trim() || "97";
const address = import.meta.env.VITE_MEMBERSHIP_ADDRESS?.trim() ||
  (chainId === "97" ? "0x54671b7d9AEBD59170Cb95CB65C1D56F4567d311" : "");
const networkName = chainId === "97" ? "BSC Testnet" : `Chain ${chainId}`;
const historyUrl = import.meta.env.VITE_MEMBERSHIP_HISTORY_URL;
const sections = [
  "Dashboard", "My Membership", "Working Hybrid Matrix", "Non-Working Matrix",
  "Direct Income", "Double Direct", "Triple Level Income", "Working Matrix Income",
  "Non-Working Matrix Income", "Diamond Club", "Non-Working Club", "Assurance Club", "Crown Diamond Club", "Weekly Club Payouts", "Withdrawals",
  "Optional Upgrade", "Seven Fix Pools", "Ten-Level Upgrade Income", "Transaction History",
];
const slug = (name) => name.toLowerCase().replaceAll(" ", "-");
const amount = (value) => value == null ? "—" : `$${formatUnits(value, 6).replace(/\.0$/, "")}`;

async function providerForMembership() {
  if (!window.ethereum) throw new Error("Connect an EVM wallet to continue.");
  if (!isAddress(address ?? "") || !/^\d+$/.test(chainId ?? "")) {
    throw new Error("Membership contract and network are not configured for this preview.");
  }
  const provider = new BrowserProvider(window.ethereum);
  if ((await provider.getNetwork()).chainId !== BigInt(chainId)) {
    throw new Error(`Switch your wallet to ${networkName}.`);
  }
  return provider;
}

export async function membershipReader() {
  return new Contract(address, membershipAbi, await providerForMembership());
}

async function approvePayment(signer, tokenAddress, spender, price) {
  const token = new Contract(tokenAddress, TOKEN_ABI, signer);
  const wallet = await signer.getAddress();
  const [balance, allowance] = await Promise.all([token.balanceOf(wallet), token.allowance(wallet, spender)]);
  if (balance < price) {
    throw new Error(`You have ${formatUnits(balance, 6)} USDT. This payment requires ${formatUnits(price, 6)} USDT.`);
  }
  if (allowance >= price) return;
  if (allowance > 0n) await (await token.approve(spender, 0n)).wait();
  await (await token.approve(spender, price)).wait();
}

async function readWorkingProgress(contract, account, member, at) {
  let level;
  try {
    level = Number(await contract.workingLevel(account, at));
  } catch (error) {
    // Earlier local membership deployments lack the Working Matrix selector.
    if (error.code === "CALL_EXCEPTION" && error.data === "0x") return null;
    throw error;
  }

  const upgradeLevels = Array.from({ length: Math.max(0, Math.min(15, level + 1) - 1) }, (_, index) => index + 2);
  const [seats, sponsorId, earned, upgrades] = await Promise.all([
    level ? contract.workingSeats(account, level, at) : 0n,
    member.sponsor === ZeroAddress ? 0n : contract.members(member.sponsor, at).then((entry) => entry.id),
    contract.workingEarned(account, at),
    Promise.all(upgradeLevels.map(async (upgradeLevel) => {
      const entry = await contract.workingUpgrades(account, upgradeLevel, at);
      if (entry.funding === 0n || entry.placedUnder !== ZeroAddress) return null;
      const plan = await contract.workingPlan(upgradeLevel, at);
      return { level: upgradeLevel, funding: entry.funding, required: plan.entryAmount };
    })),
  ]);
  return { id: member.id, sponsorId, level, seats, earned, pending: upgrades.filter(Boolean), hasSponsor: member.sponsor !== ZeroAddress };
}

async function readNonWorkingProgress(contract, id, at) {
  let slot;
  let completedReserve;
  try {
    [slot, completedReserve] = await Promise.all([
      contract.nonWorkingSlotOne(id, at),
      contract.nonWorkingCompletedReserve(at),
    ]);
  } catch (error) {
    // Earlier local deployments only expose the Non-Working reserve.
    if (error.code === "CALL_EXCEPTION" && error.data === "0x") return null;
    throw error;
  }
  let current;
  try {
    current = await contract.nonWorkingProgress(id, at);
  } catch (error) {
    if (error.code !== "CALL_EXCEPTION" || error.data !== "0x") throw error;
  }
  return { id, slot, completedReserve, current };
}

async function readClubEligibility(contract, account, at) {
  try {
    return await contract.clubEligibility(account, at);
  } catch (error) {
    if (error.code === "CALL_EXCEPTION" && error.data === "0x") return null;
    throw error;
  }
}

async function readPoolIncome(contract, account, highest, at, isRoot) {
  let claimable;
  try {
    claimable = await contract.poolClaimable(account, at);
  } catch (error) {
    if (error.code === "CALL_EXCEPTION" && error.data === "0x") return null;
    throw error;
  }
  const [progress, withdrawal, levelEarned] = await Promise.all([
    Promise.all(Array.from({ length: highest }, (_, index) => contract.poolProgress(index + 1, account, at))),
    contract.previewWithdrawal(claimable, at),
    Promise.all(Array.from({ length: isRoot ? poolReferencePrices.length : highest }, (_, index) => contract.poolLevelEarned(account, index + 1, at)))
      .catch((error) => {
        if (error.code === "CALL_EXCEPTION" && error.data === "0x") return null;
        throw error;
      }),
  ]);
  return { claimable, progress, withdrawal, levelEarned };
}

async function testnetToken(contract, runner, overrides = {}) {
  if (chainId !== "97") throw new Error("Switch to BSC testnet to claim mock USDT.");
  return new Contract(await contract.paymentToken(overrides), [
    ...TOKEN_ABI,
    "function claimed(address) view returns (bool)",
    "function CLAIM_AMOUNT() view returns (uint256)",
    "function claim()",
  ], runner);
}

export function TestnetClaim({ payment, busy, submit }) {
  if (!payment) return null;
  const { claimed, balance, price, claimAmount } = payment;
  const units = (value) => formatUnits(value, 6).replace(/\.0$/, "");
  return <div className="mock-funds">
    <p role="status">Balance: <strong>{units(balance)} mock USDT</strong></p>
    {balance < price && <p>Registration requires {units(price)} mock USDT. {claimed
      ? "This wallet already used its one-time claim."
      : "Claim your test tokens first, then wait for confirmation."}</p>}
    {!claimed && <button type="button" className={balance < price ? "primary" : "ghost"}
      disabled={busy} onClick={() => submit("faucet")}>Mint {units(claimAmount)} mock USDT</button>}
  </div>;
}

export function useMembership() {
  const { account, connectWallet, signOut } = useWalletSession();
  const [sponsor, setSponsor] = useState(() => new URLSearchParams(location.search).get("ref") ?? "");
  const [data, setData] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [placements, setPlacements] = useState(null);
  const matrices = placements?.account === account ? placements : null;
  const [registration, setRegistration] = useState(null);
  const member = registration?.account === account ? registration.member : null;
  const active = Boolean(member?.id);
  const [funds, setFunds] = useState(null);
  const payment = funds?.account === account ? funds : null;
  const canJoin = member?.id === 0n && (chainId !== "97" || (payment && payment.balance >= payment.price));
  const referral = active ? `${location.origin}${location.pathname}?ref=${getAddress(account)}#ticket` : "";
  const membershipStatus = !address ? "Membership contract not configured."
    : !account ? "Connect a wallet to check your membership."
    : !member ? error || "Checking membership…"
    : !active ? "Register to create a referral link." : "";

  useEffect(() => {
    setRegistration(null);
    setPlacements(null);
    setFunds(null);
    setData(null);
    setError("");
    setNotice("");
  }, [account]);

  useEffect(() => {
    const ethereum = window.ethereum;
    const networkChanged = () => {
      setRegistration(null);
      setPlacements(null);
      setFunds(null);
      setError("");
      setData(null);
      setRevision((current) => current + 1);
    };
    ethereum?.on?.("chainChanged", networkChanged);
    return () => {
      ethereum?.removeListener?.("chainChanged", networkChanged);
    };
  }, []);

  useEffect(() => {
    if (!account || !address) return;
    let current = true;
    async function load() {
      let checked = false;
      try {
        const provider = await providerForMembership();
        const contract = new Contract(address, membershipAbi, provider);
        // Membership is permanent. Resolve it before requesting the ledger snapshot.
        const member = await contract.members(account);
        if (!current) return;
        checked = true;
        setRegistration({ account, member });
        setError("");
        if (chainId === "97") {
          const token = await testnetToken(contract, provider);
          const [claimed, balance, price, claimAmount] = await Promise.all([
            token.claimed(account), token.balanceOf(account), contract.JOIN_PRICE(),
            // The original testnet faucet pays 25 and has no amount getter.
            token.target.toLowerCase() === "0xa0b0ded25922991a853c3ea40760a5405aa70ccb"
              ? 25_000_000n : token.CLAIM_AMOUNT(),
          ]);
          if (!current) return;
          setFunds({ account, claimed, balance, claimAmount, price: member.id ? 0n : price });
        }
        const at = { blockTag: await provider.getBlockNumber() };
        // Matrix progress is independent of pool and reward reads.
        if (member.id) {
          const [working, nonWorking] = await Promise.allSettled([
            readWorkingProgress(contract, account, member, at),
            readNonWorkingProgress(contract, member.id, at),
          ]);
          if (!current) return;
          setPlacements({ account, working: working.value, nonWorking: nonWorking.value });
        }
        const [count, earned, claimable, team, crown, diamond, development] = await Promise.all([
          contract.memberCount(at), contract.directEarned(account, at),
          contract.claimable(account, at), contract.referralTeam(account, at), contract.crownReserve(at),
          contract.diamondReserve(at), contract.developmentReserve(at),
        ]);
        const [working, nonWorking, withdrawal, clubs] = await Promise.all([
          contract.matrixLedger(false, member.id, at), contract.matrixLedger(true, member.id, at),
          contract.previewWithdrawal(claimable, at),
          readClubEligibility(contract, account, at),
        ]);
        let poolStatus;
        let poolError;
        if (address) {
          try {
            const [highest, prices] = await Promise.all([
              contract.highestPool(account, at),
              Promise.all(poolReferencePrices.map((_, index) => contract.poolPrice(index + 1, at))),
            ]);
            poolStatus = { highest: Number(highest), prices, income: await readPoolIncome(contract, account, Number(highest), at, member.id === 1n) };
          } catch (failure) {
            poolError = failure.shortMessage ?? failure.message;
          }
        }
        if (current) {
          setData({ member, count, earned, claimable, team, crown, diamond, development, working, nonWorking, withdrawal, poolStatus, poolError,
            clubs,
          });
          setError("");
        }
      } catch (failure) {
        if (current) {
          if (!checked) setRegistration(null);
          setData(null);
          setError(failure.shortMessage ?? failure.message);
        }
      }
    }
    let refresh;
    async function poll() {
      await load();
      if (current) refresh = window.setTimeout(poll, 15000);
    }
    poll();
    return () => { current = false; window.clearTimeout(refresh); };
  }, [account, revision]);

  async function connect() {
    try {
      await connectWallet();
      setError("");
    } catch (failure) {
      setError(failure.shortMessage ?? failure.message);
    }
  }

  async function submit(action, poolId) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const provider = await providerForMembership();
      const signer = await provider.getSigner(account);
      const contract = new Contract(address, membershipAbi, signer);
      if (action === "faucet") {
        const token = await testnetToken(contract, signer);
        if (await token.claimed(account)) throw new Error("This wallet already used its one-time claim.");
        await (await token.claim()).wait();
        setFunds(null);
      } else if (action === "join") {
        if (!canJoin) throw new Error("Check your membership and mock USDT balance before registering.");
        const referrer = sponsor.trim();
        if (!isAddress(referrer) || referrer.toLowerCase() === account.toLowerCase()) {
          throw new Error("Enter an active sponsor wallet address.");
        }
        if (!(await contract.members(referrer)).id) throw new Error("This sponsor has no active membership.");
        const [tokenAddress, price] = await Promise.all([contract.paymentToken(), contract.JOIN_PRICE()]);
        await approvePayment(signer, tokenAddress, address, price);
        await (await contract.join(referrer)).wait();
      } else if (action === "pool") {
        if (poolId !== 1) throw new Error("Pools 2–7 upgrade automatically.");
        const [member, highest, price, tokenAddress] = await Promise.all([
          contract.members(account), contract.highestPool(account), contract.poolPrice(poolId), contract.paymentToken(),
        ]);
        if (!member.id || highest !== 0n || price !== 15_000000n) {
          throw new Error("Only registered members without a pool can join Pool 1 for 15 USDT.");
        }
        await approvePayment(signer, tokenAddress, address, price);
        await (await contract.joinPool(poolId)).wait();
      } else if (action === "working") {
        await (await contract.processWorkingUpgrade(account, poolId)).wait();
      } else if (action === "pool-upgrade" || action === "pool-withdraw") {
        const tx = action === "pool-upgrade" ? await contract.processPoolUpgrade(poolId) : await contract.withdrawPoolIncome();
        await tx.wait();
      } else {
        await (await contract.withdraw()).wait();
      }
      setRevision((current) => current + 1);
      const messages = {
        faucet: "Mock USDT minted.",
        join: "Membership activated.",
        pool: `Pool ${poolId} joined.`,
        "pool-upgrade": "Upgrade queue checked.",
        "pool-withdraw": "Pool income withdrawal confirmed.",
        working: "Placement search recorded. Check your updated status.",
        withdraw: "Withdrawal confirmed.",
      };
      setNotice(messages[action]);
    } catch (failure) {
      setError(failure.shortMessage ?? failure.message);
    } finally {
      setBusy(false);
    }
  }

  return { matrices, payment, canJoin, member, referral, membershipStatus, networkName, account, sponsor, setSponsor, data, error, notice, busy, active, connect, signOut, submit, revision,
    configured: Boolean(address), poolsConfigured: Boolean(address) };
}

function MatrixSeats({ id, level, seats, global = false }) {
  const capacity = Number(level) + 1;
  const count = Number(seats);
  const label = `${global ? "Slot" : "Level"} ${level}`;
  return <div className={global ? "matrix-seats global" : "matrix-seats"}>
    <div className="matrix-member">You · Member #{formatMemberId(id)}</div>
    <div className="matrix-count"><strong>{label}</strong><span>{count} / {capacity} places filled</span></div>
    <ol aria-label={`${label} places under you`} style={{ "--columns": Math.min(capacity, 4) }}>
      {Array.from({ length: capacity }, (_, i) => <li key={i} className={i < count ? "occupied" : ""}>
        <small>Seat {i + 1}</small>
        <strong>{i < count ? "Filled" : "Open"}</strong>
      </li>)}
    </ol>
  </div>;
}

export function WorkingProgress({ progress, busy, submit, summary = false }) {
  if (!progress?.level) return <p className="mode-intro">Working placements unavailable. Retrying automatically.</p>;
  const { id, sponsorId, level, seats, earned, pending, hasSponsor } = progress;
  return <>
    {!summary && <>
    <p className="mode-intro">{hasSponsor
      ? `Your registration filled a Level 1 seat under your sponsor, member #${formatMemberId(sponsorId)}.`
      : "You are the root member."} New direct and Working rewards pay 80% to your wallet automatically.</p>
    <MatrixSeats id={id} level={level} seats={seats}/>
    </>}
    <div className="reward-lines">
      {level > 1 && <p><span>Completed levels</span><b>{level === 15 && seats === 16n ? 15 : level - 1}</b></p>}
      <p><span>Gross Working income</span><b>{amount(earned)}</b></p>
      {pending.map((upgrade) => {
        if (upgrade.funding < upgrade.required) {
          return <p key={upgrade.level}><span>Level {upgrade.level} funding pending</span><b>{amount(upgrade.funding)} / {amount(upgrade.required)}</b></p>;
        }
        if (!hasSponsor) return <p key={upgrade.level}>Level {upgrade.level} entry held. The root has no upline.</p>;
        return <button key={upgrade.level} className="ghost" disabled={busy} onClick={() => submit("working", upgrade.level)}>Process Level {upgrade.level} entry</button>;
      })}
    </div>
  </>;
}

export function NonWorkingProgress({ progress, summary = false }) {
  if (!progress?.id) return <p className="mode-intro">Global placements unavailable. Retrying automatically.</p>;
  const { id, slot, completedReserve, current } = progress;
  return <>
    {!summary && <>
    <p className="mode-intro">{slot.placedUnder
      ? `Your registration filled a Slot 1 seat under member #${slot.placedUnder}.`
      : "You are the root member."} The global queue fills seats in order, regardless of sponsor.</p>
    <MatrixSeats global id={id} level={current?.activeSlot ?? 1n} seats={current?.filled ?? slot.seats}/>
    </>}
    <div className="reward-lines">
      <p><span>Global Slot 1 queue head</span><b>Member #{formatMemberId(slot.queueHead)}</b></p>
      {current?.activeSlot > 1n && <p><span>Completed slots</span><b>{Number(current.activeSlot) - (current.finished ? 0 : 1)}</b></p>}
      <p><span>Your Slot 1 turnover</span><b>{amount(slot.heldTurnover)}</b></p>
      {current ? <>
        {current.activeSlot > 1n && !current.finished && <p><span>Current slot queue head</span><b>{current.head ? `Member #${formatMemberId(current.head)}` : "—"}</b></p>}
        <p><span>Gross Non-Working income</span><b>{amount(current.earned)}</b></p>
        {current.blockedFunding > 0n && <p><span>Pending upgrade funding held</span><b>{amount(current.blockedFunding)}</b></p>}
      </> : slot.seats === 2n && <p>Slot 1 complete. This deployment supports Slot 1 placement.</p>}
      <p><span>Global completed-slot funds held</span><b>{amount(completedReserve)}</b></p>
    </div>
  </>;
}

export function ClubStatus({ eligibility }) {
  return eligibility == null ? "—" : eligibility ? "Qualified" : "Not qualified";
}

export const weeklyClubNames = ["Blue Diamond", "Royal Diamond", "Supreme Diamond", "Crown Diamond", "Non-Working Club", "Assurance Club"];
const CLUB_WEEK = 7 * 86400;
const CLUB_ANCHOR = 3 * 86400 + 6 * 3600 + 29 * 60;

export function latestClubClose(timestamp) {
  return CLUB_ANCHOR + Math.floor((timestamp - CLUB_ANCHOR) / CLUB_WEEK) * CLUB_WEEK;
}

export function WeeklyClubReport({ account, autoLoad = false, initialClose = "" }) {
  const [closeInput, setCloseInput] = useState(initialClose);
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!autoLoad || !account) return;
    const timer = setTimeout(() => load(), 0);
    return () => clearTimeout(timer);
  }, [account, autoLoad]);

  async function load(event) {
    event?.preventDefault();
    setLoading(true);
    setReport(null);
    setError("");
    try {
      const provider = await providerForMembership();
      const block = await provider.getBlock("latest");
      const latestClose = latestClubClose(block.timestamp);
      const close = closeInput ? Math.floor(new Date(`${closeInput}T11:59:00+05:30`).getTime() / 1000) : latestClose;
      const start = close - CLUB_WEEK;
      if (!Number.isSafeInteger(close) || start < 0 || close > block.timestamp || (close - CLUB_ANCHOR) % CLUB_WEEK !== 0) {
        throw new Error("Choose a Sunday that has already closed at 11:59 a.m. IST.");
      }
      const at = { blockTag: block.number };
      const membership = new Contract(address, membershipAbi, provider);
      const [current, membershipPayout, nextMembershipClose] = await Promise.all([
        membership.clubPeriod(account, start, close, at),
        membership.previewClubPayout(account, close, at),
        membership.nextClubClose(at),
      ]);
      let pools;
      let poolPayout;
      let nextPoolClose;
      if (address) {
        const contract = membership;
        [pools, poolPayout, nextPoolClose] = await Promise.all([
          contract.poolClubPeriod(start, close, at),
          contract.poolPreviewClubPayout(account, close, at),
          contract.poolNextClubClose(at),
        ]);
      }
      setReport({ start, close, current, pools, membershipPayout, poolPayout, nextMembershipClose, nextPoolClose, timestamp: block.timestamp });
    } catch (failure) {
      setError(failure.shortMessage ?? failure.message);
    } finally {
      setLoading(false);
    }
  }

  async function transact(scope, action) {
    setLoading(true);
    setError("");
    try {
      const provider = await providerForMembership();
      const signer = await provider.getSigner(account);
      const contract = new Contract(address, membershipAbi, signer);
      const settle = scope === "Pools" ? "poolSettleClubWeek" : "settleClubWeek";
      const claim = scope === "Pools" ? "poolClaimClubPayout" : "claimClubPayout";
      const tx = action === "settle" ? await contract[settle]() : await contract[claim](report.close);
      await tx.wait();
      await load();
    } catch (failure) {
      setError(failure.shortMessage ?? failure.message);
    } finally {
      setLoading(false);
    }
  }

  return <>
    <p>Weeks close every Sunday at 11:59 a.m. IST. Each club pays equal shares to members who qualified at the close. Unallocated funds carry forward.</p>
    {account ? <form onSubmit={load}>
      <label htmlFor="club-period-close">Closing Sunday (optional)</label>
      <input id="club-period-close" type="date" disabled={loading} value={closeInput} onChange={(event) => { setReport(null); setCloseInput(event.target.value); }}/>
      <button className="primary" disabled={loading}>{loading ? "Loading…" : closeInput ? "Load selected week" : "Load latest closed week"}</button>
    </form> : <p>Connect your wallet to review your eligibility at the selected close.</p>}
    {error && <p role="alert">{error}</p>}
    {report && <>
      <p>{new Date(report.start * 1000).toLocaleString()} → {new Date(report.close * 1000).toLocaleString()}</p>
      <div className="membership-table"><table>
        <thead><tr><th scope="col">Club</th><th scope="col">Eligible members</th><th scope="col">Your status</th><th scope="col">Period allocation</th></tr></thead>
        <tbody>{weeklyClubNames.map((name, index) => {
          const { current, pools } = report;
          const allocation = index === 3 ? current.crown : current.perWithdrawalClub + (pools?.perWithdrawalClub ?? 0n);
          return <tr key={name}><th scope="row">{name}</th><td>{current.counts[index].toString()}</td>
            <td><ClubStatus eligibility={(current.eligibility & (1n << BigInt(index))) !== 0n}/></td><td>{amount(allocation)}</td></tr>;
        })}</tbody>
      </table></div>
      {[["Membership", report.membershipPayout, report.nextMembershipClose], ["Pools", report.poolPayout, report.nextPoolClose]]
        .filter(([, payout]) => payout)
        .map(([scope, payout, nextClose]) => {
          const total = payout.diamond + payout.crown;
          return <div key={scope} className="reward-lines">
            <p><span>{scope} treasury</span><b>{payout.claimed ? "Claimed" : payout.settled ? amount(total) : "Week not settled"}</b></p>
            <p><span>Next settlement close</span><b>{new Date(Number(nextClose) * 1000).toLocaleString()}</b></p>
            <button className="ghost" disabled={loading || nextClose > BigInt(report.timestamp)} onClick={() => transact(scope, "settle")}>Settle next closed week</button>
            <button className="ghost" disabled={loading || !payout.settled || payout.claimed || total === 0n} onClick={() => transact(scope, "claim")}>Claim {scope.toLowerCase()} payout</button>
          </div>;
        })}
      <p>Matrix Assurance contributions tracked separately: {amount(report.current.workingAssurance + report.current.nonWorkingAssurance)}.</p>
      {!report.pools && <p>The report includes membership contributions. No main contract is configured for this report.</p>}
    </>}
  </>;
}

export function PoolMilestoneStatus({ id, status, busy, submit }) {
  const progress = status?.income?.progress[id - 1];
  const plan = poolMilestones[id - 1];
  return <div className="reward-lines">
    <p><span>Direct milestone · {plan.first} USDT</span><b>{progress ? `${progress.directs}/3` : "—"}</b></p>
    <p><span>Second-level milestone · {plan.second} USDT</span><b>{progress ? `${progress.secondLevel}/9` : "—"}</b></p>
    {status?.income?.levelEarned && <p><span>Ten-level income credited</span><b>{amount(status.income.levelEarned[id - 1])}</b></p>}
    {progress?.secondPaid && id < 7 && status.highest === id &&
      <button className="ghost" disabled={busy} onClick={() => submit("pool-upgrade", id)}>Check funded upgrade</button>}
  </div>;
}

export function PoolLevelStatus({ data }) {
  if (!data?.poolStatus) return null;
  if (data.member.id === 1n) return <p>As the root, you receive level income redirected from members with fewer than three direct registrations.</p>;
  const count = Number(data.team[0]);
  return <p className="pool-level-status">
    <strong>{count >= 3 ? "All 10 income levels unlocked" : `Level income locked · ${count}/3 direct memberships`}</strong>
    {count >= 3
      ? " — You qualify for future level payments in every pool you activate."
      : " — Three direct membership registrations unlock all 10 levels across all seven pools. Until then, payments go to the root permanently."}
  </p>;
}

export function PoolWithdrawal({ status, busy, submit }) {
  const income = status?.income;
  if (!income) return null;
  return <div className="reward-lines">
    <p><span>Pool income available (gross)</span><b>{amount(income.claimable)}</b></p>
    <p><span>Net after 20% deduction</span><b>{amount(income.withdrawal.net)}</b></p>
    <button className="ghost" disabled={busy || !income.claimable} onClick={() => submit("pool-withdraw")}>Withdraw pool income</button>
  </div>;
}

export function PoolUnlockPopup({ account, status }) {
  const [dismissed, setDismissed] = useState([]);
  const dialog = React.useRef(null);
  const keys = status?.income?.progress.map((progress, index) => progress.firstPaid
    ? `pool-unlock:${chainId}:${address}:${account}:${index + 1}`
    : null) ?? [];
  const next = keys.findIndex((key) => {
    if (!key || dismissed.includes(key)) return false;
    try { return !localStorage.getItem(key); } catch { return true; }
  });
  const popupKey = next < 0 ? null : keys[next];
  useEffect(() => {
    if (popupKey && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [popupKey]);

  function dismiss() {
    try { localStorage.setItem(popupKey, "seen"); } catch { /* Keep the in-memory dismissal. */ }
    setDismissed((previous) => [...previous, popupKey]);
  }

  if (!popupKey) return null;
  const id = next + 1;
  const plan = poolMilestones[next];
  return <dialog className="pool-unlock-dialog" ref={dialog} aria-labelledby="pool-unlock-title" onClose={dismiss}>
    <form method="dialog">
      <h2 id="pool-unlock-title">Pool {id} direct milestone reached</h2>
      <p>Three direct referrals joined this pool. {plan.first} USDT was credited. The other {plan.second.toLocaleString()} USDT is earned when all nine qualifying second-level entries are counted.</p>
      <button className="primary" autoFocus>Done</button>
    </form>
  </dialog>;
}

export default function MembershipApp() {
  const getSection = () => sections.find((name) => slug(name) === location.hash.slice(1)) ?? sections[0];
  const [section, setSection] = useState(getSection);
  const [history, setHistory] = useState(null);
  const [historyBefore, setHistoryBefore] = useState(null);
  const [nextHistoryBefore, setNextHistoryBefore] = useState(null);
  const [historyError, setHistoryError] = useState("");
  const { matrices, payment, canJoin, member, referral, membershipStatus, account, sponsor, setSponsor, data, error, notice, busy, active, connect, signOut, submit, revision } = useMembership();

  useEffect(() => {
    const navigate = () => setSection(getSection());
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);

  // Keep the current section visible in the nav (a sideways chip row on phones) without moving the page.
  useEffect(() => {
    const nav = document.querySelector(".membership-sidebar nav");
    const link = nav?.querySelector("[aria-current]");
    if (link) nav.scrollTo({ left: link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2, top: link.offsetTop - (nav.clientHeight - link.offsetHeight) / 2 });
  }, [section]);

  useEffect(() => { setHistoryBefore(null); }, [account]);

  useEffect(() => {
    if (!historyUrl || !account || section !== "Transaction History") return;
    const controller = new AbortController();
    setHistory(null);
    setHistoryError("");
    const url = new URL(historyUrl, location.origin);
    url.searchParams.set("wallet", account);
    if (historyBefore !== null) url.searchParams.set("before", String(historyBefore));
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("History service is unavailable.");
        return response.json();
      })
      .then(({ events, nextBefore }) => {
        setHistory(events);
        setNextHistoryBefore(nextBefore);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setHistoryError(failure.message);
      });
    return () => controller.abort();
  }, [account, section, revision, historyBefore]);

  function poolCards(firstPoolOnly) {
    const displayedPrices = firstPoolOnly ? poolReferencePrices.slice(0, 1) : poolReferencePrices;
    return <>
      <PoolLevelStatus data={data}/>
      <p>Pay 15 USDT once for Pool 1. Pools 2–7 use automatic upgrades. Each pool counts the first three direct entries and three entries per branch at level two. Completing those milestones credits income and queues the next funded upgrade.</p>
      {data && !active && <p><a href="#my-membership">Register with a sponsor before joining a pool →</a></p>}
      {data?.poolError && <p role="alert">{data.poolError}</p>}
      {!address && <p>The main contract has not been configured for this preview.</p>}
      <div className="membership-pools">{displayedPrices.map((referencePrice, index) => {
        const poolId = index + 1;
        const status = data?.poolStatus;
        const joined = status && status.highest >= poolId;

        const price = status ? formatUnits(status.prices[index], 6).replace(/\.0$/, "") : referencePrice;

        return <article key={poolId}><h2>Pool {poolId}</h2><p>{price} USDT</p>
          {joined && <PoolMilestoneStatus id={poolId} status={data?.poolStatus} busy={busy} submit={submit}/>}
          {poolId === 1 && !joined
            ? <button className="primary" disabled={!active || !status || busy || status.prices[0] !== 15_000000n} onClick={() => submit("pool", 1)}>Join for 15 USDT</button>
            : <p>{joined ? "Active" : "Automatic upgrade"}</p>}</article>;
      })}</div>
      <PoolWithdrawal status={data?.poolStatus} busy={busy} submit={submit}/>
      {firstPoolOnly && <p><a href="#seven-fix-pools">View all seven pools →</a></p>}
    </>;
  }

  function renderSection() {
    switch (section) {
      case "Dashboard":
        return <><p>View your membership, referral income and the two separate matrix ledgers.</p>
          <dl><dt>Registered IDs</dt><dd>{data?.count.toString() ?? "—"}</dd>
            <dt>Membership</dt><dd>{active ? `ID #${formatMemberId(member.id)}` : data ? "Available" : "—"}</dd>
            <dt>Gross available to withdraw</dt><dd>{amount(data?.claimable)}</dd></dl>
          <a href="#my-membership">Open membership →</a></>;
      case "My Membership":
        return <><p>One $25 payment. $10 Working Matrix · $9 Non-Working Matrix · $5 Direct · $1 Crown.</p>
          {active ? <dl><dt>Member ID</dt><dd>#{formatMemberId(member.id)}</dd>
            <dt>Sponsor</dt><dd>{member.sponsor === ZeroAddress ? "Genesis member" : member.sponsor}</dd>
            <dt>Referral link</dt><dd><a href={referral}>{referral}</a></dd>
            <dt>Optional upgrade</dt><dd><a href="#optional-upgrade">Go to Pool 1 · 15 USDT →</a></dd></dl>
            : !member ? <p>{membershipStatus}</p> : <form onSubmit={(event) => { event.preventDefault(); submit("join"); }}>
              <label htmlFor="membership-sponsor">Sponsor wallet</label>
              <input id="membership-sponsor" value={sponsor} onChange={(event) => setSponsor(event.target.value)} placeholder="0x…" required />
              <button className="primary" disabled={busy || !canJoin}>Approve & join for $25</button>
            </form>}</>;
      case "Working Hybrid Matrix":
        return <><p>Before deductions, every direct referral earns $5. The first and every referral after the second add $8 in Working income. The second funds your $10 Level 2 entry. Three Level 2 placements fund the $20 Level 3 upgrade.</p>
          {active && matrices && <WorkingProgress progress={matrices.working} busy={busy} submit={submit}/>}
          <dl><dt>Pending upgrade entries</dt><dd>{data?.working.pendingPlacements.toString() ?? "—"}</dd>
            <dt>Working reserve</dt><dd>{amount(data?.working.reserve)}</dd></dl></>;
      case "Non-Working Matrix": {
        const ledger = data?.nonWorking;
        return <><p>Paid registrations fill the oldest open Slot 1 place globally, regardless of sponsor. Each member completes Slot 1 after two entries.</p>
          {active && matrices && <NonWorkingProgress progress={matrices.nonWorking}/>}
          <dl><dt>Your funded allocation</dt><dd>{amount(ledger?.funded)}</dd>
            <dt>Contract reserve</dt><dd>{amount(ledger?.reserve)}</dd></dl></>;
      }
      case "Direct Income":
        return <><p>$5 gross per direct registration. You receive $4 automatically after deductions.</p><dl><dt>Direct members</dt><dd>{data?.team[0].toString() ?? "—"}</dd>
          <dt>Gross direct income</dt><dd>{amount(data?.earned)}</dd></dl></>;
      case "Double Direct":
        return <p>Payouts are pending approval of the $8 and $12 eligibility rules and funding source.</p>;
      case "Triple Level Income":
        return <><p>Three qualifying directs unlock the five listed rates. The turnover base and qualifying rules await approval.</p>
          <ul>{[10, 5, 2, 2, 1].map((rate, index) => <li key={index}>Level {index + 1} · {rate}%</li>)}</ul></>;
      case "Working Matrix Income":
        return <><p>New rewards pay 80% to your wallet automatically. The gross Level 1 row covers your first two referrals. The first and each referral from the third onward credit you $8, your sponsor $1 and uplines 2–5 $0.25 each. Missing shares stay in reserve. Only the second funds Level 2.</p>
          <p>From Level 2 onward, the contract sets aside the upgrade or assurance amount, then credits you 80% and your first two uplines 10% each.</p>
          {active && matrices && <WorkingProgress progress={matrices.working} busy={busy} submit={submit}/>}
          <div className="membership-table"><table><thead><tr>{["Slot", "Team", "ID amount", "Turnover", "Auto upgrade", "Income"].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{matrixReference.map((row, index) => <tr key={index}><th scope="row">{index + 1}</th>
              {row.map((value, column) => <td key={column}>{value.toLocaleString()}</td>)}</tr>)}</tbody></table></div></>;
      case "Non-Working Matrix Income":
        return <><p>Amounts per completed slot, in USDT. Slot 6 reserves 288 USDT for Slot 7. The combined 10% share is divided equally among uplines 2–5. Missing shares stay in reserve.</p>
          <div className="membership-table"><table><thead><tr>{["Slot", "Team", "Entry", "Turnover", "Upgrade or Assurance", "Member", "First level", "Levels 2–5 total", "Per upline 2–5"].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
            <tbody>{nonWorkingReference.map(({ slot, team, entry, turnover, retained, memberIncome, share }) =>
              <tr key={slot}><th scope="row">{slot}</th><td>{team}</td>
                {[entry, turnover, retained, memberIncome, share, share, share / 4].map((value, index) => <td key={index}>{value.toLocaleString()}</td>)}</tr>)}</tbody></table></div></>;
      case "Diamond Club":
        return <><p>Qualification uses registered referrals or matrix progress, depending on the club.</p>
          <a href="#weekly-club-payouts">Open weekly club payouts →</a>
          <dl><dt>Blue Diamond · 3 level-one IDs</dt><dd>{data?.team[0].toString() ?? "—"}</dd>
            <dt>Royal Diamond · 9 level-two IDs</dt><dd>{data?.team[1].toString() ?? "—"}</dd>
            <dt>Supreme Diamond · 27 level-three IDs</dt><dd>{data?.team[2].toString() ?? "—"}</dd>
            <dt><a href="#non-working-club">Non-Working Club · no direct referrals</a></dt><dd><ClubStatus eligibility={data?.clubs?.nonWorkingClub}/></dd>
            <dt><a href="#assurance-club">Assurance Club · reach Level 15</a></dt><dd><ClubStatus eligibility={data?.clubs?.assuranceClub}/></dd>
            <dt>Diamond withdrawal reserve</dt><dd>{amount(data?.diamond)}</dd></dl></>;
      case "Non-Working Club":
        return <><p>Paid members qualify while they have zero direct referrals. Qualification ends after their first direct referral registers.</p>
          <dl><dt>Your status</dt><dd><ClubStatus eligibility={data?.clubs?.nonWorkingClub}/></dd>
            <dt>Your direct referrals</dt><dd>{data?.team[0].toString() ?? "—"}</dd></dl></>;
      case "Assurance Club":
        return <><p>Reach Working Matrix Level 15 or Non-Working Matrix Slot 15 to qualify.</p>
          <dl><dt>Your status</dt><dd><ClubStatus eligibility={data?.clubs?.assuranceClub}/></dd>
            <dt>Working Matrix level</dt><dd>{matrices?.working?.level || "—"}</dd>
            <dt>Non-Working Matrix slot</dt><dd>{active ? matrices?.nonWorking?.current?.activeSlot.toString() ?? "—" : "—"}</dd></dl></>;
      case "Crown Diamond Club":
        return <dl><dt>Direct registrations toward the six-member threshold</dt><dd>{data?.team[0].toString() ?? "—"}</dd>
          <dt>Crown membership reserve</dt><dd>{amount(data?.crown)}</dd><dt>Weekly settlement</dt><dd><a href="#weekly-club-payouts">Sunday 11:59 a.m. IST</a></dd></dl>;
      case "Weekly Club Payouts": {
        const close = new URLSearchParams(location.search).get("close") || "";
        return <WeeklyClubReport key={account} account={account} initialClose={close} autoLoad={Boolean(close)}/>;
      }
      case "Withdrawals":
        return <><dl><dt>Gross available</dt><dd>{amount(data?.claimable)}</dd>
          <dt>Diamond allocation · 15%</dt><dd>{amount(data?.withdrawal.diamond)}</dd>
          <dt>Development allocation · 5%</dt><dd>{amount(data?.withdrawal.development)}</dd>
          <dt>Net withdrawal · 80%</dt><dd>{amount(data?.withdrawal.net)}</dd></dl>
          <button className="primary" disabled={busy || !data?.claimable} onClick={() => submit("withdraw")}>Withdraw available income</button></>;
      case "Transaction History":
        return <>{!historyUrl ? <p>Configure the history API to display recorded transactions.</p> :
          !account ? <p>Connect a wallet to load its transactions.</p> :
          historyError ? <p role="alert">{historyError}</p> :
          !history ? <p>Loading verified events…</p> :
          <>{history.length === 0 ? <p>No events found in this block range.</p> :
            <ul className="membership-events">{history.map((event) => <li key={`${event.transactionHash}:${event.logIndex}`}><strong>{event.name}</strong> · Block {event.blockNumber}<code>{event.transactionHash}</code></li>)}</ul>}
            {nextHistoryBefore !== null && <button className="primary" onClick={() => setHistoryBefore(nextHistoryBefore)}>View older blocks</button>}
            {historyBefore !== null && <button className="primary" onClick={() => setHistoryBefore(null)}>Back to latest</button>}</>}</>;
      case "Optional Upgrade":
        return poolCards(true);
      case "Seven Fix Pools":
        return poolCards(false);
      case "Ten-Level Upgrade Income":
        return <><PoolLevelStatus data={data}/>
          <p>Paid entries and funded auto-upgrades use the rates below. Only uplines active in the same pool count. Skipped uplines do not change anyone’s referral depth.</p>
          <dl><dt>Lifetime ten-level income credited</dt><dd>{amount(data?.poolStatus?.income?.levelEarned?.reduce((total, value) => total + value, 0n))}</dd></dl>
          <div className="membership-table"><table><thead><tr><th scope="col">Level</th>
            {poolReferencePrices.map((_, index) => <th scope="col" key={index}>Pool {index + 1}</th>)}</tr></thead>
            <tbody>{poolIncomeReference.map((row, index) => <tr key={index}><th scope="row">{index + 1}</th>
              {row.map((value, column) => <td key={column}>{value.toFixed(2)}</td>)}</tr>)}</tbody></table></div></>;
    }
  }

  return <div className="membership-shell">
    <aside className="membership-sidebar">
      <div className="membership-brand">
        <a className="logo" href="?view=app" aria-label="Back to the Digital Future app"><div className="logo-mark"><span/></div><div><b>Digital</b><strong>Future</strong></div></a>
        <a className="text-button membership-back" href="?view=app">← App</a>
      </div>
      <nav aria-label="Dashboard sections">{sections.map((name) => <a key={name} href={`#${slug(name)}`} aria-current={section === name ? "page" : undefined}>{name}</a>)}</nav>
    </aside>
    <div className="membership-main">
      <div className="membership-header"><span>{account ? `${account.slice(0, 6)}…${account.slice(-4)}` : "Web3 membership"}</span>
        {account ? <SignOut account={account} onClick={signOut} disabled={busy}/>
          : <button className="wallet-button" onClick={connect}>Connect wallet</button>}</div>
      {!address && <p className="membership-notice">Part A preview. Connect a configured local deployment to register or withdraw.</p>}
      {error && <p className="membership-notice" role="alert">{error}</p>}
      {notice && <p className="membership-notice" role="status">{notice}</p>}
      <TestnetClaim payment={payment} busy={busy} submit={submit}/>
      <section className="membership-panel"><h1>{section}</h1>{renderSection()}</section>
      <PoolUnlockPopup account={account} status={data?.poolStatus}/>
    </div>
  </div>;
}
