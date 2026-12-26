// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EncoreBook} from "src/EncoreBook.sol";
import {Stage} from "test/support/Stage.sol";

/// Who is alive, and who says so.
contract RollCallTest is Stage {
    function test_theLivingAnswer() public {
        address[] memory tokens = _cast(20);
        assertEq(book.living(0, _now()), (1 << 20) - 1);
        assertEq(book.lastCall(0), _now());

        _tradeTo(tokens[3], RAISE / 4);
        _tradeTo(tokens[7], RAISE / 4);
        skip(DAY);
        book.rollCall(0);
        assertEq(book.living(0, _now()), ((1 << 20) - 1) ^ (1 << 3) ^ (1 << 7));
        assertEq(book.crowd(0, _now()).length, 18 * 96);
    }

    /// A coin that comes back to life is back at the next roll call.
    function test_backFromTheDead() public {
        address[] memory tokens = _cast(17);
        _tradeTo(tokens[0], RAISE / 4);
        skip(DAY);
        book.rollCall(0);
        assertFalse(_alive(0));
        _tradeTo(tokens[0], RAISE);
        skip(DAY);
        book.rollCall(0);
        assertTrue(_alive(0));
    }

    /// Calling more often changes nothing: a coin is looked at once a day, so an hour cannot be picked for it.
    function test_eachCoinIsLookedAtOnceADay() public {
        address[] memory tokens = _cast(17);
        uint256 first = _now();
        _tradeTo(tokens[0], RAISE / 5);
        skip(DAY - 1);
        book.rollCall(0);
        assertEq(book.living(0, _now()), book.living(0, first));
        skip(1);
        book.rollCall(0);
        assertFalse(_alive(0));

        // and the other way round: it cannot be pumped up for a minute to be called alive
        _tradeTo(tokens[0], RAISE * 50);
        skip(60);
        book.rollCall(0);
        assertFalse(_alive(0));
        _tradeTo(tokens[0], RAISE / 5);
        skip(DAY - 60);
        book.rollCall(0);
        assertFalse(_alive(0));
    }

    /// The trial is an average over a month. Whether a coin is alive now shows a day later.
    function test_aNewCoinWaitsForADay() public {
        _cast(16);
        address late = _coin(16);
        address dead = _coin(17);
        book.begin(late);
        book.begin(dead);
        skip(TRIAL);
        _enter(16, late);
        _enter(17, dead);
        _tradeTo(dead, RAISE / 5);
        book.rollCall(0);
        assertEq(book.living(0, _now()), 0xffff);
        skip(DAY);
        book.rollCall(0);
        assertEq(book.living(0, _now()), 0x1ffff);
    }

    /// Nobody has called for a hundred days. One call is enough, and the dead do not answer it.
    function test_afterALongSilence() public {
        address[] memory tokens = _cast(17);
        skip(50 days);
        _tradeTo(tokens[5], RAISE / 5);
        skip(50 days);
        book.rollCall(0);
        assertEq(book.living(0, _now()), 0x1ffff ^ (1 << 5));
    }

    /// The 257th coin opens a second page. Its crowd is its own.
    function test_theSecondPage() public {
        vm.expectRevert(EncoreBook.NoSuchPage.selector);
        book.rollCall(0);
        address[] memory tokens = _cast(256 + 18);
        assertEq(book.living(0, _now()), type(uint256).max);
        assertEq(book.living(1, _now()), 0);
        uint256 before = gasleft();
        book.rollCall(1);
        emit log_named_uint("gas for a roll call of 18", before - gasleft());
        assertEq(book.living(1, _now()), (1 << 18) - 1);
        assertEq(book.crowd(1, _now()).length, 18 * 96);
        vm.expectRevert(EncoreBook.NoSuchPage.selector);
        book.rollCall(2);

        _tradeTo(tokens[1], RAISE / 5);
        _tradeTo(tokens[256], RAISE / 5);
        skip(DAY);
        before = gasleft();
        book.rollCall(0);
        emit log_named_uint("gas for a roll call of 256", before - gasleft());
        assertEq(book.living(0, _now()), type(uint256).max - 2);
        book.rollCall(1);
        assertEq(book.living(1, _now()), (1 << 18) - 2);
        (address[] memory names, bytes[] memory keys) = book.lines(255, 257);
        assertEq(names[1], tokens[256]);
        assertEq(keys[0], _key(255));
    }

    function test_noCrowdNoHiding() public {
        _cast(15);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.CrowdTooSmall.selector);
        book.crowd(0, time);
        vm.expectRevert(EncoreBook.CrowdTooSmall.selector);
        book.crowd(3, time);
    }
}
