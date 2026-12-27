// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EncoreBook} from "src/EncoreBook.sol";
import {OneOfMany} from "src/lib/OneOfMany.sol";
import {Prover} from "test/support/Prover.sol";
import {Stage} from "test/support/Stage.sol";

/// Masks that fall on a date, and masks that are taken off. Whether a seal really holds the secret is for the page to
/// check (test/js/mask.test.mjs). Here it is just so many bytes.
contract MaskTest is Stage {
    address internal constant NEW = address(0x7777);
    address internal constant OTHER = address(0x8888);
    address internal constant STRANGER = address(0xBAD);

    address[] internal tokens;
    bytes internal seal = _bytes(22_432);
    uint64 internal round;

    function setUp() public override {
        super.setUp();
        tokens = _cast(17);
        round = _roundIn(7 days);
    }

    function _bytes(uint256 length) private pure returns (bytes memory data) {
        data = new bytes(length);
        for (uint256 i; i < length; i += 97) {
            data[i] = bytes1(uint8(i));
        }
    }

    function _roundIn(uint256 time) private view returns (uint64) {
        return uint64((_now() + time - 1_692_803_367) / 3 + 1);
    }

    function test_aMaskWithADate() public {
        bytes memory proof = _proof(4, 4, NEW, round, seal);
        uint256 time = _now();
        vm.expectEmit();
        emit EncoreBook.Vouched(NEW, 0, time, 17, round);
        book.vouch(NEW, 0, time, proof, round, seal);

        (uint64 date,, address behind) = book.masks(NEW);
        assertEq(date, round);
        assertEq(behind, address(0), "the chain does not know yet");
        assertEq(book.papersOf(NEW), bytes.concat(proof, seal), "all it takes to check again");
        assertEq(_crowdOf(NEW), 17);
    }

    function test_aMaskForEver() public {
        bytes memory proof = _proof(4, 4, NEW);
        book.vouch(NEW, 0, _now(), proof, 0, "");
        (uint64 date,, address behind) = book.masks(NEW);
        assertEq(date, 0);
        assertEq(behind, address(0));
        assertEq(book.papersOf(NEW), proof);
    }

    /// Once the seal is open the secret is in everybody's hands. Whoever brings it, it says the same.
    function test_theMaskFalls() public {
        bytes memory proof = _proof(4, 4, NEW, round, seal);
        book.vouch(NEW, 0, _now(), proof, round, seal);
        vm.warp(book.timeOf(round));
        vm.expectEmit();
        emit EncoreBook.Unmasked(NEW, tokens[4]);
        vm.prank(STRANGER);
        book.unmask(_secret(4), 4);
        (,, address behind) = book.masks(NEW);
        assertEq(behind, tokens[4]);

        book.unmask(_secret(4), 4);
        (,, behind) = book.masks(NEW);
        assertEq(behind, tokens[4], "a second time changes nothing");
    }

    function test_theMakerCanTakeItOffAnyTime() public {
        _vouch(4, NEW);
        book.unmask(_secret(4), 4);
        (,, address behind) = book.masks(NEW);
        assertEq(behind, tokens[4]);
    }

    function test_nobodyIsPutBehindACoinWhoIsNot() public {
        _vouch(4, NEW);
        vm.expectRevert(EncoreBook.WrongSecret.selector);
        book.unmask(_secret(4), 5); // the right secret, somebody else's line
        vm.expectRevert(EncoreBook.WrongSecret.selector);
        book.unmask(_secret(5), 5); // somebody who stands behind nothing
        vm.expectRevert(EncoreBook.WrongSecret.selector);
        book.unmask(_secret(4) + 1, 4);
        vm.expectRevert(EncoreBook.WrongSecret.selector);
        book.unmask(0, 4);
        vm.expectRevert(); // there is no such line
        book.unmask(_secret(4), 17);
        (,, address behind) = book.masks(NEW);
        assertEq(behind, address(0));
    }

    /// With a line of their own on every page, a maker is only shown behind the coin that the secret was used for.
    function test_twoCoinsTwoMasks() public {
        _vouch(4, NEW);
        _vouch(5, OTHER);
        book.unmask(_secret(5), 5);
        (,, address first) = book.masks(NEW);
        (,, address second) = book.masks(OTHER);
        assertEq(first, address(0));
        assertEq(second, tokens[5]);
    }

    /// Whoever copies the proof cannot leave out the seal, put in another, or move the date.
    function test_theProofIsMadeForItsMask() public {
        bytes memory proof = _proof(4, 4, NEW, round, seal);
        uint256 time = _now();
        vm.startPrank(STRANGER);
        vm.expectRevert(EncoreBook.BadProof.selector);
        book.vouch(NEW, 0, time, proof, 0, "");
        vm.expectRevert(EncoreBook.BadProof.selector);
        book.vouch(NEW, 0, time, proof, round + 1, seal);
        bytes memory other = seal;
        other[22_431] = 0x01;
        vm.expectRevert(EncoreBook.BadProof.selector);
        book.vouch(NEW, 0, time, proof, round, other);
        book.vouch(NEW, 0, time, proof, round, seal);
        vm.stopPrank();
    }

    /// And a date cannot be added to a mask that was meant to stay on.
    function test_noDateIsAdded() public {
        bytes memory proof = _proof(4, 4, NEW);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.BadProof.selector);
        book.vouch(NEW, 0, time, proof, round, seal);
    }

    function test_theDateIsToComeAndWithinAYear() public {
        uint256 time = _now();
        uint64[4] memory rounds = [_roundIn(0), _roundIn(0) + 1, _roundIn(366 days), _roundIn(366 days) + 1];
        assertLe(book.timeOf(rounds[0]), time);
        assertLe(book.timeOf(rounds[2]), time + 366 days);
        bool[4] memory good = [false, true, true, false];
        for (uint256 i; i < 4; ++i) {
            bytes memory proof = _proof(4 + i, 4 + i, address(uint160(0x9000 + i)), rounds[i], seal);
            if (!good[i]) vm.expectRevert(EncoreBook.BadDate.selector);
            book.vouch(address(uint160(0x9000 + i)), 0, time, proof, rounds[i], seal);
        }
    }

    /// A date without a seal would be an empty promise, and a seal without a date none at all.
    function test_aDateNeedsASealAndASealADate() public {
        uint256 time = _now();
        bytes[3] memory seals = [bytes(""), _bytes(22_431), _bytes(22_433)];
        for (uint256 i; i < 3; ++i) {
            bytes memory proof = _proof(4, 4, NEW, round, seals[i]);
            vm.expectRevert(EncoreBook.BadSeal.selector);
            book.vouch(NEW, 0, time, proof, round, seals[i]);
        }
        bytes memory undated = _proof(4, 4, NEW, 0, seal);
        vm.expectRevert(EncoreBook.BadSeal.selector);
        book.vouch(NEW, 0, time, undated, 0, seal);
    }

    function test_roundsHaveDrandsTimes() public view {
        assertEq(book.timeOf(1), 1_692_803_367);
        assertEq(book.timeOf(1000), 1_692_806_364);
    }

    /// The largest proof and the seal fit into one contract's code: 1,728 and 22,432 bytes, and one in front.
    function test_theLargestPapersFit() public pure {
        assertLe(uint256(1_728) + 22_432 + 1, 24_576);
    }

    function test_whatAMaskCosts() public {
        bytes memory proof = _proof(4, 4, NEW, round, seal);
        uint256 time = _now();
        uint256 gas = gasleft();
        book.vouch(NEW, 0, time, proof, round, seal);
        emit log_named_uint("gas to vouch with a date", gas - gasleft());
        gas = gasleft();
        book.unmask(_secret(4), 4);
        emit log_named_uint("gas to take the mask off", gas - gasleft());
    }

    /// The key and the tag of a secret, as the prover makes them.
    function test_keyAndTag(uint256 secret) public view {
        secret = bound(secret, 1, 0x73eda753299d7d483339d80809a1d80553bda402fffe5bfeffffffff00000000);
        (bytes memory key, bytes memory tag) = OneOfMany.keyAndTag(secret, book.scope());
        assertEq(key, Prover.publicKey(secret));
        assertEq(tag, Prover.tag(secret, book.scope()));
    }
}
