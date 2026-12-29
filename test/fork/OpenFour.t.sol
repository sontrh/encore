// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {EncoreBook} from "src/EncoreBook.sol";
import {EncoreModule} from "src/EncoreModule.sol";
import {IClassicLauncher, IPairs} from "src/interfaces/IFourMeme.sol";
import {BLS} from "src/lib/BLS.sol";
import {IOpenFourCore} from "src/openfour/interfaces/IOpenFourCore.sol";
import {IOpenFourRegistry} from "src/openfour/interfaces/IOpenFourRegistry.sol";
import {ModuleEncodeSchema, OpenFourTypes} from "src/openfour/libraries/OpenFourTypes.sol";
import {LiveChain} from "test/support/LiveChain.sol";
import {Prover} from "test/support/Prover.sol";
import {TestDollar} from "test/support/TestDollar.sol";

interface IRegistryAdmin is IOpenFourRegistry {
    function owner() external view returns (address);
    function upsertModule(
        bytes32 key,
        address implementation,
        ModuleKind kind,
        OpenFourTypes.ModuleMetadata calldata metadata,
        bool active
    ) external;
    function upsertPreset(OpenFourTypes.Preset calldata preset) external;
}

interface ICoreAdmin is IOpenFourCore {
    function owner() external view returns (address);
    function setSigner(address signer) external;
}

interface ITools {
    function getPresetEncodeSchemas(uint256 presetId)
        external
        view
        returns (
            ModuleEncodeSchema memory token,
            ModuleEncodeSchema memory vault,
            ModuleEncodeSchema memory curve,
            ModuleEncodeSchema memory trade,
            ModuleEncodeSchema memory migrate,
            ModuleEncodeSchema memory customData
        );
}

interface IRouter {
    function swapExactTokensForTokens(uint256 amount, uint256 least, address[] calldata path, address to, uint256 until)
        external
        returns (uint256[] memory);
}

