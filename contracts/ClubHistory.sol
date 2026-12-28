// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Checkpoints} from "@openzeppelin/contracts/utils/structs/Checkpoints.sol";

/// @dev Historical deposits and eligibility, independent of any settlement policy.
library ClubHistory {
    using Checkpoints for Checkpoints.Trace256;

    error InvalidClubWindow();

    function add(Checkpoints.Trace256 storage trace, uint256 amount) internal {
        if (amount != 0) trace.push(block.timestamp, trace.latest() + amount);
    }

    /// @notice Deposits in [start, close). A deposit at the close belongs to the next period.
    function deposits(Checkpoints.Trace256 storage trace, uint256 start, uint256 close)
        internal view returns (uint256)
    {
        return beforeTime(trace, close) - beforeTime(trace, start);
    }

    function validateWindow(uint256 start, uint256 close) internal view {
        if (start >= close || close > block.timestamp) revert InvalidClubWindow();
    }

    function beforeTime(Checkpoints.Trace256 storage trace, uint256 time) internal view returns (uint256) {
        return time == 0 ? 0 : trace.upperLookup(time - 1);
    }
}
