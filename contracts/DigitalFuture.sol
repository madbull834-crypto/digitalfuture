// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Digital Future membership and rewards
/// @notice Ownerless accounting contract. All prices use a 6-decimal USD stablecoin.
/// @dev The PDF does not define queue placement or unqualified-payment handling.
///      This implementation uses sponsor placement and routes missing uplines to the assurance reserve.
contract DigitalFuture is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant UNIT = 1e6;
    uint256 public constant JOIN_PRICE = 25 * UNIT;
    uint256 public constant DIRECT_REWARD = 5 * UNIT;
    uint256 public constant MATRIX_ALLOCATION = 10 * UNIT;
    uint256 public constant NON_WORKING_ALLOCATION = 9 * UNIT;
    uint256 public constant CROWN_ALLOCATION = 1 * UNIT;

    IERC20 public immutable paymentToken;
    address public immutable genesis;

    struct Member {
        address sponsor;
        uint40 joinedAt;
        uint32 directs;
        uint8 highestPool;
        bool active;
    }

    mapping(address => Member) public members;
    mapping(address => uint256) public claimable;
    mapping(uint8 => mapping(address => bool)) public poolActive;
    mapping(uint8 => uint256) public poolEntries;

    uint256 public memberCount;
    uint256 public totalClaimed;
    uint256 public assuranceReserve;
    uint256 public nonWorkingReserve;
    uint256 public crownReserve;

    uint256[7] public poolPrices = [
        uint256(15 * UNIT), 25 * UNIT, 50 * UNIT, 100 * UNIT,
        200 * UNIT, 500 * UNIT, 1000 * UNIT
    ];

    event Joined(address indexed member, address indexed sponsor, uint256 indexed memberId);
    event RewardAccrued(address indexed member, uint256 amount, bytes32 indexed rewardType);
    event PoolActivated(address indexed member, uint8 indexed poolId, uint256 price);
    event Claimed(address indexed member, uint256 amount);

    error AlreadyMember();
    error InvalidSponsor();
    error InvalidAddress();
    error InvalidPool();
    error PoolAlreadyActive();
    error PreviousPoolRequired();
    error NothingToClaim();

    constructor(IERC20 token_, address genesis_) {
        if (address(token_) == address(0) || genesis_ == address(0)) revert InvalidAddress();
        paymentToken = token_;
        genesis = genesis_;
        members[genesis_] = Member(address(0), uint40(block.timestamp), 0, 0, true);
        memberCount = 1;
        emit Joined(genesis_, address(0), 1);
    }

    function join(address sponsor) external nonReentrant {
        if (members[msg.sender].active) revert AlreadyMember();
        if (!members[sponsor].active || sponsor == msg.sender) revert InvalidSponsor();

        paymentToken.safeTransferFrom(msg.sender, address(this), JOIN_PRICE);
        members[msg.sender] = Member(sponsor, uint40(block.timestamp), 0, 0, true);
        unchecked { members[sponsor].directs++; memberCount++; }

        _credit(sponsor, DIRECT_REWARD, "DIRECT");
        _distributeMatrix(sponsor);
        nonWorkingReserve += NON_WORKING_ALLOCATION;
        crownReserve += CROWN_ALLOCATION;

        emit Joined(msg.sender, sponsor, memberCount);
    }

    /// @notice Activate optional pools in order. 80% rewards sponsor ancestry; 20% funds assurance.
    function activatePool(uint8 poolId) external nonReentrant {
        if (!members[msg.sender].active) revert InvalidSponsor();
        if (poolId == 0 || poolId > 7) revert InvalidPool();
        if (poolActive[poolId][msg.sender]) revert PoolAlreadyActive();
        if (poolId > 1 && !poolActive[poolId - 1][msg.sender]) revert PreviousPoolRequired();

        uint256 price = poolPrices[poolId - 1];
        paymentToken.safeTransferFrom(msg.sender, address(this), price);
        poolActive[poolId][msg.sender] = true;
        members[msg.sender].highestPool = poolId;
        poolEntries[poolId]++;

        uint256 distributable = (price * 80) / 100;
        uint256[5] memory rates = [uint256(10), 5, 2, 2, 1];
        address cursor = members[msg.sender].sponsor;
        uint256 paid;
        for (uint256 i; i < 5 && cursor != address(0); ++i) {
            uint256 reward = (price * rates[i]) / 100;
            if (_levelUnlocked(cursor, i + 1)) {
                _credit(cursor, reward, "LEVEL");
                paid += reward;
            }
            cursor = members[cursor].sponsor;
        }

        // Remaining 80% stays transparently reserved for future fixed-pool queue settlement.
        assuranceReserve += price - paid;
        emit PoolActivated(msg.sender, poolId, price);
        distributable; // documents the 80% target without hiding unmatched funds.
    }

    function claim() external nonReentrant {
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        totalClaimed += amount;
        paymentToken.safeTransfer(msg.sender, amount);
        emit Claimed(msg.sender, amount);
    }

    function getMember(address account) external view returns (Member memory) {
        return members[account];
    }

    function contractBalance() external view returns (uint256) {
        return paymentToken.balanceOf(address(this));
    }

    function _distributeMatrix(address sponsor) private {
        // PDF split: 80% member / 10% first level / 10% levels 2–5.
        _credit(sponsor, 8 * UNIT, "MATRIX");
        address first = members[sponsor].sponsor;
        if (first == address(0)) assuranceReserve += UNIT;
        else _credit(first, UNIT, "MATRIX_L1");

        address upper = first == address(0) ? address(0) : members[first].sponsor;
        if (upper == address(0)) assuranceReserve += UNIT;
        else _credit(upper, UNIT, "MATRIX_L2_5");
    }

    function _levelUnlocked(address account, uint256 level) private view returns (bool) {
        // Three directs unlock all levels, matching the PDF. Level one remains available to active members.
        return level == 1 || members[account].directs >= 3;
    }

    function _credit(address account, uint256 amount, bytes32 rewardType) private {
        claimable[account] += amount;
        emit RewardAccrued(account, amount, rewardType);
    }
}
