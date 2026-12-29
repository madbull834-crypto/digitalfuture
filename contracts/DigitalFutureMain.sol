// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {Ownable2StepUpgradeable} from "@openzeppelin/contracts-upgradeable/access/Ownable2StepUpgradeable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {DigitalFuturePools} from "./DigitalFuturePools.sol";

/// @notice Single UUPS entry point for membership, matrices, clubs and all seven pools.
contract DigitalFutureMain is DigitalFuturePools, Ownable2StepUpgradeable, UUPSUpgradeable {
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(IERC20Metadata token, address genesis, address upgradeOwner) external initializer {
        _initializeMembership(token, genesis);
        _initializePools();
        __Ownable_init(upgradeOwner);
        __Ownable2Step_init();
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}
}
