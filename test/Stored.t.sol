// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Stored} from "src/lib/Stored.sol";

/// Bytes that are kept as the code of a contract.
contract StoredTest is Test {
    function test_theBytesComeBack(bytes memory data) public {
        assertEq(Stored.get(Stored.put(data)), data);
    }

    function test_theCodeDoesNothing() public {
        address at = Stored.put(hex"6001600155");
        assertEq(at.code, hex"006001600155");
        (bool ok, bytes memory answer) = at.call("");
        assertTrue(ok);
        assertEq(answer.length, 0);
    }

    function test_noMoreThanCodeCanHold() public {
        assertEq(Stored.get(Stored.put(new bytes(24_575))).length, 24_575);
        vm.expectRevert(Stored.CannotStore.selector);
        this.put(new bytes(24_576));
    }

    function put(bytes memory data) external returns (address) {
        return Stored.put(data);
    }
}
