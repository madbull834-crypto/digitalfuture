export const membershipAbi = [
  "function JOIN_PRICE() view returns (uint256)",
  "function paymentToken() view returns (address)",
  "function memberWallet(uint256) view returns (address)",
  "function memberCount() view returns (uint256)",
  "function members(address) view returns (uint256 id, address sponsor, uint256 joinedAt)",
  "function referralTeam(address) view returns (uint256[5])",
  "function clubEligibility(address) view returns (bool nonWorkingClub, bool assuranceClub)",
  "function clubSnapshot(address,uint256) view returns (uint8 eligibility,uint256[6] counts)",
  "function clubPeriod(address,uint256,uint256) view returns (uint8 eligibility,uint256[6] counts,uint256 diamond,uint256 crown,uint256 workingAssurance,uint256 nonWorkingAssurance,uint256 perWithdrawalClub)",
  "function nextClubClose() view returns (uint256)",
  "function settleClubWeek()",
  "function previewClubPayout(address,uint256) view returns (uint256 diamond,uint256 crown,bool settled,bool claimed)",
  "function claimClubPayout(uint256)",
  "function matrixLedger(bool,uint256) view returns (uint256 funded, uint256 pendingPlacements, uint256 reserve)",
  "function nonWorkingSlotOne(uint256) view returns (uint8 seats, uint256 placedUnder, uint256 queueHead, uint256 heldTurnover)",
  "function nonWorkingCompletedReserve() view returns (uint256)",
  "function nonWorkingProgress(uint256) view returns (uint8 activeSlot, uint8 filled, uint256 head, uint256 earned, uint256 blockedFunding, bool finished)",
  "function workingLevel(address) view returns (uint8)",
  "function workingSeats(address,uint8) view returns (uint256)",
  "function workingEarned(address) view returns (uint256)",
  "function workingUpgrades(address,uint8) view returns (uint256 funding, address nextUpline, address placedUnder)",
  "function workingPlan(uint8) pure returns (uint256 seats, uint256 entryAmount, uint256 retained)",
  "function processWorkingUpgrade(address,uint8)",
  "function directEarned(address) view returns (uint256)",
  "function claimable(address) view returns (uint256)",
  "function crownReserve() view returns (uint256)",
  "function diamondReserve() view returns (uint256)",
  "function developmentReserve() view returns (uint256)",
  "function previewWithdrawal(uint256) pure returns (uint256 net, uint256 diamond, uint256 development)",
  "function join(address)",
  "function withdraw()",
  "event Registered(uint256 indexed id, address indexed member, address indexed sponsor)",
  "event DirectCredited(address indexed sponsor, address indexed referral, uint256 amount)",
  "event Withdrawn(address indexed member, uint256 gross, uint256 net, uint256 diamond, uint256 development)",
  "event ClubPayoutClaimed(address indexed member,uint256 indexed close,uint256 diamond,uint256 crown)",
  "event WorkingReward(address indexed receiver, address indexed member, uint8 indexed level, uint8 uplineDepth, uint256 amount)",
  "event WorkingPlaced(address indexed entrant, address indexed receiver, uint8 indexed level, uint256 seat, bool spillover)",
  "event NonWorkingPlaced(uint256 indexed entrantId, uint256 indexed receiverId, uint8 indexed slot, uint8 seat, uint256 amount)",
  "event NonWorkingSlotCompleted(uint256 indexed memberId, uint8 indexed slot, uint256 turnover)",
  "event NonWorkingReward(uint256 indexed receiverId, uint256 indexed memberId, uint8 indexed slot, uint256 amount)",
  "function owner() view returns (address)",
  "function root() view returns (address)",
  "function poolPrice(uint8) pure returns (uint256)",
  "function highestPool(address) view returns (uint8)",
  "function activatedAt(address,uint8) view returns (uint256)",
  "function poolReserve(uint8) view returns (uint256)",
  "function poolEntries(uint8) view returns (uint256)",
  "function joinPool(uint8)",
  "function poolProgress(uint8,address) view returns (uint8 directs,uint8 secondLevel,bool firstPaid,bool secondPaid,bool selectedBySponsor)",
  "function poolClaimable(address) view returns (uint256)",
  "function poolClubPeriod(uint256,uint256) view returns (uint256 diamond,uint256 perWithdrawalClub)",
  "function poolNextClubClose() view returns (uint256)",
  "function poolSettleClubWeek()",
  "function poolPreviewClubPayout(address,uint256) view returns (uint256 diamond,uint256 crown,bool settled,bool claimed)",
  "function poolClaimClubPayout(uint256)",
  "function poolLevelEarned(address,uint8) view returns (uint256)",
  "function poolLevelRates(uint8) pure returns (uint16[10])",
  "function processPoolUpgrade(uint8)",
  "function withdrawPoolIncome()",
  "event PoolJoined(address indexed member, uint8 indexed poolId, uint256 amount)",
  "event PoolIncomeCredited(address indexed member, uint8 indexed poolId, uint8 indexed depth, uint256 amount)",
  "event PoolLevelIncomeCredited(address indexed receiver, address indexed entrant, uint8 indexed poolId, uint8 depth, uint256 amount)",
  "event PoolAutoUpgraded(address indexed member, uint8 indexed fromPool, uint8 indexed toPool, uint256 amount)",
  "event PoolIncomeWithdrawn(address indexed member, uint256 gross, uint256 net, uint256 diamond, uint256 development)",
  "event PoolClubPayoutClaimed(address indexed member,uint256 indexed close,uint256 amount)",
];

