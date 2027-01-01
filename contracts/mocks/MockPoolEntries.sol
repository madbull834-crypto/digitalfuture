// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {DigitalFuturePools} from "../DigitalFuturePools.sol";

/// @dev Test fixture simulating funded downline upgrades without constructing
/// seven generations of qualifying teams. Never used by DigitalFutureMain.
contract MockPoolEntries is DigitalFuturePools {
    constructor(IERC20Metadata token, address genesis) initializer {
        _initializeMembership(token, genesis);
        _initializePools();
    }

    function seedUpgrade(uint8 poolId) external {
        require(poolId > 1 && highestPool[msg.sender] + 1 == poolId);
        uint256 price = poolPrice(poolId);
        require(paymentToken.transferFrom(msg.sender, address(this), price));
        _activate(msg.sender, poolId, price);
        _processUpgrade(poolId);
    }
}
