// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Keeps bytes as the code of a contract that does nothing: a third of the price of storage
library Stored {
    /// @dev A zero byte goes in front, STOP, so that the code cannot be run.
    uint256 internal constant MOST = 24_575;

    error CannotStore();

    function put(bytes memory data) internal returns (address at) {
        // Returns whatever comes after these ten bytes:
        //   PUSH2 size  DUP1  PUSH1 10  PUSH0  CODECOPY  PUSH0  RETURN
        bytes memory code = abi.encodePacked(hex"61", uint16(data.length + 1), hex"80600a5f395ff300", data);
        if (data.length <= MOST) {
            assembly ("memory-safe") {
                at := create(0, add(code, 32), mload(code))
            }
        }
        if (at == address(0)) revert CannotStore();
    }

    function get(address at) internal view returns (bytes memory data) {
        uint256 length = at.code.length - 1;
        data = new bytes(length);
        assembly ("memory-safe") {
            extcodecopy(at, add(data, 32), 1, length)
        }
    }
}
