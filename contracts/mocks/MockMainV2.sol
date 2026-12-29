// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {DigitalFutureMain} from "../DigitalFutureMain.sol";

/// @dev Test-only upgrade. Inherits the complete V1 initializer unchanged.
/// @custom:oz-upgrades-unsafe-allow missing-initializer
contract MockMainV2 is DigitalFutureMain {
    uint256 public versionMarker;

    function initializeV2() external onlyOwner reinitializer(2) {
        versionMarker = 2;
    }
}
