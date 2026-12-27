// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {BLS} from "./BLS.sol";

/// @title One of many, and only once
/// @notice Checks a proof that says: "I hold the secret of one of these keys, and this is that key's tag for
///         this scope." It does not say which key. One key always makes the same tag for the same scope, so
///         using it twice shows.
///
/// @dev A one-out-of-many proof (Groth and Kohlweiss 2015, base-n digits as in Bootle et al. 2015), tied to a
///      tag in the way of Triptych (Noether and Goodell 2020). It needs no trusted setup and no circuit, only
///      the discrete logarithm problem in G1 (and DDH there, which keeps a tag from pointing at its key).
///
///      The ring holds keys M_0..M_(count-1); places up to 4^m are filled with the last key. For the hidden
///      index l, written in base 4, the prover commits to a mask a and to the digits s (one 1 in each row):
///        A = Com(a), B = Com(s), C = Com(a(1-2s)), D = Com(-a^2)
///        X_j = sum_i p_ij M_i + rho_j G and Y_j = rho_j H, where p_ij is the coefficient of x^j in
///        prod_j (s_j,i_j x + a_j,i_j)
///      and answers the challenge x with f = s x + a, zA, zC and z = secret x^m - sum_j rho_j x^j. Then
///        (1) A + x B                                        = Com(f; zA)
///        (2) x C + D                                        = Com(f(x-f); zC)
///        (3) sum_i (prod_j f_j,i_j) M_i - sum_j x^j X_j     = z G
///        (4) x^m tag - sum_j x^j Y_j                        = z H
///      (1) and (2) force one digit per row, (3) proves the secret of M_l, (4) proves tag = secret H. All four
///      are checked at once: weighted with powers of a second hash, they must add up to zero.
library OneOfMany {
    uint256 internal constant MAX_KEYS = 256;
    uint256 private constant Q = BLS.Q;

    bytes32 private constant DOMAIN = keccak256("Encore one-of-many v1");
    bytes private constant SCOPE_TAG = "ENCORE-V1-SCOPE-WITH-BLS12381G1_XMD:SHA-256_SSWU_RO_";

    /// @dev The generator G, then sixteen points for the digits: the hashes of 0 to 15 under
    ///      "ENCORE-V1-MATRIX-WITH-BLS12381G1_XMD:SHA-256_SSWU_RO_". A test derives them again.
    bytes internal constant BASES =
        hex"17f1d3a73197d7942695638c4fa9ac0fc3688c4f9774b905a14e3a3f171bac586c55e83ff97a1aeffb3af00adb22c6bb08b3f481e3aaa0f1a09e30ed741d8ae4fcf5e095d5d00af600db18cb2c04b3edd03cc744a2888ae40caa232946c5e7e1"
        hex"00b67f0c19a01fda9d9904f1e535a5b6cbe09fc14f59c88e8f2753c5a019c714b49974250ca61bb0a8ae33a3f9bcf82b049766b6bd0515b048887ea8674794fc6f6dad3f5d1a694df81ff70ed3d482a90f57f7a2315873a1a2a47f34a67ad636"
        hex"199fdb1413b65fd62187bf539bb7621629d9c1d7b2b06c26eec66c53b31be0186c92efbcc16f4990d920434b5dbc9cd90a1c2f8ed8bb9bc7df2579c8c173215be6b10ba26a019a900a8511b379f2631d8be714224c3d848f436be89729a79354"
        hex"0f5dd7c4f471784e7e390697ea087122d2f7b27cadc93a9e13197388b7c0f13d393951ffbb7ff640d2b947afce592a531187af696d76b2cceadefa0aa3d8fa4c9efabafd564a3b2ad864820ca36e90b60562459e160569d755e7222ce484fdfe"
        hex"18f491d67716bf32ef4062a883369e4d1348717650c8dd224498f98592a64025309b219d9d06244335af6970622555f3136240765617db46b8fc91f0509f0f85f5ad603d147db763f23d6166871a069a9e00a3ce413f91bdb132ddf36a0533de"
        hex"00651af471b615f5f9bdb12d9c09705f053914e23319b2879261f3ce52b094fd08bd80ecefba16ddeac0f1b7a560192a13ce4f39690adea2913cc29e2f138a307d7b57eb40634926c58d5854e2ed5307186d0ad38faa9f3a312a6eee6fa3cde2"
        hex"085d29105527fdfa200b21e5b7d8deb7576141a16e92fffa9a5612ec3e5b645ae50c0f7a2f3ba95996e117e2f900833e0d800148b811b5d1f578e5d54095290bbb46696df8ce3b37a95c761c9e3443afeb1af59eddec60287182189f71c6bb10"
        hex"090b80717f50d78e9b409ecf113cea723c7b3177e4b195524119552a62703ec33012af38f279e19243814e1e87e9aebf100f42076db6ab70540cdab688ed3908083eae8398e95c5fd6eb00d57528bed4e40a3c1c17a40f61abf63b2d825dc465"
        hex"041aa3e0b2ec3197d2c4e40a9caa28ae97a3880232411f96ad58f8f928e6d60f75865a75b759ed695f167adf389092bf09f88678ad356c42c932f2859f9834b369d8a808a2ae26fb6b6b48680f7409adccaf7f6492cdc5ddc9159d4bb64a94e1"
        hex"16539aa27c7a5b3abd336cbaf6314221bf21df2a1da93ffc10407634b9fe9a04fe6f4dc486aecf3e8e1e7268bd30597e05134deed493e72a1a7de6d41bf0c3737161a288899d58fd11c9474f0f4cdc403d03ce3dfbc6413c05cacbdeabab6df0"
        hex"15cc32e1db1356c28589ed72717be776672e65859fa862e7a1e887dece756e3a1e6486874387c7d417f0e294e942cc7b113a97a387e77054c4f4fb33aec46871c23376524666ccad8d5f08168b5e8079a7147c2bed0009f551219041c212b868"
        hex"158582c4615df1452985accab9456e812af40d4c3bfda8be6473d26d1e63b6989ef77f799e1ea3bd807d219aa11c935a13dbcad2a0db6411866fd71ac69583f298094d1d10fa42eb0255fcb10c455f87e09f038a3b1282c2252474932cbaffb8"
        hex"092ef32448799c2bb916f04d0a2813ea19a125a2f7e00ed74f0714e74f4e9e20b813342e186d23857b17624edb4de2b402cba73f28c3d10ec4c996e642976518ef9172426af610067d2356b38a09e1273f1b30ab750adabc437380de46ef1119"
        hex"072813a3a8c63ea7c74ac09e9282435e5119322eee139693d36d55f2717fbc110c1a0228210aad8efb482e2b5a181dd21568fddb2deede54d71f110f72c0dce638e9bd1268371b79972f6f8e7c0091834075396ef7642c4de7365ed986c0f0cc"
        hex"175d1233306fe04a20bfe2fc89b0c40ca3a84332df5bdf9bcd891908f468f2fdb5354e16b749493d50dfefe8204d820e15059a0449b645c468010bd05db5eb3a46a0f6ba2b7d5412e6b656b24a66390c24035cbeb66901850a36c82e3b678330"
        hex"0913a778578d23dbea181cf5d1acb6d1658c3b2a768fc343cf35c180a33755f9af23c60521c9970587559bd9115de38e166deb49215967a1fc7b4c360b6b75e3d514b50a3211b8db2d0f2e7e6632ba0a24891f5e6f7f8cd0b1b8051afa107414"
        hex"108d85ee33946773927b5b90e423adaef912dfc72cb0a0858625e35ae54119b713ef6450e15e009baff640a8086fb6ed060af2854f1913fb616af774a5cfe170ad2f0c1bff112c184f5d9f0feed8291cd9fd130ba264d650bf00c3d9f18a2e3a";

    error BadCrowd();
    error BadProof();

    /// @dev One check in progress: where the next (point, scalar) pair goes, and the numbers all terms share.
    struct Check {
        uint256 cursor;
        uint256 m; // digits
        uint256 x; // the challenge
        uint256 w; // the weight that keeps the four equations apart
        bytes bases;
    }

    /// @notice How many base-4 digits it takes to number a crowd of `count`.
    function digits(uint256 count) internal pure returns (uint256) {
        if (count < 2 || count > MAX_KEYS) revert BadCrowd();
        return count <= 4 ? 1 : count <= 16 ? 2 : count <= 64 ? 3 : 4;
    }

    /// @param ring    the crowd's keys, 96 bytes each; the caller vouches that each is a valid key
    /// @param scope   what the tag is for
    /// @param message what the proof is bound to
    /// @param proof   tag, A, B, C, D, X_j, Y_j (96 bytes each), f (three per digit), zA, zC, z (32 each)
    function verify(bytes memory ring, bytes32 scope, bytes32 message, bytes calldata proof)
        internal
        view
        returns (bool)
    {
        uint256 count = ring.length / 96;
        Check memory c;
        c.m = digits(count);
        uint256 headLength = (5 + 2 * c.m) * 96;
        if (proof.length != headLength + (3 * c.m + 3) * 32) revert BadProof();
        // A tag at infinity would belong to the secret 0.
        if (bytes32(proof[0:32]) | bytes32(proof[32:64]) | bytes32(proof[64:96]) == 0) revert BadProof();

        c.x = _scalarHash(abi.encodePacked(DOMAIN, scope, message, keccak256(ring), proof[:headLength]));
        c.w = _scalarHash(abi.encodePacked(c.x, proof[headLength:]));

        // 4m digit points, the keys, G, the proof's own 5 + 2m points, and H.
        bytes memory pairs = new bytes(160 * (4 * c.m + count + 1 + 5 + 2 * c.m + 1));
        uint256 start;
        assembly ("memory-safe") {
            start := add(pairs, 32)
        }
        c.cursor = start;
        c.bases = BASES;
        _keysAndDigits(c, ring, proof[headLength:]);
        _proofPoints(c, proof);
        _scopePoint(c, scope, _scalar(proof[headLength:], 3 * c.m + 2));

        return keccak256(BLS.msm(pairs)) == keccak256(new bytes(128));
    }

    /// @notice The key and the tag that a secret makes, 96 bytes each. Only for a secret that is none any more.
    function keyAndTag(uint256 secret, bytes32 scope) internal view returns (bytes memory key, bytes memory tag) {
        bytes memory g = BASES;
        assembly ("memory-safe") {
            mstore(g, 96) // the first of them
        }
        key = BLS.unpad(BLS.msm(abi.encodePacked(BLS.pad(g), secret)));
        tag = BLS.unpad(BLS.msm(abi.encodePacked(BLS.hashToG1(scope, SCOPE_TAG), secret)));
    }

    /// @dev The terms of (1), (2) and (3) that are not points of the proof: digit points, keys and G.
    function _keysAndDigits(Check memory c, bytes memory ring, bytes calldata answers) private pure {
        uint256[] memory weights = new uint256[](1 << (2 * c.m));
        uint256 left = mulmod(c.w, c.w, Q);
        weights[0] = left;
        for (uint256 j; j < c.m; ++j) {
            uint256[4] memory f = _digitRow(answers, j, c.x);
            _digitPoints(c, j, f);
            _spread(weights, 1 << (2 * j), f);
            left = mulmod(left, c.x, Q);
        }

        // The keys' weights add up to w^2 x^m. The last key also stands in every empty place, so it takes
        // whatever the others leave.
        uint256 last = ring.length / 96 - 1;
        for (uint256 i; i < last; ++i) {
            _put(c, ring, i, weights[i]);
            left = addmod(left, Q - weights[i], Q);
        }
        _put(c, ring, last, left);

        // G: -(zA + w zC + w^2 z)
        uint256 blind = addmod(_scalar(answers, 3 * c.m), mulmod(c.w, _scalar(answers, 3 * c.m + 1), Q), Q);
        blind = addmod(blind, mulmod(mulmod(c.w, c.w, Q), _scalar(answers, 3 * c.m + 2), Q), Q);
        _put(c, c.bases, 0, _negate(blind));
    }

    /// @dev f for one digit. The first entry is not sent: a row adds up to x.
    function _digitRow(bytes calldata answers, uint256 j, uint256 x) private pure returns (uint256[4] memory f) {
        f[1] = _scalar(answers, 3 * j);
        f[2] = _scalar(answers, 3 * j + 1);
        f[3] = _scalar(answers, 3 * j + 2);
        f[0] = addmod(x, Q - addmod(addmod(f[1], f[2], Q), f[3], Q), Q);
    }

    /// @dev The points for digit j, each with -(f + w f(x - f)): its share of (1) and (2).
    function _digitPoints(Check memory c, uint256 j, uint256[4] memory f) private pure {
        for (uint256 i; i < 4; ++i) {
            uint256 square = mulmod(c.w, mulmod(f[i], addmod(c.x, Q - f[i], Q), Q), Q);
            _put(c, c.bases, 1 + 4 * j + i, _negate(addmod(f[i], square, Q)));
        }
    }

    /// @dev Multiply the table of weights out by one more digit: from `size` entries to four times as many.
    function _spread(uint256[] memory weights, uint256 size, uint256[4] memory f) private pure {
        for (uint256 i; i < size; ++i) {
            uint256 weight = weights[i];
            weights[i] = mulmod(weight, f[0], Q);
            weights[size + i] = mulmod(weight, f[1], Q);
            weights[2 * size + i] = mulmod(weight, f[2], Q);
            weights[3 * size + i] = mulmod(weight, f[3], Q);
        }
    }

    /// @dev tag, A, B, C, D, X_j, Y_j with their weights.
    function _proofPoints(Check memory c, bytes calldata proof) private pure {
        uint256 w2 = mulmod(c.w, c.w, Q);
        uint256 w3 = mulmod(w2, c.w, Q);
        uint256 xPower = 1;
        for (uint256 j; j < c.m; ++j) {
            _copy(c, proof, 5 + j, _negate(mulmod(w2, xPower, Q)));
            _copy(c, proof, 5 + c.m + j, _negate(mulmod(w3, xPower, Q)));
            xPower = mulmod(xPower, c.x, Q);
        }
        _copy(c, proof, 0, mulmod(w3, xPower, Q));
        _copy(c, proof, 1, 1);
        _copy(c, proof, 2, c.x);
        _copy(c, proof, 3, mulmod(c.w, c.x, Q));
        _copy(c, proof, 4, c.w);
    }

    /// @dev H, the point the scope hashes to: -w^3 z.
    function _scopePoint(Check memory c, bytes32 scope, uint256 z) private view {
        bytes memory h = BLS.hashToG1(scope, SCOPE_TAG);
        uint256 scalar = _negate(mulmod(mulmod(mulmod(c.w, c.w, Q), c.w, Q), z, Q));
        uint256 to = c.cursor;
        assembly ("memory-safe") {
            mcopy(to, add(h, 32), 128)
            mstore(add(to, 128), scalar)
        }
    }

    function _scalarHash(bytes memory input) private pure returns (uint256) {
        return uint256(keccak256(input)) % Q;
    }

    /// @dev Only the canonical form of a scalar is accepted.
    function _scalar(bytes calldata answers, uint256 place) private pure returns (uint256 value) {
        value = uint256(bytes32(answers[32 * place:32 * place + 32]));
        if (value >= Q) revert BadProof();
    }

    function _negate(uint256 a) private pure returns (uint256) {
        return a == 0 ? 0 : Q - a;
    }

    /// @dev Write point number `place` of a packed list, padded, with its scalar. The buffer starts as zeros.
    function _put(Check memory c, bytes memory points, uint256 place, uint256 scalar) private pure {
        uint256 to = c.cursor;
        assembly ("memory-safe") {
            let from := add(add(points, 32), mul(place, 96))
            mcopy(add(to, 16), from, 48)
            mcopy(add(to, 80), add(from, 48), 48)
            mstore(add(to, 128), scalar)
        }
        c.cursor = to + 160;
    }

    /// @dev The same for a point of the proof.
    function _copy(Check memory c, bytes calldata proof, uint256 place, uint256 scalar) private pure {
        uint256 to = c.cursor;
        assembly ("memory-safe") {
            let from := add(proof.offset, mul(place, 96))
            calldatacopy(add(to, 16), from, 48)
            calldatacopy(add(to, 80), add(from, 48), 48)
            mstore(add(to, 128), scalar)
        }
        c.cursor = to + 160;
    }
}
