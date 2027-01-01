// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract TestnetUSDT is ERC20 {
    uint256 public constant CLAIM_AMOUNT = 100e6;
    mapping(address => bool) public claimed;
    error AlreadyClaimed();

    constructor() ERC20("Mock USDT", "mUSDT") {}

    function decimals() public pure override returns (uint8) { return 6; }

    function claim() external {
        if (claimed[msg.sender]) revert AlreadyClaimed();
        claimed[msg.sender] = true;
        _mint(msg.sender, CLAIM_AMOUNT);
    }
}
