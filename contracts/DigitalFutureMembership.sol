// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {WorkingMatrix} from "./WorkingMatrix.sol";
import {NonWorkingMatrix} from "./NonWorkingMatrix.sol";

/// @notice Part A membership, Working Matrix and reserve accounting.
contract DigitalFutureMembership is ReentrancyGuard, WorkingMatrix, NonWorkingMatrix {
    using SafeERC20 for IERC20;

    uint256 public constant JOIN_PRICE = 25e6;
    uint256 public constant WORKING_ALLOCATION = 10e6;
    uint256 public constant DIRECT_REWARD = 5e6;
    uint256 public constant CROWN_ALLOCATION = 1e6;
    uint256 public constant DIAMOND_BPS = 1500;
    uint256 public constant DEVELOPMENT_BPS = 500;

    IERC20 public immutable paymentToken;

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

    event Registered(uint256 indexed id, address indexed member, address indexed sponsor);
    event MembershipAllocated(uint256 indexed id, uint256 workingAmount, uint256 nonWorkingAmount, uint256 directAmount, uint256 crownAmount);
    event DirectCredited(address indexed sponsor, address indexed referral, uint256 amount);
    event ReferralQualificationUpdated(address indexed member, uint8 flags);
    event Withdrawn(address indexed member, uint256 gross, uint256 net, uint256 diamond, uint256 development);

    error InvalidConfiguration();
    error AlreadyRegistered();
    error InvalidSponsor();
    error InexactTransfer();
    error NothingToWithdraw();

    constructor(IERC20Metadata token, address genesis) {
        if (address(token).code.length == 0 || token.decimals() != 6 || genesis == address(0)) {
            revert InvalidConfiguration();
        }
        paymentToken = token;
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
        directEarned[sponsor] += DIRECT_REWARD;
        claimable[sponsor] += DIRECT_REWARD;
        directLiability += DIRECT_REWARD;
        emit MembershipAllocated(id, WORKING_ALLOCATION, NON_WORKING_ALLOCATION, DIRECT_REWARD, CROWN_ALLOCATION);
        emit DirectCredited(sponsor, msg.sender, DIRECT_REWARD);

        address ancestor = sponsor;
        for (uint256 level; level < 5 && ancestor != address(0); ++level) {
            uint256 count = ++referralCounts[ancestor][level];
            // Flags track the stated referral thresholds only. No club payments are enabled.
            uint8 flag;
            if (level == 0 && count == 3) flag = 1;
            if (level == 1 && count == 9) flag = 2;
            if (level == 2 && count == 27) flag = 4;
            if (level == 0 && count == 6) flag = 8;
            if (flag != 0) {
                referralQualifications[ancestor] |= flag;
                emit ReferralQualificationUpdated(ancestor, referralQualifications[ancestor]);
            }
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

    function clubEligibility(address account) external view returns (bool nonWorkingClub, bool assuranceClub) {
        uint256 id = members[account].id;
        if (id == 0) return (false, false);
        nonWorkingClub = id > 1 && referralCounts[account][0] == 0;
        assuranceClub = workingLevel[account] == LAST_WORKING_LEVEL
            || nonWorkingUnlockedSlot[id] == LAST_NON_WORKING_SLOT;
    }

    function previewWithdrawal(uint256 gross)
        public pure returns (uint256 net, uint256 diamond, uint256 development)
    {
        diamond = Math.mulDiv(gross, DIAMOND_BPS, 10_000);
        development = Math.mulDiv(gross, DEVELOPMENT_BPS, 10_000);
        net = gross - diamond - development;
    }

    function withdraw() external nonReentrant {
        uint256 gross = claimable[msg.sender];
        if (gross == 0) revert NothingToWithdraw();
        (uint256 net, uint256 diamond, uint256 development) = previewWithdrawal(gross);
        claimable[msg.sender] = 0;
        uint256 workingShare = workingClaimable[msg.sender];
        uint256 nonWorkingShare = nonWorkingClaimable[msg.sender];
        workingClaimable[msg.sender] = 0;
        nonWorkingClaimable[msg.sender] = 0;
        workingLiability -= workingShare;
        nonWorkingLiability -= nonWorkingShare;
        directLiability -= gross - workingShare - nonWorkingShare;
        diamondReserve += diamond;
        developmentReserve += development;
        totalNetWithdrawn += net;
        uint256 balanceBefore = paymentToken.balanceOf(msg.sender);
        paymentToken.safeTransfer(msg.sender, net);
        if (paymentToken.balanceOf(msg.sender) != balanceBefore + net) revert InexactTransfer();
        emit Withdrawn(msg.sender, gross, net, diamond, development);
    }

    function _register(address account, address sponsor) private returns (uint256 id) {
        id = ++memberCount;
        members[account] = Member(id, sponsor, block.timestamp);
        memberWallet[id] = account;
        _openWorkingLevelOne(account);
        emit Registered(id, account, sponsor);
    }

    function _workingSponsor(address member) internal view override returns (address) {
        return members[member].sponsor;
    }

    function _creditWorkingReward(address receiver, uint256 amount) internal override {
        workingLiability += amount;
        workingClaimable[receiver] += amount;
        claimable[receiver] += amount;
    }

    function _nonWorkingSponsorId(uint256 memberId) internal view override returns (uint256) {
        return members[members[memberWallet[memberId]].sponsor].id;
    }

    function _creditNonWorkingReward(uint256 memberId, uint256 amount) internal override {
        address receiver = memberWallet[memberId];
        nonWorkingLiability += amount;
        nonWorkingClaimable[receiver] += amount;
        claimable[receiver] += amount;
    }
}
