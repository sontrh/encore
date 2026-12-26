// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EncoreBook} from "src/EncoreBook.sol";
import {EncoreModule} from "src/EncoreModule.sol";
import {ModuleEncodeSchema, OpenFourTypes} from "src/openfour/libraries/OpenFourTypes.sol";
import {Stage} from "test/support/Stage.sol";

/// The module that makes a proof part of making a coin.
contract ModuleTest is Stage {
    function _params(uint256 time, bytes memory proof) private pure returns (bytes memory) {
        return abi.encode(EncoreModule.Params(0, time, proof));
    }

    function _create(uint256 i, bytes memory params) private returns (address token) {
        vm.prank(_newWallet(i));
        token = four.create(address(module), params, i, RAISE, usd);
    }

    function _moduleOf(address token) private view returns (EncoreModule) {
        (,,,,,,,,,,,,,,, address data,,,,) = four.tokens(token);
        return EncoreModule(data);
    }

    /// From a wallet nobody has seen, with a proof made before the coin was there.
    function test_anEncore() public {
        _cast(16);
        address token = four.addressOf(7, _newWallet(7));
        bytes memory params = _params(_now(), _proof(4, 4, token));
        assertEq(_create(7, params), token);
        assertEq(_crowdOf(token), 16);
        assertEq(_moduleOf(token).getInitParams(), params);
        assertEq(_moduleOf(token).token(), token);
    }

    function test_noCoinWithoutARecord() public {
        _cast(16);
        address token = four.addressOf(7, _newWallet(7));
        bytes memory stranger = _proof(99, 4, token);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.BadProof.selector);
        _create(7, _params(time, stranger));
        vm.expectRevert(EncoreModule.NoRecord.selector);
        _create(7, "");
        // somebody else's proof, taken from the queue
        bytes memory proof = _proof(4, 4, token);
        vm.expectRevert(EncoreBook.BadProof.selector);
        _create(8, _params(time, proof));
    }

    /// The proof may also go ahead on its own, for launch pages that have no place for it.
    function test_theProofGoesAhead() public {
        _cast(16);
        address token = four.addressOf(7, _newWallet(7));
        _vouch(4, token);
        assertEq(_create(7, ""), token);
        assertEq(_crowdOf(token), 16);
    }

    /// An encore that lives is a record in turn, and its trial begins by itself.
    function test_anEncoreOfAnEncore() public {
        address[] memory tokens = _cast(16);
        address token = four.addressOf(7, _newWallet(7));
        _create(7, _params(_now(), _proof(4, 4, token)));
        four.graduate(token);
        (,, uint256 seen,,,,,,,,) = book.coins(token);
        assertEq(seen, _now());
        skip(TRIAL);
        bytes memory key = _key(1000);
        vm.prank(_newWallet(7));
        book.enter(token, key);
        skip(DAY);
        book.rollCall(0);
        assertEq(book.living(0, _now()), 0x1ffff);

        // Its maker stands behind a third coin. The first one, long used up, is no help.
        address third = four.addressOf(8, _newWallet(8));
        bytes memory again = _proof(4, 4, third);
        uint256 time = _now();
        vm.expectRevert(EncoreBook.RecordUsed.selector);
        _create(8, _params(time, again));
        _create(8, _params(time, _proof(1000, 16, third)));
        assertEq(_crowdOf(third), 17);
        assertEq(tokens.length, 16);
    }

    /// In money the book does not know a coin still graduates. It just cannot become a record.
    function test_graduatingIsNeverBlocked() public {
        _cast(16);
        vm.startPrank(_newWallet(7));
        address token = four.addressOf(7, _newWallet(7));
        bytes memory params = _params(_now(), _proof(4, 4, token));
        four.create(address(module), params, 7, RAISE, address(0xBAD));
        vm.stopPrank();
        four.graduate(token);
        (,, uint256 seen,,,,,,,,) = book.coins(token);
        assertEq(seen, 0);
    }

    function test_onlyOpenFourCallsTheHooks() public {
        _cast(16);
        address token = four.addressOf(7, _newWallet(7));
        _create(7, _params(_now(), _proof(4, 4, token)));
        EncoreModule data = _moduleOf(token);
        OpenFourTypes.TradeHookContext memory trade;
        OpenFourTypes.MigrateHookContext memory migrate;
        vm.expectRevert(EncoreModule.OnlyOpenFour.selector);
        data.afterHook(trade);
        vm.expectRevert(EncoreModule.OnlyOpenFour.selector);
        data.onMigrate(migrate);
        vm.prank(address(four));
        data.afterHook(trade);

        vm.expectRevert("Initializable: contract is already initialized");
        data.init(token, address(this), "", "2");
        vm.expectRevert("Initializable: contract is already initialized");
        module.init(token, address(this), "", "2");
    }

    /// What OpenFour's pages read to draw a form and to name the module.
    function test_describesItself() public {
        _cast(16);
        address token = four.addressOf(7, _newWallet(7));
        _create(7, _params(_now(), _proof(4, 4, token)));
        (bytes8 id, string memory tag, string memory version) = _moduleOf(token).descriptor();
        assertEq(tag, "module.data.encore");
        assertEq(id, bytes8(keccak256("module.data.encore")));
        assertEq(version, "1");
        ModuleEncodeSchema memory schema = module.moduleEncodeSchema();
        assertEq(schema.kind, "customData");
        assertEq(schema.params.length, 3);
        assertEq(schema.params[2].abiType, "bytes");
    }
}