export const poolReferencePrices = [15, 25, 50, 100, 200, 500, 1000];
export const poolMilestones = [
  [1, 11], [2, 17], [4, 34], [8, 68], [16, 136], [30, 370], [60, 740],
].map(([direct, second]) => ({ first: direct * 3, second: second * 9, total: direct * 3 + second * 9 }));

export const poolIncomeReference = [
  [0.50, 1, 2, 4, 8, 15, 30],
  [0.50, 1, 2, 4, 8, 15, 30],
  [0.25, 0.50, 2, 4, 8, 15, 30],
  [0.25, 0.50, 2, 2, 4, 15, 30],
  [0.25, 0.50, 1, 2, 4, 10, 20],
  [0.25, 0.50, 1, 2, 4, 10, 20],
  [0.25, 0.50, 0.50, 2, 4, 5, 10],
  [0.25, 0.50, 0.50, 2, 4, 5, 10],
  [0.25, 0.50, 0.50, 1, 2, 5, 10],
  [0.25, 0.50, 0.50, 1, 2, 5, 10],
];

export const matrixReference = [
  [2, 10, 20, 10, 8],
  [3, 10, 30, 20, 8],
  [4, 20, 80, 40, 32],
  [5, 40, 200, 80, 96],
  [6, 80, 480, 160, 256],
  [7, 160, 1120, 640, 384],
  [8, 640, 5120, 1280, 3072],
  [9, 1280, 11520, 2560, 7168],
  [10, 2560, 25600, 5120, 16384],
  [11, 5120, 56320, 10240, 36864],
  [12, 10240, 122880, 20480, 81920],
  [13, 20480, 266240, 40960, 180224],
  [14, 40960, 573440, 81920, 393216],
  [15, 81920, 1228800, 163840, 851968],
  [16, 163840, 2621440, "Assurance", 1835008],
];

export const nonWorkingReference = [
  9, 9, 18, 36, 72, 144, 288, 1152, 2304, 4608, 9216, 18432, 36864, 73728, 147456,
].map((entry, index, entries) => {
  const slot = index + 1;
  const team = slot + 1;
  const turnover = team * entry;
  const retained = slot === 15 ? 294912 : entries[index + 1];
  const share = (turnover - retained) / 10;
  return { slot, team, entry, turnover, retained, memberIncome: share * 8, share };
});

// Member IDs are shown as six digits everywhere (42 → "000042").
export const formatMemberId = (id) => String(id ?? "").padStart(6, "0");