/// The whole story on OpenFour's own contracts on BNB testnet, and on PancakeSwap's. Four.meme's team would add the
/// module and the preset, and its server would sign for each coin; here the test does both.
contract OpenFourForkTest is LiveChain {
    IRegistryAdmin constant REGISTRY = IRegistryAdmin(0xE5014c0616e528B0ABF7CC120A58032c1FbE7060);
    IPairs constant PANCAKE = IPairs(0x6725F303b657a9451d8BA641348b6761A6CC7a17);
    IRouter constant ROUTER = IRouter(0xD99D1c33F9fC3444f8101754aBC46c52416550D1);
    uint256 constant STANDARD = 1778027615722;
    uint256 constant ENCORE = 1778027699001;
    bytes32 constant KEY = keccak256("CUSTOM_ENCORE");
    uint256 constant RAISE = 1000 ether;

    ICoreAdmin core;
    EncoreBook book;
    EncoreModule module;
    TestDollar usd;
    address server;
    uint256 serverKey;
    uint256 requests;

    function setUp() public {
        copy(vm.envOr("BSC_TESTNET_RPC", string("https://bsc-testnet-rpc.publicnode.com")));
        core = ICoreAdmin(REGISTRY.openFourCore());
        usd = new TestDollar();
        address[] memory monies = new address[](1);
        uint256[] memory floors = new uint256[](1);
        (monies[0], floors[0]) = (address(usd), RAISE / 2);
        book = new EncoreBook(core, IClassicLauncher(address(0)), PANCAKE, 30 days, 1 days, monies, floors);
        module = new EncoreModule(book);

        (server, serverKey) = makeAddrAndKey("server");
        vm.prank(core.owner());
        core.setSigner(server);
        OpenFourTypes.ModuleMetadata memory metadata =
            OpenFourTypes.ModuleMetadata(KEY, "1.0.0", "Encore", "No coin without a record", address(this), 0);
        OpenFourTypes.Preset memory preset = REGISTRY.getPreset(STANDARD);
        (preset.id, preset.name, preset.customDataId) = (ENCORE, "Encore", KEY);
        vm.startPrank(REGISTRY.owner());
        REGISTRY.upsertModule(KEY, address(module), IOpenFourRegistry.ModuleKind.CustomData, metadata, true);
        REGISTRY.upsertPreset(preset);
        vm.stopPrank();
    }

    /// Sixteen coins live a month and are entered. One of their makers makes a coin from a new wallet, and that coin
    /// graduates into its own trial.
    function test_theWholeStory() public {
        address[16] memory tokens;
        for (uint256 i; i < 16; ++i) {
            tokens[i] = _create(_maker(i), STANDARD, "");
            _buyOut(tokens[i], address(0xB0B0));
            book.begin(tokens[i]);
        }
        vm.warp(_now() + 30 days);
        (uint256 money, uint256 own) = book.held(tokens[0]);
        assertApproxEqRel(money, RAISE * 98 / 100, 0.001e18);
        assertApproxEqRel(own, ERC20(tokens[0]).totalSupply() / 5, 0.001e18);
        for (uint256 i; i < 16; ++i) {
            bytes memory key = Prover.publicKey(_secret(i));
            vm.prank(_maker(i));
            book.enter(tokens[i], key);
        }
        vm.warp(_now() + 1 days);
        uint256 before = gasleft();
        book.rollCall(0);
        emit log_named_uint("gas for a roll call of 16", before - gasleft());

        // Without a proof there is no coin,
        address fresh = address(0xF4E5);
        address token = _addressOf(fresh, ENCORE);
        bytes memory args = _args(ENCORE, "");
        bytes memory signed = _sign(fresh, args);
        vm.prank(fresh);
        vm.expectRevert(EncoreModule.NoRecord.selector);
        core.createToken(args, signed);

        // and with one there is.
        bytes memory proof = Prover.prove(
            book.crowd(0, _now()), book.scope(), book.messageFor(token, 0, ""), Prover.Witness(5, _secret(5), 1)
        );
        before = gasleft();
        assertEq(_create(fresh, ENCORE, abi.encode(EncoreModule.Params(0, _now(), proof))), token);
        emit log_named_uint("gas to make a coin with a proof", before - gasleft());
        (,,,,,,,,,, uint256 crowd) = book.coins(token);
        assertEq(crowd, 16);

        _buyOut(token, address(0xB0B0));
        (, address pair, uint256 seen,,,,,,,,) = book.coins(token);
        assertEq(pair, PANCAKE.getPair(token, address(usd)));
        assertEq(seen, _now());
    }

    /// What it costs to fake a coin that lived: buy it out yourself, leave everything in for a month and a day, and
    /// then take out what you can. A fifth of the money stays in the burned pool for good, and fees come on top.
    function test_whatAFakeRecordCosts() public {
        address faker = _maker(1);
        address token = _create(faker, STANDARD, "");
        uint256 spent = _buyOut(token, faker);
        book.begin(token);
        vm.warp(_now() + 31 days);
        bytes memory key = Prover.publicKey(_secret(1));
        vm.startPrank(faker);
        book.enter(token, key);

        uint256 coins = ERC20(token).balanceOf(faker);
        ERC20(token).approve(address(ROUTER), coins);
        address[] memory path = new address[](2);
        (path[0], path[1]) = (token, address(usd));
        uint256 back = ROUTER.swapExactTokensForTokens(coins, 0, path, faker, _now())[1];
        vm.stopPrank();
        emit log_named_decimal_uint("spent", spent, 18);
        emit log_named_decimal_uint("back", back, 18);
        assertLt(back, spent * 79 / 100);

        vm.warp(_now() + 1 days);
        book.rollCall(0);
        assertEq(book.living(0, _now()), 0);
    }

    /// The form that OpenFour's pages would draw for the preset.
    function test_theFormOnOpenFoursPages() public view {
        (,,,,, ModuleEncodeSchema memory schema) = ITools(REGISTRY.openFourTool()).getPresetEncodeSchemas(ENCORE);
        assertEq(schema.kind, "customData");
        assertEq(schema.params.length, 3);
        assertEq(REGISTRY.tagOf(bytes8(keccak256("module.data.encore"))), "module.data.encore");
    }

    // ── helpers ──

    function _now() private view returns (uint256) {
        return vm.getBlockTimestamp();
    }

    function _maker(uint256 i) private pure returns (address) {
        return address(uint160(0xAAAA0000 + i));
    }

    function _secret(uint256 i) private pure returns (uint256) {
        return uint256(keccak256(abi.encode("maker", i))) % (BLS.Q - 1) + 1;
    }

    function _args(uint256 preset, bytes memory customData) private view returns (bytes memory) {
        OpenFourTypes.CreateTokenArgs memory a;
        a.requestId = _request();
        a.presetId = preset;
        a.validTimestamp = _now() + 1 hours;
        a.initParams.name = "Encore";
        a.initParams.symbol = "ENC";
        a.initParams.maxSupply = 1e28;
        a.initParams.saleAmount = 8e27;
        a.initParams.raiseAmount = RAISE;
        a.initParams.quoteAsset = address(usd);
        a.initParams.customDataParams = customData;
        return abi.encode(a);
    }

    function _request() private view returns (uint256) {
        return 7_000_000_000_000 + requests;
    }

    function _sign(address maker, bytes memory args) private view returns (bytes memory) {
        bytes32 digest = keccak256(abi.encodePacked("createOpenFourToken", block.chainid, maker, keccak256(args)));
        (uint8 v, bytes32 r, bytes32 s) =
            vm.sign(serverKey, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest)));
        return abi.encodePacked(r, s, v);
    }

    /// @dev Where the maker's next coin will be: known before it is made, as the proof is bound to it.
    function _addressOf(address maker, uint256 preset) private view returns (address) {
        return Clones.predictDeterministicAddress(
            REGISTRY.getPresetTokenImpl(preset),
            keccak256(abi.encode(_request(), preset, maker)),
            REGISTRY.createDeployer()
        );
    }

    function _create(address maker, uint256 preset, bytes memory customData) private returns (address token) {
        bytes memory args = _args(preset, customData);
        bytes memory signature = _sign(maker, args);
        vm.prank(maker);
        token = core.createToken(args, signature);
        ++requests;
    }

    function _buyOut(address token, address buyer) private returns (uint256 spent) {
        usd.mint(buyer, 2 * RAISE);
        spent = usd.balanceOf(buyer);
        vm.startPrank(buyer);
        usd.approve(address(core), type(uint256).max);
        core.buyByBudget(token, 2 * RAISE, 0, 0, "");
        vm.stopPrank();
        spent -= usd.balanceOf(buyer);
        assertTrue(PANCAKE.getPair(token, address(usd)) != address(0), "sold out, so it graduated");
    }
}
