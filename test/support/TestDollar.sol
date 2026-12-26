// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Play money for the test network. Anybody can make some.
contract TestDollar is ERC20("Test Dollar", "tUSD") {
    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
