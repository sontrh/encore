// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {stdJson} from "forge-std/StdJson.sol";
import {Stage} from "test/support/Stage.sol";

/// A page of the book, and two makers whose keys, crowd and proofs were all made by js/.
contract JavascriptTest is Stage {
    using stdJson for string;

    function test_proofsMadeInTheBrowserAreAccepted() public {
        string memory json = vm.readFile("test/fixtures/book.json");
        assertEq(address(book), json.readAddress(".book"), "stale fixture: run BOOK=<left> npm run fixtures");
        assertEq(book.scope(), json.readBytes32(".scope"));
        vm.warp(1_700_000_000);

        bytes memory keys = json.readBytes(".keys");
        uint256 count = json.readUint(".count");
        address[] memory tokens = new address[](count);
        for (uint256 i; i < count; ++i) {
            tokens[i] = _coin(i);
            book.begin(tokens[i]);
        }
        skip(TRIAL);
        for (uint256 i; i < count; ++i) {
            vm.prank(_maker(i));
            book.enter(tokens[i], _slice(keys, i * 96));
        }
        uint256[] memory dead = json.readUintArray(".dead");
        for (uint256 i; i < dead.length; ++i) {
            _tradeTo(tokens[dead[i]], RAISE / 5);
        }
        skip(DAY);
        book.rollCall(0);

        for (uint256 i; i < 2; ++i) {
            string memory at = string.concat(".vouches[", vm.toString(i), "]");
            address token = json.readAddress(string.concat(at, ".token"));
            bytes memory proof = json.readBytes(string.concat(at, ".proof"));
            uint64 round = uint64(json.readUint(string.concat(at, ".round")));
            book.vouch(token, 0, _now(), proof, round, json.readBytes(string.concat(at, ".seal")));
            assertEq(_crowdOf(token), count - dead.length);

            uint256 line = json.readUint(string.concat(at, ".line"));
            book.unmask(json.readUint(string.concat(at, ".secret")), line);
            (,, address behind) = book.masks(token);
            assertEq(behind, tokens[line]);
        }
    }

    function _slice(bytes memory from, uint256 start) private pure returns (bytes memory out) {
        out = new bytes(96);
        for (uint256 i; i < 96; ++i) {
            out[i] = from[start + i];
        }
    }
}
