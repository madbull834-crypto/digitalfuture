// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @dev Ownerless weekly closing and pull-based claims for one funded treasury.
library WeeklyClub {
    uint256 internal constant WEEK = 7 days;
    // Sunday 4 January 1970 at 06:29 UTC, corresponding to 11:59 IST.
    uint256 internal constant ANCHOR = 3 days + 6 hours + 29 minutes;
    uint8 internal constant CROWN_INDEX = 3;

    struct Period {
        bool closed;
        uint256[6] perMember;
        mapping(address => bool) claimed;
    }

    struct State {
        uint256 nextClose;
        uint256[6] carry;
        mapping(uint256 => Period) periods;
    }

    error ClubWeekStillOpen();
    error ClubWeekNotSettled();
    error ClubWeekAlreadyClaimed();
    error NoClubPayout();

    event ClubWeekSettled(uint256 indexed close, uint256[6] perMember, uint256[6] carry);

    function initialize(State storage state) internal {
        state.nextClose = ANCHOR + ((block.timestamp - ANCHOR) / WEEK + 1) * WEEK;
    }

    function settle(State storage state, uint256[6] memory deposits, uint256[6] memory counts) internal {
        uint256 close = state.nextClose;
        if (block.timestamp < close) revert ClubWeekStillOpen();
        Period storage period = state.periods[close];
        for (uint256 i; i < counts.length; ++i) {
            uint256 available = deposits[i] + state.carry[i];
            uint256 share = counts[i] == 0 ? 0 : available / counts[i];
            period.perMember[i] = share;
            state.carry[i] = available - share * counts[i];
        }
        period.closed = true;
        state.nextClose = close + WEEK;
        emit ClubWeekSettled(close, period.perMember, state.carry);
    }

    function preview(State storage state, address account, uint256 close, uint8 flags)
        internal view returns (uint256 diamond, uint256 crown, bool settled, bool claimed)
    {
        Period storage period = state.periods[close];
        for (uint8 i; i < period.perMember.length; ++i) {
            if ((flags & (uint8(1) << i)) == 0) continue;
            if (i == CROWN_INDEX) crown += period.perMember[i];
            else diamond += period.perMember[i];
        }
        return (diamond, crown, period.closed, period.claimed[account]);
    }

    function claim(State storage state, address account, uint256 close, uint8 flags)
        internal returns (uint256 diamond, uint256 crown)
    {
        bool settled;
        bool claimed;
        (diamond, crown, settled, claimed) = preview(state, account, close, flags);
        if (!settled) revert ClubWeekNotSettled();
        if (claimed) revert ClubWeekAlreadyClaimed();
        if (diamond + crown == 0) revert NoClubPayout();
        state.periods[close].claimed[account] = true;
    }

    function allocations(uint256 perWithdrawalClub, uint256 crown)
        internal pure returns (uint256[6] memory)
    {
        return [perWithdrawalClub, perWithdrawalClub, perWithdrawalClub, crown, perWithdrawalClub, perWithdrawalClub];
    }
}
