// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {EncoreBook} from "./EncoreBook.sol";
import {IOpenFourCustomDataModule} from "./openfour/interfaces/IOpenFourCustomDataModule.sol";
import {IOpenFourModuleSchema} from "./openfour/interfaces/IOpenFourModuleSchema.sol";
import {ModuleEncodeSchema, OpenFourTypes, ParamDescriptor} from "./openfour/libraries/OpenFourTypes.sol";

/// @title No coin without a record
/// @notice An OpenFour custom-data module. A coin whose preset has it cannot be made unless somebody in the book stands
///         behind it. When the coin graduates, its own trial begins. Everything else is left to the preset: any token,
///         curve, trade or migration module goes with it.
contract EncoreModule is Initializable, IOpenFourCustomDataModule, IOpenFourModuleSchema {
    struct Params {
        uint256 page;
        uint256 time;
        bytes proof;
    }

    EncoreBook public immutable book;

    address public token;
    address public core;
    /// @notice The page, the roll call and the proof the coin was made with. Anybody can check the proof again.
    bytes public getInitParams;
    string private _moduleVersion;

    error OnlyOpenFour();
    error NoRecord();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(EncoreBook book_) {
        book = book_;
        _disableInitializers();
    }

    /// @inheritdoc IOpenFourCustomDataModule
    /// @param params abi.encode(Params), or nothing if the book has the proof already. A mask with a date always goes
    ///        ahead like that: its seal is too long to be kept in here
    function init(address token_, address core_, bytes calldata params, string calldata moduleVersion)
        external
        override
        initializer
    {
        token = token_;
        core = core_;
        getInitParams = params;
        _moduleVersion = moduleVersion;

        (,,,,,,,,,, uint256 crowd) = book.coins(token_);
        if (crowd == 0) {
            if (params.length == 0) revert NoRecord();
            Params memory p = abi.decode(params, (Params));
            book.vouch(token_, p.page, p.time, p.proof, 0, "");
        }
    }

    /// @inheritdoc IOpenFourCustomDataModule
    /// @dev Nothing to do: trading is none of its business.
    function afterHook(OpenFourTypes.TradeHookContext calldata) external view override {
        if (msg.sender != core) revert OnlyOpenFour();
    }

    /// @inheritdoc IOpenFourCustomDataModule
    /// @dev Whatever the book says, it must not keep a coin from graduating.
    function onMigrate(OpenFourTypes.MigrateHookContext calldata) external override {
        if (msg.sender != core) revert OnlyOpenFour();
        try book.begin(token) {} catch {}
    }

    function descriptor() external view override returns (bytes8 tagId, string memory tag, string memory version) {
        tag = "module.data.encore";
        return (bytes8(keccak256(bytes(tag))), tag, _moduleVersion);
    }

    /// @inheritdoc IOpenFourModuleSchema
    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        ParamDescriptor[] memory params = new ParamDescriptor[](3);
        params[0] = ParamDescriptor("page", "uint256", 0, false, "Page of the book", "0", "", "0", "");
        params[1] = ParamDescriptor("time", "uint256", 0, false, "Roll call", "", "From the Encore page", "1", "");
        params[2] = ParamDescriptor("proof", "bytes", 0, false, "Proof", "", "Made by the Encore page", "", "");
        return ModuleEncodeSchema("customData", 1, params);
    }
}
