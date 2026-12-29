// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {EncoreBook} from "src/EncoreBook.sol";
import {IClassicLauncher, IPairs} from "src/interfaces/IFourMeme.sol";
import {IOpenFourCore} from "src/openfour/interfaces/IOpenFourCore.sol";
import {LiveChain} from "test/support/LiveChain.sol";
import {Prover} from "test/support/Prover.sol";

/// Real coins of both of Four.meme's launchers, on a copy of BNB Chain. Nothing is sent to the chain.
contract MainnetForkTest is LiveChain {
    address constant OPEN_FOUR = 0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3;
    address constant TOKEN_MANAGER_2 = 0x5c952063c7fc8610FFDB798152D69F0B9550762b;
    IPairs constant PANCAKE = IPairs(0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73);
    address constant WBNB = 0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c;
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    address constant WEB3 = 0x0143116EF281200D6729055d956c9b904D4d4444;
    address constant JEPA = 0x617c1731A0e0FDe2223edE1baC0A8491352AfFFF;
    address constant AIR = 0x610FF73ca3e9348ba45aE9f26EaA173b178eFFFf;

    EncoreBook book;

    function setUp() public {
        copy(vm.envOr("BSC_RPC", string("https://bsc-rpc.publicnode.com")));
        address[] memory monies = new address[](1);
        uint256[] memory floors = new uint256[](1);
        (monies[0], floors[0]) = (WBNB, 5 ether);
        IOpenFourCore core = IOpenFourCore(OPEN_FOUR);
        IClassicLauncher classic = IClassicLauncher(TOKEN_MANAGER_2);
        book = new EncoreBook(core, classic, PANCAKE, 30 days, 1 days, monies, floors);
    }

    function test_aCoinOfTheOlderLauncher() public {
        _aMonthFromNow(WEB3);
    }

    function test_aCoinOfOpenFour() public {
        _aMonthFromNow(JEPA);
    }

    /// In December 2026 nearly every one of this coin's coins was back in its pool.
    function test_aCoinThatDied() public {
        _aMonthFromNow(AIR);
    }

    /// Its maker can enter a coin if its pool stays as it is today, and only if most coins are not in there.
    function _aMonthFromNow(address token) private {
        (address maker, address money) = book.facts(token);
        assertTrue(maker != address(0));
        assertEq(money, WBNB);
        book.begin(token);
        vm.warp(vm.getBlockTimestamp() + 30 days);

        // An average over a month in which nobody traded is what the pool holds, but for the fees it has earned.
        address pair = PANCAKE.getPair(token, WBNB);
        uint256 burned = IERC20(pair).balanceOf(DEAD) * 1e18 / IERC20(pair).totalSupply();
        (uint256 heldMoney, uint256 heldCoins) = book.held(token);
        _justBelow(heldMoney, IERC20(WBNB).balanceOf(pair) * burned / 1e18);
        _justBelow(heldCoins, IERC20(token).balanceOf(pair) * burned / 1e18);
        emit log_named_decimal_uint("BNB in the burned pool", heldMoney, 18);
        emit log_named_uint("percent of all coins in it", heldCoins * 100 / IERC20(token).totalSupply());

        bool alive = heldMoney >= 5 ether && heldCoins <= IERC20(token).totalSupply() / 2;
        bytes memory key = Prover.publicKey(12345);
        vm.prank(maker);
        if (!alive) vm.expectRevert(EncoreBook.NotAlive.selector);
        book.enter(token, key);
    }

    function _justBelow(uint256 held, uint256 real) private pure {
        assertLe(held, real);
        assertGe(held, real * 3 / 4);
    }
}
