// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {DigitalFutureMembership} from "../DigitalFutureMembership.sol";

/// @dev Test fixture for matrix progress and legacy reserves.
contract MockClubProgress is DigitalFutureMembership {
    constructor(IERC20Metadata token, address genesis) initializer {
        _initializeMembership(token, genesis);
    }

    function seedLegacyIncome(address member) external {
        directLiability += 5e6;
        workingLiability += 8e6;
        workingClaimable[member] += 8e6;
        claimable[member] += 13e6;
    }

    function seedLegacyFirstSeat(address member) external {
        workingSeats[member][1] = 1;
        workingReserve += WORKING_ALLOCATION;
    }

    function setMatrixProgress(address member, uint8 level, uint8 slot) external {
        workingLevel[member] = level;
        nonWorkingUnlockedSlot[members[member].id] = slot;
    }
}
