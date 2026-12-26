// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Create2} from "@openzeppelin/contracts/utils/Create2.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IOpenFourCustomDataModule} from "src/openfour/interfaces/IOpenFourCustomDataModule.sol";
import {OpenFourTypes} from "src/openfour/libraries/OpenFourTypes.sol";

/// @title A stand-in for OpenFour and PancakeSwap
/// @notice For tests, and for the rehearsal on the page. It keeps the two promises the book relies on: it remembers
///         who made a coin, and when a coin graduates it opens a pool whose shares nobody can take out. There is no
///         trading on a curve. The real ones are used in test/fork.
contract StandIn {
    /// @dev The same getter as OpenFourCore's.
    mapping(address token => OpenFourTypes.RuntimeConfig) public tokens;
    mapping(address => mapping(address => address)) public getPair;
    address public wrappedNative = address(0xB0B);

    uint256 private constant SUPPLY = 1e27;

    /// @param module the custom-data module of the preset, or zero
    /// @param requestId with the maker, decides the coin's address
    function create(address module, bytes calldata params, uint256 requestId, uint256 raise, address money)
        external
        returns (address token)
    {
        token = address(new StandInCoin{salt: _salt(requestId, msg.sender)}());
        address data;
        if (module != address(0)) {
            data = Clones.clone(module);
            IOpenFourCustomDataModule(data).init(token, address(this), params, "1");
        }
        OpenFourTypes.RuntimeConfig storage c = tokens[token];
        c.creator = msg.sender;
        c.token = token;
        c.maxSupply = SUPPLY;
        c.raiseAmount = raise;
        c.quoteAsset = money;
        c.customData = data;
        c.createBlock = block.number;
        c.exists = true;
    }

    function addressOf(uint256 requestId, address maker) external view returns (address) {
        return Create2.computeAddress(_salt(requestId, maker), keccak256(type(StandInCoin).creationCode));
    }

    /// @notice The coin sold out. As on OpenFour, 98% of the raise and a fifth of the supply go into its pool.
    function graduate(address token) external returns (StandInPool pool) {
        OpenFourTypes.RuntimeConfig storage c = tokens[token];
        pool = new StandInPool(token, c.quoteAsset, SUPPLY / 5, c.raiseAmount * 98 / 100);
        getPair[token][c.quoteAsset] = getPair[c.quoteAsset][token] = address(pool);
        if (c.customData != address(0)) {
            OpenFourTypes.MigrateHookContext memory ctx;
            ctx.token = token;
            IOpenFourCustomDataModule(c.customData).onMigrate(ctx);
        }
    }

    function _salt(uint256 requestId, address maker) private pure returns (bytes32) {
        return keccak256(abi.encode(requestId, maker));
    }
}

/// @notice Not a token you could trade. The pool below moves by itself.
contract StandInCoin {
    uint256 public constant totalSupply = 1e27;
}

/// @notice A pool that keeps x · y and adds up its price over time, the way PancakeSwap's V2 pools do.
contract StandInPool {
    address public token0;
    address public token1;
    uint256 public price0CumulativeLast;
    uint256 public price1CumulativeLast;
    mapping(address => uint256) public balanceOf;

    uint112 private _reserve0;
    uint112 private _reserve1;
    uint32 private _time;

    constructor(address token, address money, uint256 coins, uint256 amount) {
        bool first = token < money;
        (token0, token1) = first ? (token, money) : (money, token);
        (_reserve0, _reserve1) = first ? (uint112(coins), uint112(amount)) : (uint112(amount), uint112(coins));
        _time = uint32(block.timestamp);
        balanceOf[address(0xdEaD)] = Math.sqrt(coins * amount);
    }

    function getReserves() external view returns (uint112, uint112, uint32) {
        return (_reserve0, _reserve1, _time);
    }

    /// @notice Somebody trades until the pool holds this much money.
    function tradeTo(address money, uint256 amount) external {
        unchecked {
            uint256 passed = uint32(block.timestamp) - _time;
            price0CumulativeLast += (uint256(_reserve1) << 112) / _reserve0 * passed;
            price1CumulativeLast += (uint256(_reserve0) << 112) / _reserve1 * passed;
        }
        uint256 other = uint256(_reserve0) * _reserve1 / amount;
        (_reserve0, _reserve1) = money == token0 ? (uint112(amount), uint112(other)) : (uint112(other), uint112(amount));
        _time = uint32(block.timestamp);
    }

    /// @notice Shares that were not burned.
    function mint(address to, uint256 shares) external {
        balanceOf[to] += shares;
    }
}
