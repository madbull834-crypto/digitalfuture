// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {DigitalFutureMembership} from "./DigitalFutureMembership.sol";
import {Checkpoints} from "@openzeppelin/contracts/utils/structs/Checkpoints.sol";
import {ClubHistory} from "./ClubHistory.sol";
import {WeeklyClub} from "./WeeklyClub.sol";

/// @notice Optional pool entry, team income and funded sequential upgrades.
contract DigitalFuturePools is ReentrancyGuard {
    using SafeERC20 for IERC20;
    using ClubHistory for Checkpoints.Trace256;
    using WeeklyClub for WeeklyClub.State;

    DigitalFutureMembership public immutable membership;
    IERC20 public immutable paymentToken;
    uint256[7] private prices = [uint256(15e6), 25e6, 50e6, 100e6, 200e6, 500e6, 1000e6];
    uint256[7] private directRates = [uint256(1e6), 2e6, 4e6, 8e6, 16e6, 30e6, 60e6];
    uint256[7] private secondRates = [uint256(11e6), 17e6, 34e6, 68e6, 136e6, 370e6, 740e6];

    struct Progress {
        uint8 directs;
        uint8 secondLevel;
        bool firstPaid;
        bool secondPaid;
        bool selectedBySponsor;
    }

    mapping(uint8 => mapping(address => Progress)) public poolProgress;
    mapping(address => uint8) public highestPool;
    mapping(address => mapping(uint8 => uint256)) public activatedAt;
    mapping(uint8 => uint256) public poolReserve;
    mapping(uint8 => uint256) public poolEntries;
    mapping(uint8 => uint256) public upgradeFunds;
    mapping(uint8 => address[]) private upgradeQueue;
    mapping(uint8 => uint256) public upgradeCursor;
    mapping(address => uint256) public poolClaimable;
    mapping(address => mapping(uint8 => uint256)) public poolLevelEarned;
    uint256 public poolLiability;
    uint256 public diamondReserve;
    uint256 public developmentReserve;
    Checkpoints.Trace256 private clubInflow;
    Checkpoints.Trace256 private eachClubInflow;
    WeeklyClub.State private weeklyClubs;

    event PoolJoined(address indexed member, uint8 indexed poolId, uint256 amount);
    event PoolIncomeUnlocked(address indexed member, uint8 indexed poolId, uint256 incomePath);
    event PoolIncomeCredited(address indexed member, uint8 indexed poolId, uint8 indexed depth, uint256 amount);
    event PoolLevelIncomeCredited(address indexed receiver, address indexed entrant, uint8 indexed poolId, uint8 depth, uint256 amount);
    event PoolUpgradeQueued(address indexed member, uint8 indexed fromPool);
    event PoolAutoUpgraded(address indexed member, uint8 indexed fromPool, uint8 indexed toPool, uint256 amount);
    event PoolIncomeWithdrawn(address indexed member, uint256 gross, uint256 net, uint256 diamond, uint256 development);
    event PoolClubPayoutClaimed(address indexed member, uint256 indexed close, uint256 amount);

    error MembershipRequired();
    error InvalidPool();
    error PoolAlreadyJoined();
    error PreviousPoolRequired();
    error InexactTransfer();
    error NothingToWithdraw();

    constructor(DigitalFutureMembership membership_) {
        membership = membership_;
        paymentToken = membership_.paymentToken();
        weeklyClubs.initialize();
    }

    function poolPrice(uint8 poolId) public view returns (uint256) {
        if (poolId == 0 || poolId > 7) revert InvalidPool();
        return prices[poolId - 1];
    }

    function poolIncomePlan(uint8 poolId)
        external view returns (uint256 directRate, uint256 secondRate, uint256 total, uint256 nextPrice)
    {
        poolPrice(poolId);
        directRate = directRates[poolId - 1];
        secondRate = secondRates[poolId - 1];
        total = 3 * directRate + 9 * secondRate;
        nextPrice = poolId < 7 ? poolPrice(poolId + 1) : 0;
    }

    function poolLevelRates(uint8 poolId) public pure returns (uint16[10] memory) {
        if (poolId == 0 || poolId > 7) revert InvalidPool();
        // Rates use hundredths of a USDT. Index 0 represents the entrant's direct sponsor.
        uint16[10][7] memory rates = [
            [uint16(50), 50, 25, 25, 25, 25, 25, 25, 25, 25],
            [uint16(100), 100, 50, 50, 50, 50, 50, 50, 50, 50],
            [uint16(200), 200, 200, 200, 100, 100, 50, 50, 50, 50],
            [uint16(400), 400, 400, 200, 200, 200, 200, 200, 100, 100],
            [uint16(800), 800, 800, 400, 400, 400, 400, 400, 200, 200],
            [uint16(1500), 1500, 1500, 1500, 1000, 1000, 500, 500, 500, 500],
            [uint16(3000), 3000, 3000, 3000, 2000, 2000, 1000, 1000, 1000, 1000]
        ];
        return rates[poolId - 1];
    }

    function joinPool(uint8 poolId) external nonReentrant {
        (uint256 memberId,,) = membership.members(msg.sender);
        if (memberId == 0) revert MembershipRequired();

        uint256 price = poolPrice(poolId);
        uint8 highest = highestPool[msg.sender];
        if (poolId <= highest) revert PoolAlreadyJoined();
        if (poolId != highest + 1) revert PreviousPoolRequired();

        uint256 balanceBefore = paymentToken.balanceOf(address(this));
        paymentToken.safeTransferFrom(msg.sender, address(this), price);
        if (paymentToken.balanceOf(address(this)) != balanceBefore + price) revert InexactTransfer();

        _activate(msg.sender, poolId, price);
        _processUpgrade(poolId);
    }

    /// @notice Pays the oldest funded upgrade in a pool, or advances past an already active member.
    function processPoolUpgrade(uint8 poolId) external nonReentrant {
        poolPrice(poolId);
        _processUpgrade(poolId);
    }

    function poolClubPeriod(uint256 start, uint256 close) external view returns (uint256 diamond, uint256 perWithdrawalClub) {
        ClubHistory.validateWindow(start, close);
        return (clubInflow.deposits(start, close), eachClubInflow.deposits(start, close));
    }

    function nextClubClose() external view returns (uint256) {
        return weeklyClubs.nextClose;
    }

    function settleClubWeek() external {
        uint256 close = weeklyClubs.nextClose;
        (, uint256[6] memory counts) = membership.clubSnapshot(address(0), close);
        uint256 perClub = eachClubInflow.deposits(close - WeeklyClub.WEEK, close);
        weeklyClubs.settle(WeeklyClub.allocations(perClub, 0), counts);
    }

    function previewClubPayout(address account, uint256 close)
        external view returns (uint256 diamond, uint256 crown, bool settled, bool claimed)
    {
        (uint8 flags,) = membership.clubSnapshot(account, close);
        return weeklyClubs.preview(account, close, flags);
    }

    function claimClubPayout(uint256 close) external nonReentrant {
        (uint8 flags,) = membership.clubSnapshot(msg.sender, close);
        (uint256 diamond,) = weeklyClubs.claim(msg.sender, close, flags);
        diamondReserve -= diamond;
        _sendExact(msg.sender, diamond);
        emit PoolClubPayoutClaimed(msg.sender, close, diamond);
    }

    function withdrawPoolIncome() external nonReentrant {
        uint256 gross = poolClaimable[msg.sender];
        if (gross == 0) revert NothingToWithdraw();
        (uint256 net, uint256 diamond, uint256 development) = membership.previewWithdrawal(gross);
        poolClaimable[msg.sender] = 0;
        poolLiability -= gross;
        diamondReserve += diamond;
        clubInflow.add(diamond);
        eachClubInflow.add(membership.withdrawalClubShare(gross));
        developmentReserve += development;
        _sendExact(msg.sender, net);
        emit PoolIncomeWithdrawn(msg.sender, gross, net, diamond, development);
    }

    function _sendExact(address to, uint256 amount) private {
        uint256 balanceBefore = paymentToken.balanceOf(to);
        paymentToken.safeTransfer(to, amount);
        if (paymentToken.balanceOf(to) != balanceBefore + amount) revert InexactTransfer();
    }

    function _activate(address member, uint8 poolId, uint256 price) private {
        highestPool[member] = poolId;
        activatedAt[member][poolId] = block.timestamp;
        poolReserve[poolId] += price;
        upgradeFunds[poolId] += price;
        ++poolEntries[poolId];
        emit PoolJoined(member, poolId, price);

        address sponsor = _sponsorOf(member);
        if (sponsor != address(0)) {
            address grandparent = _sponsorOf(sponsor);
            Progress storage memberProgress = poolProgress[poolId][member];
            Progress storage sponsorProgress = poolProgress[poolId][sponsor];
            uint256 secondRate = secondRates[poolId - 1];

            if (sponsorProgress.directs < 3) {
                ++sponsorProgress.directs;
                memberProgress.selectedBySponsor = true;
                upgradeFunds[poolId] -= directRates[poolId - 1];

                // An active, selected branch contributes immediately. An inactive branch's
                // qualified entries are earmarked until that branch activates.
                if (grandparent != address(0)) {
                    if (sponsorProgress.selectedBySponsor) {
                        upgradeFunds[poolId] -= secondRate;
                        ++poolProgress[poolId][grandparent].secondLevel;
                        _settle(grandparent, poolId);
                    } else if (activatedAt[sponsor][poolId] == 0) {
                        upgradeFunds[poolId] -= secondRate;
                    }
                }
                sponsorProgress.secondLevel += memberProgress.directs;
            } else if (memberProgress.directs != 0) {
                // Those entries were earmarked while this branch was inactive.
                upgradeFunds[poolId] += uint256(memberProgress.directs) * secondRate;
            }
            _settle(sponsor, poolId);
        }
        _settle(member, poolId);
        _creditPoolLevels(member, sponsor, poolId);
    }

    function _settle(address member, uint8 poolId) private {
        if (activatedAt[member][poolId] == 0) return;
        Progress storage progress = poolProgress[poolId][member];
        if (progress.directs == 3 && !progress.firstPaid) {
            progress.firstPaid = true;
            uint256 first = 3 * directRates[poolId - 1];
            emit PoolIncomeUnlocked(member, poolId, first + 9 * secondRates[poolId - 1]);
            _credit(member, poolId, 1, first);
        }
        if (progress.secondLevel == 9 && !progress.secondPaid) {
            progress.secondPaid = true;
            _credit(member, poolId, 2, 9 * secondRates[poolId - 1]);
            if (poolId < 7 && highestPool[member] == poolId) {
                upgradeQueue[poolId].push(member);
                emit PoolUpgradeQueued(member, poolId);
            }
        }
    }

    function _credit(address member, uint8 poolId, uint8 depth, uint256 amount) private {
        _accrue(member, poolId, amount);
        emit PoolIncomeCredited(member, poolId, depth, amount);
    }

    function _creditPoolLevels(address entrant, address sponsor, uint8 poolId) private {
        if (sponsor == address(0)) return;
        uint16[10] memory rates = poolLevelRates(poolId);
        for (uint8 index; index < rates.length && sponsor != address(0); ++index) {
            if (activatedAt[sponsor][poolId] != 0) {
                uint256 amount = uint256(rates[index]) * 10_000;
                upgradeFunds[poolId] -= amount;
                poolLevelEarned[sponsor][poolId] += amount;
                _accrue(sponsor, poolId, amount);
                emit PoolLevelIncomeCredited(sponsor, entrant, poolId, index + 1, amount);
            }
            sponsor = _sponsorOf(sponsor);
        }
    }

    function _accrue(address member, uint8 poolId, uint256 amount) private {
        poolReserve[poolId] -= amount;
        poolClaimable[member] += amount;
        poolLiability += amount;
    }

    function _processUpgrade(uint8 poolId) private {
        uint256 cursor = upgradeCursor[poolId];
        if (cursor == upgradeQueue[poolId].length) return;
        address member = upgradeQueue[poolId][cursor];
        if (highestPool[member] != poolId) {
            upgradeCursor[poolId] = cursor + 1;
            return;
        }
        uint8 next = poolId + 1;
        uint256 price = poolPrice(next);
        if (upgradeFunds[poolId] < price) return;
        upgradeCursor[poolId] = cursor + 1;
        upgradeFunds[poolId] -= price;
        poolReserve[poolId] -= price;
        _activate(member, next, price);
        emit PoolAutoUpgraded(member, poolId, next, price);
        _processUpgrade(next);
    }

    function _sponsorOf(address account) private view returns (address sponsor) {
        (, sponsor,) = membership.members(account);
    }
}
