// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @notice Independent global FIFO placement and settlement for the Non-Working Matrix.
abstract contract NonWorkingMatrix {
    uint256 public constant NON_WORKING_ALLOCATION = 9e6;
    uint8 public constant LAST_NON_WORKING_SLOT = 15;

    // Membership IDs are consecutive in registration order, with the genesis member at ID 1.
    uint256 public nonWorkingQueueHead = 1;
    uint256 public nonWorkingReserve;
    uint256 public nonWorkingCompletedReserve;
    mapping(uint256 => uint8) public nonWorkingSlotOneSeats;
    mapping(uint256 => uint256) public nonWorkingPlacedUnder;
    mapping(uint256 => mapping(uint8 => uint8)) public nonWorkingSlotsFilled;
    mapping(uint256 => mapping(uint8 => uint256)) public nonWorkingUpgradePlacement;
    mapping(uint256 => uint8) public nonWorkingUnlockedSlot;
    mapping(uint256 => uint256) public nonWorkingBlockedFunding;
    mapping(uint256 => bool) public nonWorkingFinished;
    mapping(uint256 => uint256) public nonWorkingEarned;
    uint256 public nonWorkingFirstLevelReserve;
    uint256 public nonWorkingUpperLevelReserve;
    uint256 public nonWorkingAssuranceReserve;

    struct SlotQueue {
        uint256[] members;
        uint256 head;
        uint256 unplaced;
    }

    mapping(uint8 => SlotQueue) private queues;

    event NonWorkingPlaced(uint256 indexed entrantId, uint256 indexed receiverId, uint8 indexed slot, uint8 seat, uint256 amount);
    event NonWorkingSlotCompleted(uint256 indexed memberId, uint8 indexed slot, uint256 turnover);
    event NonWorkingReward(uint256 indexed receiverId, uint256 indexed memberId, uint8 indexed slot, uint256 amount);
    event NonWorkingUpgrade(uint256 indexed memberId, uint8 indexed slot, uint256 funded, uint256 required);

    error InvalidNonWorkingSlot();

    function nonWorkingSlotCapacity(uint8 slot) public pure returns (uint8) {
        if (slot == 0 || slot > LAST_NON_WORKING_SLOT) revert InvalidNonWorkingSlot();
        return slot + 1;
    }

    function nonWorkingPlan(uint8 slot)
        public pure returns (uint256 entry, uint256 retained, uint256 income, uint256 uplineShare)
    {
        uint256 capacity = nonWorkingSlotCapacity(slot);
        uint256[15] memory prices = [
            uint256(9), 9, 18, 36, 72, 144, 288, 1152, 2304, 4608,
            9216, 18432, 36864, 73728, 147456
        ];
        entry = prices[slot - 1] * 1e6;
        if (slot == 15) retained = 294912e6;
        else retained = prices[slot] * 1e6;
        uint256 distributable = capacity * entry - retained;
        uplineShare = distributable / 10;
        income = distributable - 2 * uplineShare;
    }

    function nonWorkingSlotOne(uint256 memberId)
        external view returns (uint8 seats, uint256 placedUnder, uint256 queueHead, uint256 heldTurnover)
    {
        seats = nonWorkingSlotOneSeats[memberId];
        placedUnder = nonWorkingPlacedUnder[memberId];
        queueHead = nonWorkingQueueHead;
        heldTurnover = uint256(seats) * NON_WORKING_ALLOCATION;
    }

    function nonWorkingProgress(uint256 memberId)
        external view returns (uint8 activeSlot, uint8 filled, uint256 head, uint256 earned, uint256 blockedFunding, bool finished)
    {
        activeSlot = nonWorkingUnlockedSlot[memberId];
        if (activeSlot == 0) activeSlot = 1;
        filled = activeSlot == 1 ? nonWorkingSlotOneSeats[memberId] : nonWorkingSlotsFilled[memberId][activeSlot];
        SlotQueue storage queue = queues[activeSlot];
        head = activeSlot == 1 ? nonWorkingQueueHead : (queue.head < queue.members.length ? queue.members[queue.head] : 0);
        return (activeSlot, filled, head, nonWorkingEarned[memberId], nonWorkingBlockedFunding[memberId], nonWorkingFinished[memberId]);
    }

    function _registerNonWorkingEntry(uint256 entrantId) internal {
        uint256 receiverId = nonWorkingQueueHead;
        uint8 seat = ++nonWorkingSlotOneSeats[receiverId];
        nonWorkingPlacedUnder[entrantId] = receiverId;
        nonWorkingReserve += NON_WORKING_ALLOCATION;
        emit NonWorkingPlaced(entrantId, receiverId, 1, seat, NON_WORKING_ALLOCATION);

        if (seat == nonWorkingSlotCapacity(1)) {
            nonWorkingQueueHead = receiverId + 1;
            _completeNonWorking(receiverId, 1);
        }
    }

    function _queueNonWorkingUpgrade(uint256 memberId, uint8 slot) private {
        SlotQueue storage queue = queues[slot];
        bool hasReceiver = queue.head < queue.members.length;
        queue.members.push(memberId);
        if (!hasReceiver) {
            // The first funded entry waits for another eligible ID instead of filling its own seat.
            queue.unplaced = memberId;
            return;
        }
        uint256 receiverId = queue.members[queue.head];
        if (queue.unplaced != 0) {
            uint256 pending = queue.unplaced;
            queue.unplaced = 0;
            _placeNonWorkingUpgrade(pending, memberId, slot, queue);
        }
        _placeNonWorkingUpgrade(memberId, receiverId, slot, queue);
    }

    function _placeNonWorkingUpgrade(uint256 entrantId, uint256 receiverId, uint8 slot, SlotQueue storage queue) private {
        uint8 seat = ++nonWorkingSlotsFilled[receiverId][slot];
        nonWorkingUpgradePlacement[entrantId][slot] = receiverId;
        (uint256 price,,,) = nonWorkingPlan(slot);
        emit NonWorkingPlaced(entrantId, receiverId, slot, seat, price);
        if (seat == nonWorkingSlotCapacity(slot)) {
            ++queue.head;
            _completeNonWorking(receiverId, slot);
        }
    }

    function _completeNonWorking(uint256 memberId, uint8 slot) private {
        (uint256 price, uint256 retained, uint256 income, uint256 share) = nonWorkingPlan(slot);
        emit NonWorkingSlotCompleted(memberId, slot, uint256(nonWorkingSlotCapacity(slot)) * price);
        _recordNonWorkingReward(memberId, memberId, slot, income);
        uint256 sponsorId = _nonWorkingSponsorId(memberId);
        if (sponsorId == 0) {
            nonWorkingFirstLevelReserve += share;
            nonWorkingCompletedReserve += share;
        } else {
            _recordNonWorkingReward(sponsorId, memberId, slot, share);
        }
        _allocateNonWorkingUpperLevels(memberId, slot, sponsorId, share);

        if (slot == LAST_NON_WORKING_SLOT) {
            nonWorkingFinished[memberId] = true;
            nonWorkingAssuranceReserve += retained;
            _onNonWorkingAssuranceFunded(retained);
            nonWorkingCompletedReserve += retained;
            return;
        }

        uint8 nextSlot = slot + 1;
        (uint256 required,,,) = nonWorkingPlan(nextSlot);
        emit NonWorkingUpgrade(memberId, nextSlot, retained, required);
        if (retained < required) {
            nonWorkingBlockedFunding[memberId] = retained;
            nonWorkingCompletedReserve += retained;
            return;
        }
        nonWorkingUnlockedSlot[memberId] = nextSlot;
        if (nextSlot == LAST_NON_WORKING_SLOT) _onNonWorkingAssuranceReached(memberId);
        _queueNonWorkingUpgrade(memberId, nextSlot);
    }

    function _allocateNonWorkingUpperLevels(uint256 memberId, uint8 slot, uint256 sponsorId, uint256 share) private {
        uint256 perUpline = share / 4;
        uint256 remaining = share;
        for (uint8 depth = 2; depth <= 5 && sponsorId != 0; ++depth) {
            sponsorId = _nonWorkingSponsorId(sponsorId);
            if (sponsorId != 0) {
                _recordNonWorkingReward(sponsorId, memberId, slot, perUpline);
                remaining -= perUpline;
            }
        }
        // Hold missing shares and any fractional token units without reallocating them.
        nonWorkingUpperLevelReserve += remaining;
        nonWorkingCompletedReserve += remaining;
    }

    function _recordNonWorkingReward(uint256 receiverId, uint256 memberId, uint8 slot, uint256 amount) private {
        nonWorkingReserve -= amount;
        nonWorkingEarned[receiverId] += amount;
        _creditNonWorkingReward(receiverId, amount);
        emit NonWorkingReward(receiverId, memberId, slot, amount);
    }

    function _nonWorkingSponsorId(uint256 memberId) internal view virtual returns (uint256);
    function _creditNonWorkingReward(uint256 memberId, uint256 amount) internal virtual;
    function _onNonWorkingAssuranceReached(uint256 memberId) internal virtual;
    function _onNonWorkingAssuranceFunded(uint256 amount) internal virtual;
}
