# Digital Future

The site opens on a landing page at `/`. **Open the app** goes to the dashboard at `?view=app`, and referral links (`/?ref=0x…`) open the dashboard directly. The dashboard uses the original visual design with the combined membership and pool proxy. The Digital Future details page at `?view=details` shows the extended ledger, reference tables, and transaction history. The earlier prototype contract in `contracts/DigitalFuture.sol` has a different ABI and distribution rules.

## Local preview

```sh
npm install
npm test
npm run build
npm run dev
```

A clean frontend build defaults to the public BSC testnet proxy on chain 97. Custom networks require an explicit proxy address. Rebuild and publish `dist/` after changing Vite variables. For a mock-only integration environment, start `npx hardhat node` in another terminal and run:

```sh
npx hardhat run scripts/deploy-membership-local.cjs --network localhost
```

Set `VITE_MEMBERSHIP_ADDRESS` to the printed membership proxy address, and set `VITE_MEMBERSHIP_CHAIN_ID=31337` in `.env`. Restart Vite. Connect a local wallet to the Hardhat RPC, use the printed sponsor, and register with the funded test account. Open **Fixed pools** at `/?view=app#pools` to join Pool 1 for 15 mock USDT after registration.

## Fixed pools

The [fixed pool upgrade](https://testnet.bscscan.com/tx/0x0146daf7c28b0cb9389637b3177e77c64ec01550b7ba0d4a9add4d967f8916ec) activated implementation `0xAcF241b7aA87A9F3645Bf054403458b77bBe6D73` at block 151828559. The only paid entry is Pool 1. Pools 2–7 activate in sequence through the upgrade queue. Each pool counts three qualifying directs and three second-level entries per branch. After nine second-level entries, activation depends on queue order and available upgrade funds. Checking a pending upgrade can cost network gas and requires no USDT approval.

Compilation generates the full ABI in `artifacts/contracts/DigitalFutureMain.sol/DigitalFutureMain.json`. The UI and API share the human-readable ABI in `src/membership.js`.

## Automatic wallet payments

The [automatic payment upgrade](https://testnet.bscscan.com/tx/0xf69a5870777a09eb75360f46d5c47a121a65d8c33ebfff7e05a75a5da462e7de) activated implementation `0xfE7C85c26bA8DBfF6A961Ec5E510345e4C1199a4` at BSC testnet block 151827647. New direct and Working rewards transfer 80% to each recipient in the transaction that earns the reward. The contract allocates 15% to Diamond and 5% to development. A failed transfer reverts the whole transaction.

DirectCredited and WorkingReward show gross amounts. Withdrawn records each payout, including automatic ones. A sponsor earning 13 USDT gross receives two transfers of 4 and 6.40 USDT. Earlier balances and Non-Working income remain withdrawable. Pool and club claims are unchanged.

## Working Matrix referral credits

Every registration credits the sponsor 5 USDT in direct income. In the updated implementation, the first referral and every referral from the third onward also credit 8 USDT in Working income, 1 to the sponsor’s immediate upline and 0.25 each to uplines 2–5. Missing shares remain in reserve. Only the second direct funds the 10 USDT Level 2 entry. Placement still requires processing the queued upgrade. Three Level 2 placements collect 30 USDT, fund Level 3 with 20 and credit 8 to the member and 1 each to the first two uplines.

The [BSC testnet upgrade](https://testnet.bscscan.com/tx/0x2ec51db6a4377505f42cd95132d0e893adeed680e33760a68d61996f97ccf1dc) activated implementation `0xdfD3cB0a9B220310E7115de8A9d7968DFe419a64` at block 151827045. A sponsor with one unpaid legacy seat receives the first seat’s Working credits when the second referral joins. Historical excess reserves stay untouched. Use WorkingReward events for individual credits.

## BSC testnet and upgrades

On BSC testnet (chain 97) the [fresh deployment](https://testnet.bscscan.com/tx/0x5248275aa0e5b176e8dbd3a3962ceafe56ad8a079141923a06d3b490ee7a340e) starts at block 151847877.

- Membership and pool proxy (`VITE_MEMBERSHIP_ADDRESS`) `0x54671b7d9AEBD59170Cb95CB65C1D56F4567d311`
- Initial implementation `0x3b3292c3D966F7364CaB77044f8d20af4Af47A29`
- TestnetUSDT `0x6cdD85d1f4A972504f330C55CE83F0f861D970aC` pays 100 mock USDT once per wallet.
- Genesis sponsor and initial owner `0x6c27e207B39dAe9B19D5Df1e172a062e1c76a9Aa`

The previous deployment and upgrade transactions above belong to proxy `0x8e7e3AEcEaB6179D8eA76fb4D727050E19A38db9` from block 151335960 and token `0xa0b0ded25922991a853C3ea40760A5405aA70CCB`. Its balances and memberships remain separate.

To create another independent deployment, run `npx hardhat run scripts/deploy-fresh-testnet.cjs --network bscTestnet`. This spends test BNB and deploys a new token, implementation and proxy. Update the local and server settings with the printed addresses and block after verification.

Use Node 22 and retain `.openzeppelin/bsc-testnet.json` with the source. The genesis wallet initially owns upgrades. Ownership transfers require acceptance by the new owner and leave the root sponsor unchanged. An upgrade can change every rule and affect balances. Review code and storage changes before signing.

- For a new test deployment only, set `DEPLOYER_PRIVATE_KEY` locally and optionally set `TESTNET_USDT_ADDRESS` to reuse a mock token. Run `npm run deploy:testnet` with an empty main address. The script initializes the proxy during deployment.
- For future upgrades, keep the deployed storage layout intact, including inherited state. Append fields to DigitalFutureMain. Run `npm test` and `npm run validate:testnet` before upgrading. Use OpenZeppelin Hardhat Upgrades with the existing proxy and kind `uups`. The validation command sends no transactions. Keep the proxy address unchanged.

## Transaction history

Run `node backend/history.mjs` with `MEMBERSHIP_RPC_URL`, `MEMBERSHIP_ADDRESS`, `MEMBERSHIP_CHAIN_ID`, and `MEMBERSHIP_DEPLOYMENT_BLOCK`. For a separate frontend origin, set `FRONTEND_ORIGIN` to the exact Vite origin. Set `VITE_MEMBERSHIP_HISTORY_URL=http://127.0.0.1:8787/history` in the frontend environment.

The API queries canonical logs in bounded block ranges with a cursor. The PostgreSQL schema is a persistence design for an indexer. The current API reads logs directly.
Use the proxy address and its creation block. Pool and membership events share this address.

## Accounting and contract review

- A successful exact-token transfer issues one permanent wallet ID and records the sponsor. The immutable genesis account uses ID 1 without making a payment.
- The $25 payment places a $10 Working Matrix entry at the direct sponsor's Level 1, places a $9 entry in the independent global Non-Working Slot 1 queue, credits the sponsor $5, and reserves $1 for Crown.
- In Non-Working Slot 1, the genesis ID starts at the front. Each paid registration fills the oldest open place, regardless of sponsor. Completion retains the next entry amount, credits the member and available sponsors, and holds missing sponsors' shares. Funded upgrades enter the next slot's independent FIFO queue. If a slot has no eligible receiver yet, its first entry waits for a second funded member so neither can fill its own seat.
- Non-Working Slot 6 retains $288 and Slot 7 accepts a $288 entry. Total projected turnover is $4,419,657, including $589,239 in upgrade and Assurance amounts, $3,064,334.40 in member income, and $383,041.80 per 10% bucket. Slot 15's exact member income is $1,651,507.20. A member completing Slot 15 exits, and $294,912 is designated for Assurance.
- The first two Level 1 entries complete that level once. Later Level 1 entries are still placed and recorded, with their funds held separately pending a payout rule.
- Levels 2–15 have a capacity of level + 1. Upgraded entries start at the entrant's sponsor and check up to 24 uplines per call. Direct and spillover entries both count. A funded upgrade unlocks immediately, and the dashboard's **Process Level entry** action submits the seat search. Anyone can retry the search. The root can receive downline entries when eligible and has no upline for its own funded entry.
- After retaining the upgrade amount, a completed working level credits 80% to the member and 10% each to the member's first and second sponsors. Missing sponsor shares stay in a separate reserve. Working and direct liabilities are tracked separately and share the same withdrawal flow.
- The referral tree counts registered IDs at five depths and emits events for the stated candidate thresholds. These counts do not establish approved club payouts.
- Non-Working Club qualification starts with a paid membership and ends at the first registered direct referral. Assurance Club qualification starts when the member reaches Working Matrix Level 15 or Non-Working Matrix Slot 15. The club status is a live contract read.
- Weekly clubs close on Sunday at 11:59 a.m. IST. Non-Working, Blue, Royal, Supreme and Assurance each receive 3% of gross withdrawals. Crown is funded by 1 USDT per paid registration. Closing eligibility is read from historical snapshots. Each club divides its share equally, a wallet may claim from every club it qualified for, and empty allocations and rounding remainders carry forward. Anyone can finalize the next closed week in either treasury. Members claim directly to their wallets from the dashboard. Matrix Assurance deposits are tracked separately.
- Withdrawals apply 15% Diamond and 5% Development using integer math. Any sub-unit rounding stays in the member's net. Both deductions remain in the contract pending approved distribution rules.
- Use mock tokens only. The main contract has an upgrade owner. The current implementation has no reserve release function.
- The automated checks cover membership, the exact four-way split, matrix ledger separation, referral threshold tracking, the withdrawal split and repeat-claim rejection. This is an implementation review. An independent security audit remains outstanding.

## Approval and reconciliation

| Module | Required decision |
| --- | --- |
| Working Matrix | Level 6 retains $640 to fully fund Level 7 and credits $384 to the member and $48 to each upline. Approve release rules for later Level 1 payments, missing upline shares, and the $327,680 reserved for Level 15 Assurance. |
| Non-Working Matrix | Slot 6 retains $288 to fully fund Slot 7 and allocates $576 to the member and $72 to each 10% bucket. The first 10% uses the direct sponsor. The second 10% is split equally across sponsor levels 2–5. Each missing share stays in reserve. |
| Double Direct and Triple Level | Approve $8/$12 eligibility and funding, qualifying directs, the turnover basis, and payout triggers. |
| Clubs | Weekly settlement uses equal shares without PDF multipliers. The two treasuries settle separately and pay weekly awards directly without another withdrawal deduction. Confirm the Development destination and a separate release policy for Matrix Assurance reserves. |
| Optional upgrade | Each pool counts the first three direct entrants in that pool and at most their first three directs per branch. The three-direct milestone credits first-level income and opens the income-path popup. Nine second-level entries credit the second-level income and queue the next upgrade. Paid and automatically funded entries also credit the ten-level table to uplines already active in that pool, at their actual referral depth. A single threshold of three direct membership registrations unlocks future ten-level income across all seven pools. Until then, each otherwise eligible payment is credited permanently to the genesis wallet (member 1), even if the genesis wallet has not entered that pool. No missed income accumulates. The next upgrade uses only uncommitted funds from the same pool, so it can wait for funding. Pool 7 is final. |
