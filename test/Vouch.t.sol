// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EncoreBook} from "src/EncoreBook.sol";
import {Prover} from "test/support/Prover.sol";
import {Stage} from "test/support/Stage.sol";

/// Standing behind a new coin: what works, and what a cheat runs into.
contract VouchTest is Stage {
    address internal constant NEW = address(0x7777);
    address internal constant OTHER = address(0x8888);

    function test_somebodyStandsBehindACoin() public {
        _cast(20);
        assertEq(_crowdOf(NEW), 0);
        _vouch(4, NEW);
        (,,,,,,, uint256 line, uint256 page, uint256 time, uint256 crowd) = book.coins(NEW);
        assertEq(line, 0);
        assertEq(page, 0);
        assertEq(time, _now());
        assertEq(crowd, 20);
        assertEq(book.encores(0), NEW);
        assertEq(book.backs(keccak256(Prover.tag(_secret(4), book.scope()))), NEW);
    }

    /// One living coin is good for one encore: not for a second one the same day, and not a month later.
    function test_aRecordIsGoodForOneCoin() public {
        _cast(20);
        _vouch(4, NEW);
        bytes memory proof = _proof(4, 4, OTHER);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.RecordUsed.selector);
        book.vouch(OTHER, 0, time, proof, 0, "");

        skip(30 days);
        book.rollCall(0);
        proof = _proof(4, 4, OTHER);
        time = _now();
        vm.expectRevert(EncoreBook.RecordUsed.selector);
        book.vouch(OTHER, 0, time, proof, 0, "");
        // the others still can
        _vouch(5, OTHER);
    }

    /// Whoever copies a proof out of the queue and sends it first has done its maker a favour.
    function test_aProofSentTwice() public {
        _cast(16);
        bytes memory proof = _proof(4, 4, NEW);
        vm.prank(address(0xBAD));
        book.vouch(NEW, 0, _now(), proof, 0, "");
        book.vouch(NEW, 0, _now(), proof, 0, "");
        assertEq(_crowdOf(NEW), 16);
        (, uint256 vouched) = book.count();
        assertEq(vouched, 1);
    }

    function test_aCopiedProofIsNoUse() public {
        _cast(16);
        bytes memory proof = _proof(4, 4, NEW);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.BadProof.selector);
        book.vouch(OTHER, 0, time, proof, 0, "");
    }

    /// Changing the tag to get round "one record, one coin" breaks the proof.
    function test_aChangedTag() public {
        _cast(16);
        _vouch(4, NEW);
        bytes memory ring = book.crowd(0, _now());
        Prover.Witness memory witness = Prover.Witness(4, _secret(4), 1);
        bytes memory proof = Prover.proveWithTag(ring, book.scope(), book.messageFor(OTHER, 0, ""), witness, 12345);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.BadProof.selector);
        book.vouch(OTHER, 0, time, proof, 0, "");
    }

    function test_whoeverIsNotInTheBook() public {
        _cast(16);
        uint256 time = _now();
        for (uint256 place; place < 16; ++place) {
            bytes memory proof = _proof(99, place, NEW);
            vm.expectRevert(EncoreBook.BadProof.selector);
            book.vouch(NEW, 0, time, proof, 0, "");
        }
    }

    /// Entered, but not there at the last roll call: there is no place in the crowd to prove from.
    function test_theMakerOfADeadCoin() public {
        address[] memory tokens = _cast(18);
        uint256 alive = _now();
        _tradeTo(tokens[4], RAISE / 5);
        skip(DAY);
        book.rollCall(0);
        uint256 time = _now();
        for (uint256 place; place < 17; ++place) {
            bytes memory proof = _proof(4, place, NEW);
            vm.expectRevert(EncoreBook.BadProof.selector);
            book.vouch(NEW, 0, time, proof, 0, "");
        }
        // the roll call before that is good for another day, and then it is not
        bytes memory ring = book.crowd(0, alive);
        bytes memory old =
            Prover.prove(ring, book.scope(), book.messageFor(NEW, 0, ""), Prover.Witness(4, _secret(4), 1));
        skip(DAY + 1);
        vm.expectRevert(EncoreBook.OldRollCall.selector);
        book.vouch(NEW, 0, alive, old, 0, "");
        rewind(1);
        book.vouch(NEW, 0, alive, old, 0, "");
    }

    function test_oneBackerPerCoin() public {
        _cast(16);
        _vouch(4, NEW);
        bytes memory proof = _proof(5, 5, NEW);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.AlreadyVouched.selector);
        book.vouch(NEW, 0, time, proof, 0, "");
    }

    function test_noCrowdNoVouching() public {
        _cast(15);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.CrowdTooSmall.selector);
        book.vouch(NEW, 0, time, new bytes(1152), 0, "");
        // a roll call that never was
        vm.expectRevert(EncoreBook.CrowdTooSmall.selector);
        book.vouch(NEW, 0, time - 1, new bytes(1152), 0, "");
    }

    /// Two books do not share anything: a proof for one is no use in the other.
    function test_anotherBook() public {
        _cast(16);
        bytes memory proof = _proof(4, 4, NEW);
        bytes32 scope = book.scope();
        uint256 time = _now();
        EncoreBook first = book;
        setUpAgain();
        assertNotEq(book.scope(), scope);
        assertNotEq(book.messageFor(NEW, 0, ""), first.messageFor(NEW, 0, ""));
        vm.expectRevert(EncoreBook.BadProof.selector);
        book.vouch(NEW, 0, time, proof, 0, "");
    }

    /// The same cast in a second book, at the same time.
    function setUpAgain() private {
        uint256 time = _now();
        EncoreBook first = book;
        vm.warp(1_800_000_000);
        setUp();
        for (uint256 i; i < 16; ++i) {
            book.begin(first.roll(i));
        }
        skip(TRIAL);
        for (uint256 i; i < 16; ++i) {
            _enter(i, first.roll(i));
        }
        vm.warp(time);
        book.rollCall(0);
        assertEq(book.living(0, time), 0xffff);
    }

    /// What it costs to stand behind a coin, by the size of the crowd.
    function test_gas() public {
        address[] memory tokens = _cast(256);
        uint256[4] memory sizes = [uint256(256), 65, 64, 16];
        uint256 left = 256;
        for (uint256 s; s < 4; ++s) {
            for (; left > sizes[s]; --left) {
                _tradeTo(tokens[left - 1], RAISE / 5);
            }
            skip(DAY);
            book.rollCall(0);
            address token = address(uint160(0x9000 + s));
            bytes memory proof = _proof(s, s, token);
            uint256 before = gasleft();
            book.vouch(token, 0, _now(), proof, 0, "");
            emit log_named_uint(string.concat("gas, crowd of ", vm.toString(sizes[s])), before - gasleft());
            assertEq(_crowdOf(token), sizes[s]);
        }
    }
}
