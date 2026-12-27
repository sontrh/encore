// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {EncoreBook} from "src/EncoreBook.sol";
import {EncoreModule} from "src/EncoreModule.sol";
import {IClassicLauncher, IPairs} from "src/interfaces/IFourMeme.sol";
import {BLS} from "src/lib/BLS.sol";
import {IOpenFourCore} from "src/openfour/interfaces/IOpenFourCore.sol";
import {Prover} from "test/support/Prover.sol";
import {StandIn, StandInPool} from "test/support/StandIn.sol";

/// The older launcher, as far as the book reads it.
contract ClassicStandIn {
    struct Info {
        address base;
        address quote;
        uint256 template;
        uint256 totalSupply;
        uint256 maxOffers;
        uint256 maxRaising;
        uint256 launchTime;
        uint256 offers;
        uint256 funds;
        uint256 lastPrice;
        uint256 K;
        uint256 T;
        uint256 status;
    }

    struct InfoEx {
        address creator;
        address founder;
        uint256 reserves;
    }

    mapping(address => Info) public _tokenInfos;
    mapping(address => InfoEx) public _tokenInfoExs;

    function set(address token, address quote, address creator) external {
        _tokenInfos[token].base = token;
        _tokenInfos[token].quote = quote;
        _tokenInfoExs[token].creator = creator;
    }
}

/// @notice What the tests share: a launcher, a book, a cast of makers, and coins that lived.
abstract contract Stage is Test {
    uint256 internal constant TRIAL = 30 days;
    uint256 internal constant DAY = 1 days;
    uint256 internal constant RAISE = 20_000 ether;
    uint256 internal constant FLOOR = 5_000 ether;
    address internal constant DEAD = address(0xdEaD);

    StandIn internal four = new StandIn();
    ClassicStandIn internal classic = new ClassicStandIn();
    EncoreBook internal book;
    EncoreModule internal module;
    // One is the first token of every pair with it, the other the second.
    address internal usd = address(1);
    address internal eur = address(type(uint160).max);

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        address[] memory monies = new address[](3);
        uint256[] memory floors = new uint256[](3);
        (monies[0], monies[1], monies[2]) = (usd, eur, four.wrappedNative());
        (floors[0], floors[1], floors[2]) = (FLOOR, FLOOR, 10 ether);
        book = new EncoreBook(
            IOpenFourCore(address(four)),
            IClassicLauncher(address(classic)),
            IPairs(address(four)),
            TRIAL,
            DAY,
            monies,
            floors
        );
        module = new EncoreModule(book);
    }

    /// @dev Not block.timestamp: the compiler takes that for something that cannot change under way.
    function _now() internal view returns (uint256) {
        return vm.getBlockTimestamp();
    }

    // ── coins ──

    function _maker(uint256 i) internal pure returns (address) {
        return address(uint160(0xAAAA0000 + i));
    }

    /// @dev A wallet that nobody has seen before.
    function _newWallet(uint256 i) internal pure returns (address) {
        return address(uint160(0xBBBB0000 + i));
    }

    function _secret(uint256 i) internal pure returns (uint256) {
        return uint256(keccak256(abi.encode("maker", i))) % (BLS.Q - 1) + 1;
    }

    function _key(uint256 i) internal view returns (bytes memory) {
        return Prover.publicKey(_secret(i));
    }

    /// @dev A coin that graduated just now, made without Encore.
    function _coin(uint256 i) internal returns (address token) {
        vm.prank(_maker(i));
        token = four.create(address(0), "", i, RAISE, usd);
        four.graduate(token);
    }

    function _pool(address token) internal view returns (StandInPool) {
        (, address pair,,,,,,,,,) = book.coins(token);
        return StandInPool(pair);
    }

    /// @dev Trade until a coin's pool holds this much money.
    function _tradeTo(address token, uint256 money) internal {
        _pool(token).tradeTo(usd, money);
    }

    function _enter(uint256 i, address token) internal {
        bytes memory key = _key(i);
        vm.prank(_maker(i));
        book.enter(token, key);
    }

    function _refuse(uint256 i, address token, bytes4 why) internal {
        bytes memory key = _key(i);
        vm.prank(_maker(i));
        vm.expectRevert(why);
        book.enter(token, key);
    }

    /// @dev `count` makers whose coins lived, are in the book, and were there at a roll call.
    function _cast(uint256 count) internal returns (address[] memory tokens) {
        tokens = new address[](count);
        for (uint256 i; i < count; ++i) {
            tokens[i] = _coin(i);
            book.begin(tokens[i]);
        }
        skip(TRIAL);
        for (uint256 i; i < count; ++i) {
            _enter(i, tokens[i]);
        }
        skip(DAY);
        book.rollCall(0);
    }

    // ── proofs ──

    /// @dev Maker `i`, whose coin is at `place` in the crowd of the last roll call, stands behind a coin.
    function _proof(uint256 i, uint256 place, address token) internal view returns (bytes memory) {
        return _proof(i, place, token, 0, "");
    }

    /// @dev The same with a mask that has a date.
    function _proof(uint256 i, uint256 place, address token, uint64 round, bytes memory seal)
        internal
        view
        returns (bytes memory)
    {
        bytes memory ring = book.crowd(0, book.lastCall(0));
        Prover.Witness memory witness = Prover.Witness(place, _secret(i), uint160(token));
        return Prover.prove(ring, book.scope(), book.messageFor(token, round, seal), witness);
    }

    function _vouch(uint256 i, address token) internal {
        bytes memory proof = _proof(i, i, token);
        book.vouch(token, 0, book.lastCall(0), proof, 0, "");
    }

    function _crowdOf(address token) internal view returns (uint256 crowd) {
        (,,,,,,,,,, crowd) = book.coins(token);
    }

    function _alive(uint256 line) internal view returns (bool) {
        return book.living(0, book.lastCall(0)) >> line & 1 != 0;
    }
}
