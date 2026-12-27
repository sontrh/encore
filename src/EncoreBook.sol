// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {BLS} from "./lib/BLS.sol";
import {OneOfMany} from "./lib/OneOfMany.sol";
import {Stored} from "./lib/Stored.sol";
import {IClassicLauncher, IPair, IPairs} from "./interfaces/IFourMeme.sol";
import {IOpenFourCore} from "./openfour/interfaces/IOpenFourCore.sol";

/// @title The book of coins that lived
/// @notice Whoever made a Four.meme coin that lives can enter it here, with a key. Later the holder of that key can
///         stand behind one new coin, from any wallet. The book checks a proof that says "one of the living coins on
///         this page is mine", and that the key was never used before. It learns nothing else, so neither does anybody.
///
///         One living coin is good for one encore. If the new coin lives too, its maker can enter it in turn.
///
///         Whoever stands behind a coin wears a mask, and may set a date for it to fall. Then their secret number comes
///         along, under a seal that drand's timelock opens on that day, and everybody can see whose coin it was. Nobody
///         can put that off, the maker included.
/// @dev No owner, no pause, no upgrade, and no money in it.
contract EncoreBook {
    struct Coin {
        uint256 sum; // the pool's running sum of "coins per unit of money", when we last looked
        address pair;
        uint40 seen; // when we last looked
        bool first; // the coin is the pair's token0
        bool alive; // what the last roll call found
        uint128 least; // the money that the burned part of the pool has to hold
        uint128 most; // and how many of the coins it may hold: half of all there are
        uint32 line; // its place in the book, counted from 1. Zero: not entered
        uint32 page; // the crowd that the one who stands behind this coin hides in:
        uint40 time; // a page of the book, as of a roll call,
        uint16 crowd; // and how many living coins were on it. Zero: nobody stands behind this coin
    }

    struct Mask {
        uint64 round; // of drand. Once it is out, so is the number under the seal. Zero: the mask stays on
        address papers; // where the proof and the seal are stored
        address behind; // the coin in the book, once the mask is off
    }

    /// @notice Lines on a page. A proof is about one page, so this is the largest crowd there is.
    uint256 public constant PAGE = OneOfMany.MAX_KEYS;
    /// @notice With fewer living coins than this on a page, a proof would point at somebody.
    uint256 public constant MIN_CROWD = 16;
    /// @notice The length of a seal: see js/seal.js.
    uint256 public constant SEAL = 22_432;
    /// @dev Four.meme sends a pool's shares here when a coin graduates. They can never come back.
    address private constant DEAD = 0x000000000000000000000000000000000000dEaD;

    IOpenFourCore public immutable openFour;
    /// @notice Four.meme's older launcher. Zero on a network that has none.
    IClassicLauncher public immutable classic;
    IPairs public immutable pairs;
    /// @notice How long a coin has to live before it can be entered.
    uint256 public immutable trial;
    /// @notice The time from one roll call to the next: a day. Shorter on a test network.
    uint256 public immutable day;
    /// @notice A key makes one and the same tag for whatever it is used here. That is how a second use shows.
    bytes32 public immutable scope;

    /// @notice The least that the burned part of a pool has to hold, by the money it is in. Zero: not accepted.
    mapping(address money => uint256) public floorOf;
    mapping(address token => Coin) public coins;
    /// @notice The coin on each line.
    address[] public roll;
    /// @notice The coins that somebody in the book stands behind.
    address[] public encores;
    /// @notice The coin that a tag was used for.
    mapping(bytes32 tag => address) public backs;
    /// @notice The mask of whoever stands behind a coin.
    mapping(address token => Mask) public masks;
    /// @notice Who was alive at a roll call: one bit for each line of the page.
    mapping(uint256 page => mapping(uint256 time => uint256)) public living;
    mapping(uint256 page => uint256) public lastCall;

    bytes32[3][] private _keys;
    mapping(bytes32 => bool) private _taken;

    event Began(address indexed token);
    event Entered(address indexed token, uint256 line);
    event RollCalled(uint256 indexed page, uint256 time, uint256 living);
    event Vouched(address indexed token, uint256 page, uint256 time, uint256 crowd, uint64 round);
    event Unmasked(address indexed token, address indexed behind);

    error UnknownCoin();
    error MoneyNotAccepted();
    error NoPool();
    error NotYourCoin();
    error TooEarly();
    error NotAlive();
    error AlreadyEntered();
    error BadKey();
    error NoSuchPage();
    error OldRollCall();
    error CrowdTooSmall();
    error AlreadyVouched();
    error RecordUsed();
    error BadProof();
    error BadDate();
    error BadSeal();
    error WrongSecret();

    constructor(
        IOpenFourCore openFour_,
        IClassicLauncher classic_,
        IPairs pairs_,
        uint256 trial_,
        uint256 day_,
        address[] memory monies,
        uint256[] memory floors
    ) {
        openFour = openFour_;
        classic = classic_;
        pairs = pairs_;
        trial = trial_;
        day = day_;
        scope = keccak256(abi.encode(block.chainid, address(this)));
        for (uint256 i; i < monies.length; ++i) {
            floorOf[monies[i]] = floors[i];
        }
    }

    // ── how a coin gets into the book ──

    /// @notice Start the trial of a coin that graduated. Anybody can; only its maker can start it again.
    function begin(address token) external {
        (address maker, address money) = facts(token);
        Coin storage coin = coins[token];
        if (coin.line != 0) revert AlreadyEntered();
        if (coin.seen != 0 && msg.sender != maker) revert NotYourCoin();
        if (floorOf[money] == 0) revert MoneyNotAccepted();
        address pair = pairs.getPair(token, money);
        if (pair == address(0)) revert NoPool();

        coin.pair = pair;
        coin.first = IPair(pair).token0() == token;
        coin.least = SafeCast.toUint128(floorOf[money]);
        coin.most = SafeCast.toUint128(IERC20(token).totalSupply() / 2);
        _look(coin);
        emit Began(token);
    }

    /// @notice Enter a coin that lived. For its maker, once the trial is over.
    /// @param key x·G for a secret x, 96 bytes. The secret is what stands behind a new coin later.
    function enter(address token, bytes calldata key) external {
        (address maker,) = facts(token);
        Coin storage coin = coins[token];
        if (msg.sender != maker) revert NotYourCoin();
        if (coin.line != 0) revert AlreadyEntered();
        if (coin.seen == 0 || block.timestamp < coin.seen + trial) revert TooEarly();
        if (!_alive(coin)) revert NotAlive();
        if (_taken[keccak256(key)] || !BLS.isKey(key)) revert BadKey();

        _taken[keccak256(key)] = true;
        _keys.push([bytes32(key[0:32]), bytes32(key[32:64]), bytes32(key[64:96])]);
        roll.push(token);
        coin.line = uint32(roll.length);
        _look(coin);
        emit Entered(token, roll.length);
    }

    /// @notice Write down who on a page is alive. Anybody can, at any time; each coin is looked at once a day.
    function rollCall(uint256 page) external {
        uint256 end = Math.min((page + 1) * PAGE, roll.length);
        if (page * PAGE >= end) revert NoSuchPage();
        uint256 found;
        for (uint256 i = page * PAGE; i < end; ++i) {
            Coin storage coin = coins[roll[i]];
            if (block.timestamp >= coin.seen + day) {
                coin.alive = _alive(coin);
                _look(coin);
            }
            if (coin.alive) found |= 1 << (i % PAGE);
        }
        living[page][block.timestamp] = found;
        lastCall[page] = block.timestamp;
        emit RollCalled(page, block.timestamp, found);
    }

    // ── a new coin ──

    /// @notice Stand behind a coin without saying who does. The coin need not exist yet.
    /// @param time a roll call of the last two days
    /// @param proof made for this one coin and this one mask, so it does not matter who sends it, or who copies it
    /// @param round the round of drand that takes the mask off, or zero
    /// @param seal the maker's secret number, locked until that round, or nothing. Whether it will really open cannot be
    ///        checked in here, but by everybody else, from this moment on
    function vouch(address token, uint256 page, uint256 time, bytes calldata proof, uint64 round, bytes calldata seal)
        external
    {
        bytes32 tag = keccak256(proof[0:96]);
        // Somebody sent this very proof ahead of its maker. That changes nothing.
        if (backs[tag] == token) return;
        if (backs[tag] != address(0)) revert RecordUsed();
        Coin storage coin = coins[token];
        if (coin.crowd != 0) revert AlreadyVouched();
        if (block.timestamp > time + 2 * day) revert OldRollCall();
        if (seal.length != (round == 0 ? 0 : SEAL)) revert BadSeal();
        if (round != 0 && (timeOf(round) <= block.timestamp || timeOf(round) > block.timestamp + 366 days)) {
            revert BadDate();
        }
        bytes memory ring = crowd(page, time);
        if (!OneOfMany.verify(ring, scope, messageFor(token, round, seal), proof)) revert BadProof();

        backs[tag] = token;
        (coin.page, coin.time, coin.crowd) = (uint32(page), uint40(time), uint16(ring.length / 96));
        masks[token] = Mask(round, Stored.put(bytes.concat(proof, seal)), address(0));
        encores.push(token);
        emit Vouched(token, page, time, coin.crowd, round);
    }

    /// @notice Take a mask off, for good. This takes the maker's secret number: they can do it whenever they like, and
    ///         everybody else once the date has come.
    /// @param line the coin's line in the book, counted from 0
    function unmask(uint256 secret, uint256 line) external {
        (bytes memory key, bytes memory tag) = OneOfMany.keyAndTag(secret, scope);
        address token = backs[keccak256(tag)];
        if (token == address(0) || keccak256(key) != keccak256(abi.encodePacked(_keys[line]))) revert WrongSecret();
        masks[token].behind = roll[line];
        emit Unmasked(token, roll[line]);
    }

    // ── views ──

    /// @notice Who made a coin, and in what money it trades, as Four.meme's own contracts have it.
    function facts(address token) public view returns (address maker, address money) {
        (, maker,,,,,,,, money,,,,,,,,,,) = openFour.tokens(token);
        if (maker == address(0) && address(classic) != address(0)) {
            (, money,,,,,,,,,,,) = classic._tokenInfos(token);
            (maker,,) = classic._tokenInfoExs(token);
            if (money == address(0)) money = openFour.wrappedNative();
        }
        if (maker == address(0)) revert UnknownCoin();
    }

    /// @notice What the burned part of a coin's pool held on average since we last looked: money, and coins.
    function held(address token) external view returns (uint256 money, uint256 own) {
        return _held(coins[token]);
    }

    /// @notice The keys of the coins that were alive at a roll call: what a proof hides among.
    function crowd(uint256 page, uint256 time) public view returns (bytes memory ring) {
        uint256 bits = living[page][time];
        ring = new bytes(96 * PAGE);
        uint256 size;
        for (uint256 i = page * PAGE; bits != 0; ++i) {
            if (bits & 1 != 0) {
                bytes32[3] storage key = _keys[i];
                (bytes32 a, bytes32 b, bytes32 c) = (key[0], key[1], key[2]);
                assembly ("memory-safe") {
                    let to := add(add(ring, 32), size)
                    mstore(to, a)
                    mstore(add(to, 32), b)
                    mstore(add(to, 64), c)
                }
                size += 96;
            }
            bits >>= 1;
        }
        if (size < 96 * MIN_CROWD) revert CrowdTooSmall();
        assembly ("memory-safe") {
            mstore(ring, size)
        }
    }

    /// @notice What a proof for this coin and this mask is bound to.
    function messageFor(address token, uint64 round, bytes calldata seal) public view returns (bytes32) {
        return keccak256(abi.encode(block.chainid, address(this), token, round, keccak256(seal)));
    }

    /// @notice The proof that somebody stands behind a coin, and right after it the seal, if the mask has a date. With
    ///         `crowd` this is all it takes to check both again.
    function papersOf(address token) external view returns (bytes memory) {
        return Stored.get(masks[token].papers);
    }

    /// @notice When drand signs this round. A round comes every three seconds.
    function timeOf(uint64 round) public pure returns (uint256) {
        return 1_692_803_367 + (uint256(round) - 1) * 3;
    }

    /// @notice Lines of the book, for whoever wants to read it.
    function lines(uint256 from, uint256 to) external view returns (address[] memory tokens, bytes[] memory keys) {
        tokens = new address[](to - from);
        keys = new bytes[](to - from);
        for (uint256 i; i < to - from; ++i) {
            tokens[i] = roll[from + i];
            keys[i] = abi.encodePacked(_keys[from + i]);
        }
    }

    function count() external view returns (uint256 entered, uint256 vouched) {
        return (roll.length, encores.length);
    }

    // ── inside ──

    function _look(Coin storage coin) private {
        coin.sum = _sum(coin);
        coin.seen = uint40(block.timestamp);
    }

    /// @dev Pancake's V2 pools keep a sum of their price over every second, in both directions. We take the one that
    ///      counts coins per unit of money, as of now.
    function _sum(Coin storage coin) private view returns (uint256 sum) {
        IPair pair = IPair(coin.pair);
        (uint256 own, uint256 money, uint32 time) = pair.getReserves();
        sum = coin.first ? pair.price1CumulativeLast() : pair.price0CumulativeLast();
        if (!coin.first) (own, money) = (money, own);
        // The sum and the time are both made to wrap around.
        unchecked {
            if (money != 0) sum += ((own << 112) / money) * (uint32(block.timestamp) - time);
        }
    }

    /// @dev Alive: there is real money in the pool, and most of the coins are in people's hands. When everybody has
    ///      sold, the coins are back in the pool. The money cannot tell, because a part of it can never leave.
    function _alive(Coin storage coin) private view returns (bool) {
        (uint256 money, uint256 own) = _held(coin);
        return money >= coin.least && own <= coin.most;
    }

    /// @dev The burned part of the pool is a share s of sqrt(coins · money). At p coins per unit of money that is
    ///      s / sqrt(p) of money and s · sqrt(p) of coins. We put in the average of p. Bad times weigh more in it
    ///      than good ones, so pumping the pool up for a while gains next to nothing. The fees that a pool earns come
    ///      on top and are not counted.
    function _held(Coin storage coin) private view returns (uint256 money, uint256 own) {
        if (coin.seen == 0 || coin.seen == block.timestamp) return (0, 0);
        uint256 root;
        unchecked {
            root = Math.sqrt((_sum(coin) - coin.sum) / (block.timestamp - coin.seen)); // times 2^56
        }
        if (root == 0) return (0, 0);
        uint256 burned = IPair(coin.pair).balanceOf(DEAD);
        return ((burned << 56) / root, (burned * root) >> 56);
    }
}
