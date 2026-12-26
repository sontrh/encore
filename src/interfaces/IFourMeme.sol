// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice What we read from Four.meme's older launcher, TokenManager2. It has made over two million coins.
interface IClassicLauncher {
    function _tokenInfos(address token)
        external
        view
        returns (
            address base,
            address quote, // zero for BNB
            uint256 template,
            uint256 totalSupply,
            uint256 maxOffers,
            uint256 maxRaising,
            uint256 launchTime,
            uint256 offers,
            uint256 funds,
            uint256 lastPrice,
            uint256 K,
            uint256 T,
            uint256 status
        );

    function _tokenInfoExs(address token) external view returns (address creator, address founder, uint256 reserves);
}

/// @notice PancakeSwap's V2 factory.
interface IPairs {
    function getPair(address a, address b) external view returns (address);
}

/// @notice A PancakeSwap V2 pool.
interface IPair {
    function token0() external view returns (address);
    function balanceOf(address owner) external view returns (uint256);
    function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 time);
    function price0CumulativeLast() external view returns (uint256);
    function price1CumulativeLast() external view returns (uint256);
}
