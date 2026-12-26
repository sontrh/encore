// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EncoreBook} from "src/EncoreBook.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Stage} from "test/support/Stage.sol";
import {StandInPool} from "test/support/StandIn.sol";

/// How a coin gets into the book, and what keeps it out.
contract TrialTest is Stage {
    function test_aCoinThatLived() public {
        address token = _coin(1);
        book.begin(token);
        skip(TRIAL);
        (uint256 money, uint256 own) = book.held(token);
        assertApproxEqRel(money, RAISE * 98 / 100, 1e9);
        assertApproxEqRel(own, 2e26, 1e9);
        _enter(1, token);

        (uint256 entered, uint256 vouched) = book.count();
        assertEq(entered, 1);
        assertEq(vouched, 0);
        assertEq(book.roll(0), token);
        (address[] memory tokens, bytes[] memory keys) = book.lines(0, 1);
        assertEq(tokens[0], token);
        assertEq(keys[0], _key(1));
    }

    function test_onlyAfterTheTrial() public {
        address token = _coin(1);
        _refuse(1, token, EncoreBook.TooEarly.selector);
        book.begin(token);
        skip(TRIAL - 1);
        _refuse(1, token, EncoreBook.TooEarly.selector);
        skip(1);
        _enter(1, token);
    }

    function test_onlyItsMakerEntersACoin() public {
        address token = _coin(1);
        book.begin(token);
        skip(TRIAL);
        bytes memory key = _key(2);
        vm.prank(_maker(2));
        vm.expectRevert(EncoreBook.NotYourCoin.selector);
        book.enter(token, key);
    }

    function test_oncePerCoin() public {
        address token = _coin(1);
        book.begin(token);
        skip(TRIAL);
        _enter(1, token);
        bytes memory key = _key(2);
        vm.prank(_maker(1));
        vm.expectRevert(EncoreBook.AlreadyEntered.selector);
        book.enter(token, key);
        vm.prank(_maker(1));
        vm.expectRevert(EncoreBook.AlreadyEntered.selector);
        book.begin(token);
    }

    /// Two coins with one key would be one record that looks like two.
    function test_oncePerKey() public {
        vm.startPrank(_maker(1));
        address one = four.create(address(0), "", 1, RAISE, usd);
        address two = four.create(address(0), "", 2, RAISE, usd);
        vm.stopPrank();
        four.graduate(one);
        four.graduate(two);
        book.begin(one);
        book.begin(two);
        skip(TRIAL);
        _enter(1, one);
        _refuse(1, two, EncoreBook.BadKey.selector);
        bytes memory key = _key(2);
        vm.prank(_maker(1));
        book.enter(two, key);
    }

    function test_onlyRealKeys() public {
        address token = _coin(1);
        book.begin(token);
        skip(TRIAL);
        bytes memory key = _key(1);
        bytes[4] memory bad;
        bad[0] = new bytes(96); // infinity
        bad[1] = abi.encodePacked(key, bytes1(0));
        bad[2] = bytes.concat(key);
        bad[2][95] ^= 0x01; // off the curve
        // On the curve, but outside the group: x = 4, y = sqrt(4^3 + 4).
        bad[3] =
            hex"0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000040a989badd40d6212b33cffc3f3763e9bc760f988c9926b26da9dd85e928483446346b8ed00e1de5d5ea93e354abe706c";
        for (uint256 i; i < 4; ++i) {
            vm.prank(_maker(1));
            vm.expectRevert(EncoreBook.BadKey.selector);
            book.enter(token, bad[i]);
        }
        _enter(1, token);
    }

    /// Everybody sold. There is still money in the pool, a fifth of the raise can never leave it, but nearly all of
    /// the coins are back in there too.
    function test_aDeadCoinStaysOut() public {
        address token = _coin(1);
        book.begin(token);
        skip(2 days);
        _tradeTo(token, FLOOR);
        skip(TRIAL - 2 days);
        (uint256 money, uint256 own) = book.held(token);
        assertGt(money, FLOOR);
        assertGt(own, 7e26);
        _refuse(1, token, EncoreBook.NotAlive.selector);
    }

    /// Nobody sold, but there was never any money in it.
    function test_aCoinWithoutMoneyStaysOut() public {
        vm.prank(_maker(1));
        address token = four.create(address(0), "", 1, FLOOR, usd);
        four.graduate(token);
        book.begin(token);
        skip(TRIAL);
        (uint256 money, uint256 own) = book.held(token);
        assertApproxEqRel(money, FLOOR * 98 / 100, 1e9);
        assertLt(own, 5e26);
        _refuse(1, token, EncoreBook.NotAlive.selector);
    }

    /// The maker of a dead coin pumps its pool up, a hundredfold and for a third of the trial. It is no use: good
    /// times cannot make up for bad ones.
    function test_pumpingThePoolGainsNothing() public {
        address token = _coin(1);
        book.begin(token);
        _tradeTo(token, FLOOR);
        skip(20 days);
        _tradeTo(token, RAISE * 100);
        skip(10 days);
        _refuse(1, token, EncoreBook.NotAlive.selector);
    }

    /// And a bad day does not undo a good month.
    function test_aBadDayIsForgiven() public {
        address token = _coin(1);
        book.begin(token);
        skip(15 days);
        _tradeTo(token, RAISE / 5);
        skip(1 days);
        _tradeTo(token, RAISE);
        skip(14 days);
        _enter(1, token);
    }

    /// After a bad start the maker can begin again. Nobody else can: it would throw good days away.
    function test_onlyItsMakerBeginsAgain() public {
        address token = _coin(1);
        book.begin(token);
        _tradeTo(token, RAISE / 5);
        skip(10 days);
        _tradeTo(token, RAISE);
        vm.expectRevert(EncoreBook.NotYourCoin.selector);
        book.begin(token);
        vm.prank(_maker(1));
        book.begin(token);
        skip(TRIAL - 1);
        _refuse(1, token, EncoreBook.TooEarly.selector);
        skip(1);
        _enter(1, token);
    }

    // ── which coins ──

    function test_strangersToFourMeme() public {
        vm.expectRevert(EncoreBook.UnknownCoin.selector);
        book.begin(address(0x1234));
    }

    function test_onlyGraduatesHaveAPool() public {
        vm.prank(_maker(1));
        address token = four.create(address(0), "", 1, RAISE, usd);
        vm.expectRevert(EncoreBook.NoPool.selector);
        book.begin(token);
    }

    function test_moneyNobodyKnows() public {
        address token = four.create(address(0), "", 1, RAISE, address(0xBAD));
        four.graduate(token);
        vm.expectRevert(EncoreBook.MoneyNotAccepted.selector);
        book.begin(token);
    }

    /// Four.meme's older launcher keeps its coins elsewhere, and writes BNB as zero.
    function test_coinsOfTheOlderLauncher() public {
        address token = address(0x4444);
        classic.set(token, address(0), _maker(1));
        (address maker, address money) = book.facts(token);
        assertEq(maker, _maker(1));
        assertEq(money, four.wrappedNative());

        classic.set(token, usd, _maker(1));
        (, money) = book.facts(token);
        assertEq(money, usd);
    }

    // ── what the pool holds ──

    /// A supply too big for its place must not wrap around to a small one.
    function test_anAbsurdSupplyIsRefused() public {
        address token = _coin(1);
        vm.mockCall(token, abi.encodeWithSignature("totalSupply()"), abi.encode(2 ** 129));
        vm.expectRevert("SafeCast: value doesn't fit in 128 bits");
        book.begin(token);
        vm.mockCall(token, abi.encodeWithSignature("totalSupply()"), abi.encode(2 ** 129 - 1));
        book.begin(token);
    }

    /// Shares that somebody can take out again do not count.
    function test_onlyTheBurnedPartCounts() public {
        address token = _coin(1);
        book.begin(token);
        skip(1 days);
        (uint256 money, uint256 own) = book.held(token);
        _pool(token).mint(_maker(1), 1e30);
        (uint256 moneyNow, uint256 ownNow) = book.held(token);
        assertEq(moneyNow, money);
        assertEq(ownNow, own);
        _pool(token).mint(DEAD, _pool(token).balanceOf(DEAD));
        (moneyNow, ownNow) = book.held(token);
        assertApproxEqAbs(moneyNow, 2 * money, 1);
        assertApproxEqAbs(ownNow, 2 * own, 1);
    }

    /// The book's reading against the same average worked out by hand, over any run of prices, for a coin on either
    /// side of its pair.
    function testFuzz_theAverage(bool side, uint256[6] memory money, uint256[6] memory time) public {
        address cash = side ? usd : eur;
        address token = four.create(address(0), "", 1, RAISE, cash);
        StandInPool pool = four.graduate(token);
        book.begin(token);
        uint256 k = 2e26 * (RAISE * 98 / 100);

        uint256 total;
        uint256 weighed; // the sum of time · coins²
        for (uint256 i; i < 6; ++i) {
            money[i] = bound(money[i], RAISE / 5, RAISE * 1000);
            time[i] = bound(time[i], 1, 10 days);
            pool.tradeTo(cash, money[i]);
            skip(time[i]);
            total += time[i];
            weighed += time[i] * (k / money[i]) ** 2;
        }
        uint256 coins = Math.sqrt(weighed / total);
        (uint256 heldMoney, uint256 heldCoins) = book.held(token);
        assertApproxEqRel(heldCoins, coins, 1e12);
        assertApproxEqRel(heldMoney, k / coins, 1e12);
    }
}
