// A secret number that comes out by itself on a day fixed in advance, and everybody can check today that it will.
//
// The number k behind the public point K = k·G is torn in two, a hundred times, in a new way each time: a + b = k.
// Both halves go into boxes that drand's round will open (drand.js). Then a hash over all of it, which nobody can
// steer, picks one half of each pair to be shown, together with the salt of its box.
//
// Whoever looks at a row makes the box of the half they see once more, and works out the point of the other half:
// K less the half they see. If one box in a pair is wrong, the row gives it away half of the time. To get a seal
// through that will not open, all hundred rows have to be wrong and unnoticed: one try in 2^100.
//
// On the day, a single row is enough. The half in its box and the half on show add up to k.
import { concatBytes, randomBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { normalizeZ } from "@noble/curves/abstract/curve.js";
import { bytesToNumberBE, numberToBytesBE } from "@noble/curves/utils.js";
import { BOX, locker, uint64, unlock } from "./drand.js";

export const ROWS = 100;
const ROW = 64 + BOX;
export const SEAL = 32 + ROWS * ROW;
const DOMAIN = utf8ToBytes("self-opening seal v1");

const order = (point) => point.constructor.Fn.ORDER;
const bytes = (n) => numberToBytesBE(n, 32);
const compressed = (point) => point.toBytes(true);
/** The same for many points. Together they are quicker. */
const allCompressed = (points) => normalizeZ(points[0].constructor, points).map(compressed);

/** Which half of each row is shown: bit i of the hash. */
const digest = (subject, rows) => {
  const { base, point, round, context } = subject;
  return sha256(concatBytes(DOMAIN, sha256(context), uint64(round), compressed(base), compressed(point), ...rows));
};
const bit = (hash, i) => (hash[i >> 3] >> (i & 7)) & 1;

/**
 * @param {object} subject
 * @param subject.base     G, a point of a curve of @noble/curves
 * @param {bigint} subject.secret  k
 * @param {number} subject.round   the round of drand that opens it
 * @param {Uint8Array} subject.context  what the seal is for. It is good for nothing else
 * @returns {Uint8Array} 22,432 bytes: the hash, then for each row the half on show, its salt, and the box of the other
 */
export function seal({ base, secret, round, context, random = randomBytes }) {
  const n = order(base), point = base.multiply(secret);
  const rows = Array.from({ length: ROWS }, () => {
    const a = 1n + (bytesToNumberBE(random(48)) % (n - 1n));
    return { a, halves: [a, (((secret - a) % n) + n) % n].map(bytes), salts: [random(32), random(32)] };
  });
  const boxes = locker(round)(rows.flatMap(({ halves, salts }) => halves.map((half, i) => [half, salts[i]])));
  rows.forEach((row, i) => { row.boxes = boxes.slice(2 * i, 2 * i + 2); });
  const points = allCompressed(rows.map(({ a }) => base.multiply(a)));
  const hash = digest({ base, point, round, context }, rows.flatMap(({ boxes }, i) => [points[i], ...boxes]));
  return concatBytes(hash, ...rows.flatMap(({ halves, salts, boxes }, i) => {
    const shown = bit(hash, i);
    return [halves[shown], salts[shown], boxes[1 - shown]];
  }));
}

const split = (sealed) => {
  if (sealed.length !== SEAL) throw new Error("a seal is 22,432 bytes");
  return {
    hash: sealed.subarray(0, 32),
    rows: Array.from({ length: ROWS }, (_, i) => {
      const row = sealed.subarray(32 + i * ROW, 32 + (i + 1) * ROW);
      return { half: row.subarray(0, 32), salt: row.subarray(32, 64), box: row.subarray(64) };
    }),
  };
};

/** Will this seal give away the number behind `point` when the round comes? Anybody can ask, at any time. */
export function holds({ base, point, round, context }, sealed) {
  try {
    const { hash, rows } = split(sealed), n = order(base), numbers = rows.map(({ half }) => bytesToNumberBE(half));
    if (numbers.some((number) => number >= n)) return false;
    const points = allCompressed(numbers.map((number, i) => {
      const seen = number === 0n ? base.constructor.ZERO : base.multiply(number);
      return bit(hash, i) ? point.subtract(seen) : seen;
    }));
    const mine = locker(round)(rows.map(({ half, salt }) => [half, salt]));
    const parts = rows.flatMap(({ box }, i) => [points[i], ...(bit(hash, i) ? [box, mine[i]] : [mine[i], box])]);
    return digest({ base, point, round, context }, parts).every((byte, i) => byte === hash[i]);
  } catch {
    return false;
  }
}

/** The number itself, once the round's signature is out. */
export function open({ base, point }, sealed, signature) {
  const n = order(base);
  for (const { half, box } of split(sealed).rows) {
    try {
      const secret = (bytesToNumberBE(half) + bytesToNumberBE(unlock(signature, box))) % n;
      if (secret !== 0n && base.multiply(secret).equals(point)) return secret;
    } catch {
      // A row that does not open. One that does is enough.
    }
  }
  throw new Error("this seal does not open");
}
