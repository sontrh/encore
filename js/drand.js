// drand quicknet: every three seconds a network of independent operators signs the number of the round.
// Nobody has a signature before its time, and everybody has it afterwards. https://docs.drand.love
//
// So a round's signature is a key that the whole world gets on a day known in advance. `locker` encrypts to it.
// This is drand's own scheme, tlock, byte for byte: https://eprint.iacr.org/2023/189
import { normalizeZ } from "@noble/curves/abstract/curve.js";
import { bls12_381 } from "@noble/curves/bls12-381.js";
import { bytesToNumberBE } from "@noble/curves/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { concatBytes, hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";

export const CHAIN = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
export const GENESIS = 1692803367;
export const PERIOD = 3;
const TAG = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";
export const PUBLIC_KEY =
  "83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a";

const { G1, G2, fields: { Fp12, Fr } } = bls12_381;
const key = G2.Point.fromHex(PUBLIC_KEY);
const base = G2.Point.BASE;
base.precompute(6);

/** The first round published at or after `time` (unix seconds). */
export const roundAt = (time) => (time <= GENESIS ? 1 : Math.ceil((time - GENESIS) / PERIOD) + 1);
export const timeOf = (round) => GENESIS + (round - 1) * PERIOD;

export const uint64 = (n) => {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(n));
  return bytes;
};
const pointOf = (round) => G1.hashToCurve(sha256(uint64(round)), { DST: TAG });

/** Any one of these will do: a signature proves itself, so it does not matter who hands it over. */
const SOURCES = [
  (round) => `https://api.drand.sh/v2/beacons/quicknet/rounds/${round}`,
  (round) => `https://drand.cloudflare.com/${CHAIN}/public/${round}`,
  (round) => `https://api.drand.sh/${CHAIN}/public/${round}`,
];

/** @returns {Promise<Uint8Array>} the round's 48-byte signature, checked */
export async function fetchSignature(round) {
  let failure;
  for (const source of SOURCES) {
    try {
      const reply = await fetch(source(round), { signal: AbortSignal.timeout(8000) });
      if (!reply.ok) throw new Error(`drand answered ${reply.status}`);
      const body = await reply.json();
      const signature = hexToBytes(body.signature);
      if (body.round !== round || !verify(round, signature)) throw new Error("drand sent something else");
      return signature;
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

/** Is this the network's signature on that round? */
export function verify(round, signature) {
  try {
    const product = bls12_381.pairingBatch([
      { g1: G1.Point.fromBytes(signature).negate(), g2: base },
      { g1: pointOf(round), g2: key },
    ]);
    return Fp12.eql(product, Fp12.ONE);
  } catch {
    return false;
  }
}

/// Locking

export const BOX = 160;
const xor = (a, b) => a.map((byte, i) => byte ^ b[i]);
const hash = (label, ...parts) => sha256(concatBytes(utf8ToBytes(label), ...parts));

/** The order in which tlock writes the twelve numbers of a pairing: highest first. */
const pad = (element) => {
  const bytes = Fp12.toBytes(element);
  const parts = Array.from({ length: 12 }, (_, i) => bytes.subarray(48 * i, 48 * i + 48));
  return hash("IBE-H2", ...parts.reverse());
};

function scalar(sigma, message) {
  const seed = hash("IBE-H3", sigma, message);
  for (let i = 1; ; i++) {
    const candidate = sha256(concatBytes(Uint8Array.of(i & 255, i >> 8), seed));
    candidate[0] >>= 1;
    const n = bytesToNumberBE(candidate);
    if (n < Fr.ORDER) return n;
  }
}

/** Powers of one element, out of a table: five bits of the exponent at a time. */
function powersOf(element) {
  const table = [];
  for (let window = 0; window < 51; window++) {
    const row = [Fp12.ONE, element];
    for (let i = 2; i < 32; i++) row.push(Fp12.mul(row[i - 1], element));
    table.push(row);
    element = Fp12.mul(row[31], element);
  }
  return (exponent) => {
    let product = Fp12.ONE;
    for (const row of table) {
      const digit = Number(exponent & 31n);
      if (digit) product = Fp12.mul(product, row[digit]);
      exponent >>= 5n;
    }
    return product;
  };
}

/**
 * Locks 32-byte messages until a round. The same message and salt always give the same box, so whoever is shown
 * both can check a box today.
 * @returns {(pairs: [message: Uint8Array, salt: Uint8Array][]) => Uint8Array[]} a box of 160 bytes for each pair
 */
export function locker(round) {
  const power = powersOf(bls12_381.pairing(pointOf(round), key));
  return (pairs) => {
    const numbers = pairs.map(([message, salt]) => scalar(salt, message));
    const points = normalizeZ(G2.Point, numbers.map((r) => base.multiply(r))); // all at once, which is quicker
    return pairs.map(([message, salt], i) => concatBytes(
      points[i].toBytes(true),
      xor(salt, pad(power(numbers[i]))),
      xor(message, hash("IBE-H4", salt)),
    ));
  };
}

/** Opens a box with the signature of its round. Throws if it was not made the right way. */
export function unlock(signature, box) {
  const point = G2.Point.fromBytes(box.subarray(0, 96));
  const salt = xor(box.subarray(96, 128), pad(bls12_381.pairing(G1.Point.fromBytes(signature), point)));
  const message = xor(box.subarray(128, 160), hash("IBE-H4", salt));
  if (!base.multiply(scalar(salt, message)).equals(point)) throw new Error("this box does not open");
  return message;
}
