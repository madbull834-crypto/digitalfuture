// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {StorageSlot} from "@openzeppelin/contracts/utils/StorageSlot.sol";

abstract contract WorkingMatrix {
    uint256 private constant UNIT = 1e6;
    uint8 public constant LAST_WORKING_LEVEL = 15;
    uint8 public constant WORKING_SEARCH_BATCH = 24;

    struct UpgradeEntry {
        uint256 funding;
        address nextUpline;
        address placedUnder;
    }

    mapping(address => uint8) public workingLevel;
    mapping(address => mapping(uint8 => uint256)) public workingSeats;
    mapping(address => mapping(uint8 => UpgradeEntry)) public workingUpgrades;
    mapping(address => uint256) public workingEarned;
    uint256 public workingReserve;
    uint256 public pendingWorkingEntries;
    uint256 public excessLevelOneReserve;
    uint256 public missingUplineReserve;
    uint256 public workingAssuranceReserve;

    event WorkingPlaced(address indexed entrant, address indexed receiver, uint8 indexed level, uint256 seat, bool spillover);
    event WorkingCompleted(address indexed member, uint8 indexed level, uint256 turnover, uint256 retained, uint256 memberIncome, uint256 uplineShare);
    event WorkingReward(address indexed receiver, address indexed member, uint8 indexed level, uint8 uplineDepth, uint256 amount);
    event WorkingUpgradeQueued(address indexed member, uint8 indexed level, uint256 funded, uint256 required);
    event WorkingUnallocated(address indexed member, uint8 indexed level, uint8 indexed uplineDepth, uint256 amount);

    error InvalidWorkingLevel();
    error WorkingEntryUnavailable();
    error WorkingFundingShortfall(uint256 funded, uint256 required);

    function workingPlan(uint8 level)
        public pure returns (uint256 seats, uint256 entryAmount, uint256 retained)
    {
        if (level == 0 || level > LAST_WORKING_LEVEL) revert InvalidWorkingLevel();
        uint256[15] memory amounts = [
            uint256(10), 10, 20, 40, 80, 160, 640, 1280, 2560, 5120,
            10240, 20480, 40960, 81920, 163840
        ];
        seats = uint256(level) + 1;
        entryAmount = amounts[level - 1] * UNIT;
        retained = level == LAST_WORKING_LEVEL ? 327680 * UNIT : amounts[level] * UNIT;
    }

    /// @notice Continue a funded entrant's search for a seat. Anyone may submit a batch.
    /// @dev Restart at the sponsor on the next call after reaching the end of the chain.
    function _processWorkingUpgrade(address entrant, uint8 level) internal {
        UpgradeEntry storage entry = workingUpgrades[entrant][level];
        if (entry.funding == 0 || entry.placedUnder != address(0)) revert WorkingEntryUnavailable();
        (uint256 limit, uint256 price,) = workingPlan(level);
        if (entry.funding < price) revert WorkingFundingShortfall(entry.funding, price);

        address sponsor = _workingSponsor(entrant);
        address candidate = entry.nextUpline == address(0) ? sponsor : entry.nextUpline;
        for (uint256 step; step < WORKING_SEARCH_BATCH && candidate != address(0); ++step) {
            if (workingLevel[candidate] >= level && workingSeats[candidate][level] < limit) {
                entry.placedUnder = candidate;
                entry.nextUpline = address(0);
                --pendingWorkingEntries;
                _place(entrant, candidate, level, candidate != sponsor);
                return;
            }
            candidate = _workingSponsor(candidate);
        }
        entry.nextUpline = candidate;
    }

    function _openWorkingLevelOne(address member) internal {
        workingLevel[member] = 1;
    }

    function _registerWorkingEntry(address entrant, address sponsor, uint256 amount) internal {
        workingReserve += amount;
        _place(entrant, sponsor, 1, false);
    }

    function _place(address entrant, address receiver, uint8 level, bool spillover) private {
        uint256 seat = ++workingSeats[receiver][level];
        emit WorkingPlaced(entrant, receiver, level, seat, spillover);
        (uint256 limit, uint256 amount, uint256 retained) = workingPlan(level);
        uint256 uplineShare;
        if (level == 1) {
            // A legacy proxy can already hold an unpaid first seat. Track its
            // settlement outside the inherited storage layout across upgrades.
            StorageSlot.BooleanSlot storage paid = StorageSlot.getBooleanSlot(
                keccak256(abi.encode(keccak256("DigitalFuture.working.firstPaid"), receiver))
            );
            if (seat != 2 || !paid.value) {
                if (seat == 1) paid.value = true;
                _payWorking(receiver, 1, UNIT);
            }
            if (seat != 2) return;
        } else {
            if (seat < limit) return;
            uplineShare = (seat * amount - retained) / 10;
            _payWorking(receiver, level, uplineShare);
        }
        emit WorkingCompleted(receiver, level, seat * amount, retained, 8 * uplineShare, uplineShare);

        if (level == LAST_WORKING_LEVEL) {
            workingAssuranceReserve += retained;
            _onWorkingAssuranceFunded(retained);
            return;
        }

        uint8 next = level + 1;
        // workingPlan defines retained as the next level's entry price.
        workingUpgrades[receiver][next].funding = retained;
        workingLevel[receiver] = next;
        if (next == LAST_WORKING_LEVEL) _onWorkingAssuranceReached(receiver);
        ++pendingWorkingEntries;
        emit WorkingUpgradeQueued(receiver, next, retained, retained);
    }

    // All plan amounts are whole USDT, so the 10% unit divides exactly.
    function _payWorking(address member, uint8 level, uint256 share) private {
        _allocate(member, member, level, 0, 8 * share);
        address ancestor = member;
        uint8 lastDepth = level == 1 ? 5 : 2;
        for (uint8 depth = 1; depth <= lastDepth; ++depth) {
            if (ancestor != address(0)) ancestor = _workingSponsor(ancestor);
            if (level == 1 && depth == 2) share /= 4;
            _allocate(ancestor, member, level, depth, share);
        }
    }

    function _allocate(address receiver, address member, uint8 level, uint8 depth, uint256 amount) private {
        if (receiver == address(0)) {
            missingUplineReserve += amount;
            emit WorkingUnallocated(member, level, depth, amount);
            return;
        }
        workingReserve -= amount;
        workingEarned[receiver] += amount;
        _payMembershipIncome(receiver, amount);
        emit WorkingReward(receiver, member, level, depth, amount);
    }

    function _workingSponsor(address member) internal view virtual returns (address);
    function _payMembershipIncome(address receiver, uint256 amount) internal virtual;
    function _onWorkingAssuranceReached(address member) internal virtual;
    function _onWorkingAssuranceFunded(uint256 amount) internal virtual;
}
