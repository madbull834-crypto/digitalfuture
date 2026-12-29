// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {DigitalFutureMembership} from "../DigitalFutureMembership.sol";

/// @dev Test fixture for the Level 15 eligibility boundary.
contract MockClubProgress is DigitalFutureMembership {
    constructor(IERC20Metadata token, address genesis) initializer {
        _initializeMembership(token, genesis);
    }

    function setMatrixProgress(address member, uint8 level, uint8 slot) external {
        workingLevel[member] = level;
        nonWorkingUnlockedSlot[members[member].id] = slot;
    }
}
