// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {WorkingMatrix} from "./WorkingMatrix.sol";
import {NonWorkingMatrix} from "./NonWorkingMatrix.sol";
import {Checkpoints} from "@openzeppelin/contracts/utils/structs/Checkpoints.sol";
import {ClubHistory} from "./ClubHistory.sol";
import {WeeklyClub} from "./WeeklyClub.sol";

/// @notice Part A membership, Working Matrix and reserve accounting.
abstract contract DigitalFutureMembership is Initializable, WorkingMatrix, NonWorkingMatrix {
    using SafeERC20 for IERC20;
    using Checkpoints for Checkpoints.Trace256;
    using ClubHistory for Checkpoints.Trace256;
    using WeeklyClub for WeeklyClub.State;

    uint256 public constant JOIN_PRICE = 25e6;
    uint256 public constant WORKING_ALLOCATION = 10e6;
    uint256 public constant DIRECT_REWARD = 5e6;
    uint256 public constant CROWN_ALLOCATION = 1e6;
    uint256 public constant DIAMOND_BPS = 1500;
    uint256 public constant CLUB_BPS = 300;
    uint256 public constant DEVELOPMENT_BPS = 500;

    // One lock covers token transfers in both membership and pool functions.
    bool private entered;
    error ReentrantCall();

    modifier nonReentrant() {
        if (entered) revert ReentrantCall();
        entered = true;
        _;
        entered = false;
    }

    IERC20 public paymentToken;

    struct Member {
        uint256 id;
        address sponsor;
        uint256 joinedAt;
    }

    mapping(address => Member) public members;
    mapping(uint256 => address) public memberWallet;
    mapping(address => uint256[5]) private referralCounts;
    mapping(address => uint256) public directEarned;
    mapping(address => uint256) public claimable;
    mapping(address => uint8) public referralQualifications;
    uint256 public memberCount;
    uint256 public crownReserve;
    uint256 public diamondReserve;
    uint256 public developmentReserve;
    uint256 public directLiability;
    uint256 public workingLiability;
    mapping(address => uint256) public workingClaimable;
    uint256 public nonWorkingLiability;
    mapping(address => uint256) public nonWorkingClaimable;
    uint256 public totalNetWithdrawn;

    // Flags preserve the existing Blue, Royal, Supreme and Crown bit positions.
    uint8 private constant NON_WORKING_CLUB = 16;
    uint8 private constant ASSURANCE_CLUB = 32;
    mapping(address => Checkpoints.Trace256) private clubFlags;
    Checkpoints.Trace256[6] private clubCounts;
    Checkpoints.Trace256 private diamondInflow;
    Checkpoints.Trace256 private eachClubInflow;
    Checkpoints.Trace256 private crownInflow;
    Checkpoints.Trace256 private workingAssuranceInflow;
    Checkpoints.Trace256 private nonWorkingAssuranceInflow;
    WeeklyClub.State private weeklyClubs;

    event Registered(uint256 indexed id, address indexed member, address indexed sponsor);
    event MembershipAllocated(uint256 indexed id, uint256 workingAmount, uint256 nonWorkingAmount, uint256 directAmount, uint256 crownAmount);
    event DirectCredited(address indexed sponsor, address indexed referral, uint256 amount);
    event ReferralQualificationUpdated(address indexed member, uint8 flags);
    event ClubEligibilityCheckpoint(address indexed member, uint8 flags);
    event ClubPayoutClaimed(address indexed member, uint256 indexed close, uint256 diamond, uint256 crown);
    event Withdrawn(address indexed member, uint256 gross, uint256 net, uint256 diamond, uint256 development);

    error InvalidConfiguration();
    error AlreadyRegistered();
    error InvalidSponsor();
    error InexactTransfer();
    error NothingToWithdraw();

    function _initializeMembership(IERC20Metadata token, address genesis) internal onlyInitializing {
        nonWorkingQueueHead = 1;
        if (address(token).code.length == 0 || token.decimals() != 6 || genesis == address(0)) {
            revert InvalidConfiguration();
        }
        paymentToken = token;
        weeklyClubs.initialize();
        _register(genesis, address(0));
    }

    function join(address sponsor) external nonReentrant {
        if (members[msg.sender].id != 0) revert AlreadyRegistered();
        if (members[sponsor].id == 0) revert InvalidSponsor();

        uint256 balanceBefore = paymentToken.balanceOf(address(this));
        paymentToken.safeTransferFrom(msg.sender, address(this), JOIN_PRICE);
        if (paymentToken.balanceOf(address(this)) != balanceBefore + JOIN_PRICE) revert InexactTransfer();

        uint256 id = _register(msg.sender, sponsor);
        _registerWorkingEntry(msg.sender, sponsor, WORKING_ALLOCATION);
        _registerNonWorkingEntry(id);
        crownReserve += CROWN_ALLOCATION;
        crownInflow.add(CROWN_ALLOCATION);
        directEarned[sponsor] += DIRECT_REWARD;
        _payMembershipIncome(sponsor, DIRECT_REWARD);
        emit MembershipAllocated(id, WORKING_ALLOCATION, NON_WORKING_ALLOCATION, DIRECT_REWARD, CROWN_ALLOCATION);
        emit DirectCredited(sponsor, msg.sender, DIRECT_REWARD);

        address ancestor = sponsor;
        for (uint256 level; level < 5 && ancestor != address(0); ++level) {
            uint256 count = ++referralCounts[ancestor][level];
            uint8 flag;
            if (level == 0 && count == 3) flag = 1;
            if (level == 1 && count == 9) flag = 2;
            if (level == 2 && count == 27) flag = 4;
            if (level == 0 && count == 6) flag = 8;
            if (flag != 0) {
                referralQualifications[ancestor] |= flag;
                emit ReferralQualificationUpdated(ancestor, referralQualifications[ancestor]);
            }
            if (flag != 0 || (level == 0 && count == 1)) _snapshotClubEligibility(ancestor);
            ancestor = members[ancestor].sponsor;
        }
    }

    function matrixLedger(bool nonWorkingMatrix, uint256 memberId)
        external view returns (uint256 funded, uint256 pendingPlacements, uint256 reserve)
    {
        bool paid = memberId > 1 && memberId <= memberCount;
        if (nonWorkingMatrix) return (paid ? NON_WORKING_ALLOCATION : 0, 0, nonWorkingReserve);
        funded = paid ? WORKING_ALLOCATION : 0;
        return (funded, pendingWorkingEntries, workingReserve);
    }

    function referralTeam(address account) external view returns (uint256[5] memory) {
        return referralCounts[account];
    }

    function _currentClubFlags(address account) private view returns (uint8 flags) {
        uint256 id = members[account].id;
        if (id == 0) return 0;
        flags = referralQualifications[account];
        if (id > 1 && referralCounts[account][0] == 0) flags |= NON_WORKING_CLUB;
        if (workingLevel[account] == LAST_WORKING_LEVEL || nonWorkingUnlockedSlot[id] == LAST_NON_WORKING_SLOT) {
            flags |= ASSURANCE_CLUB;
        }
    }

    function clubEligibility(address account) external view returns (bool nonWorkingClub, bool assuranceClub) {
        uint8 flags = _currentClubFlags(account);
        return ((flags & NON_WORKING_CLUB) != 0, (flags & ASSURANCE_CLUB) != 0);
    }

    /// @notice Counts are ordered Blue, Royal, Supreme, Crown, Non-Working and Assurance.
    function clubPeriod(address account, uint256 start, uint256 close)
        external view returns (
            uint8 eligibility, uint256[6] memory counts, uint256 diamond, uint256 crown,
            uint256 workingAssurance, uint256 nonWorkingAssurance, uint256 perWithdrawalClub
        )
    {
        ClubHistory.validateWindow(start, close);
        (eligibility, counts) = clubSnapshot(account, close);
        diamond = diamondInflow.deposits(start, close);
        crown = crownInflow.deposits(start, close);
        workingAssurance = workingAssuranceInflow.deposits(start, close);
        nonWorkingAssurance = nonWorkingAssuranceInflow.deposits(start, close);
        perWithdrawalClub = eachClubInflow.deposits(start, close);
    }

    function clubSnapshot(address account, uint256 close)
        public view returns (uint8 eligibility, uint256[6] memory counts)
    {
        eligibility = uint8(clubFlags[account].beforeTime(close));
        for (uint256 i; i < counts.length; ++i) counts[i] = clubCounts[i].beforeTime(close);
    }

    function nextClubClose() external view returns (uint256) {
        return weeklyClubs.nextClose;
    }

    function settleClubWeek() external {
        uint256 close = weeklyClubs.nextClose;
        (, uint256[6] memory counts) = clubSnapshot(address(0), close);
        uint256 start = close - WeeklyClub.WEEK;
        weeklyClubs.settle(WeeklyClub.allocations(eachClubInflow.deposits(start, close), crownInflow.deposits(start, close)), counts);
    }

    function previewClubPayout(address account, uint256 close)
        external view returns (uint256 diamond, uint256 crown, bool settled, bool claimed)
    {
        return weeklyClubs.preview(account, close, uint8(clubFlags[account].beforeTime(close)));
    }

    function claimClubPayout(uint256 close) external nonReentrant {
        (uint256 diamond, uint256 crown) = weeklyClubs.claim(msg.sender, close, uint8(clubFlags[msg.sender].beforeTime(close)));
        diamondReserve -= diamond;
        crownReserve -= crown;
        _sendExact(msg.sender, diamond + crown);
        emit ClubPayoutClaimed(msg.sender, close, diamond, crown);
    }

    function _snapshotClubEligibility(address account) internal {
        uint8 current = _currentClubFlags(account);
        uint8 previous = uint8(clubFlags[account].latest());
        uint8 changed = previous ^ current;
        if (changed == 0) return;
        clubFlags[account].push(block.timestamp, current);
        for (uint8 i; i < 6; ++i) {
            uint8 flag = uint8(1) << i;
            if ((changed & flag) == 0) continue;
            uint256 count = clubCounts[i].latest();
            clubCounts[i].push(block.timestamp, (current & flag) != 0 ? count + 1 : count - 1);
        }
        emit ClubEligibilityCheckpoint(account, current);
    }

    function previewWithdrawal(uint256 gross)
        public pure returns (uint256 net, uint256 diamond, uint256 development)
    {
        diamond = Math.mulDiv(gross, DIAMOND_BPS, 10_000);
        development = Math.mulDiv(gross, DEVELOPMENT_BPS, 10_000);
        net = gross - diamond - development;
    }

    function withdrawalClubShare(uint256 gross) public pure returns (uint256) {
        return Math.mulDiv(gross, CLUB_BPS, 10_000);
    }

    function processWorkingUpgrade(address entrant, uint8 level) external nonReentrant {
        _processWorkingUpgrade(entrant, level);
    }

    function withdraw() external nonReentrant {
        uint256 gross = claimable[msg.sender];
        if (gross == 0) revert NothingToWithdraw();
        claimable[msg.sender] = 0;
        uint256 workingShare = workingClaimable[msg.sender];
        uint256 nonWorkingShare = nonWorkingClaimable[msg.sender];
        workingClaimable[msg.sender] = 0;
        nonWorkingClaimable[msg.sender] = 0;
        workingLiability -= workingShare;
        nonWorkingLiability -= nonWorkingShare;
        directLiability -= gross - workingShare - nonWorkingShare;
        _payMembershipIncome(msg.sender, gross);
    }

    // New direct and Working rewards bypass the legacy claimable ledger.
    function _payMembershipIncome(address receiver, uint256 gross) internal override {
        (uint256 net, uint256 diamond, uint256 development) = previewWithdrawal(gross);
        diamondReserve += diamond;
        diamondInflow.add(diamond);
        eachClubInflow.add(withdrawalClubShare(gross));
        developmentReserve += development;
        totalNetWithdrawn += net;
        _sendExact(receiver, net);
        emit Withdrawn(receiver, gross, net, diamond, development);
    }

    function _sendExact(address to, uint256 amount) internal {
        uint256 balanceBefore = paymentToken.balanceOf(to);
        paymentToken.safeTransfer(to, amount);
        if (paymentToken.balanceOf(to) != balanceBefore + amount) revert InexactTransfer();
    }

    function _register(address account, address sponsor) private returns (uint256 id) {
        id = ++memberCount;
        members[account] = Member(id, sponsor, block.timestamp);
        memberWallet[id] = account;
        _openWorkingLevelOne(account);
        _snapshotClubEligibility(account);
        emit Registered(id, account, sponsor);
    }

    function _workingSponsor(address member) internal view override returns (address) {
        return members[member].sponsor;
    }

    function _nonWorkingSponsorId(uint256 memberId) internal view override returns (uint256) {
        return members[members[memberWallet[memberId]].sponsor].id;
    }

    function _onWorkingAssuranceReached(address member) internal override {
        _snapshotClubEligibility(member);
    }

    function _onNonWorkingAssuranceReached(uint256 memberId) internal override {
        _snapshotClubEligibility(memberWallet[memberId]);
    }

    function _onWorkingAssuranceFunded(uint256 amount) internal override {
        workingAssuranceInflow.add(amount);
    }

    function _onNonWorkingAssuranceFunded(uint256 amount) internal override {
        nonWorkingAssuranceInflow.add(amount);
    }

    function _creditNonWorkingReward(uint256 memberId, uint256 amount) internal override {
        address receiver = memberWallet[memberId];
        nonWorkingLiability += amount;
        nonWorkingClaimable[receiver] += amount;
        claimable[receiver] += amount;
    }
}
