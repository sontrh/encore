// The mask of whoever stands behind a coin, when it has a date to fall.
//
// The maker's secret number x makes the tag in their proof: tag = x·H, for a point H that belongs to the book. So the
// chain knows x·H, and nobody knows x. A mask with a date brings x along, under a seal that a round of drand opens
// (seal.js), and everybody can check today that it is the x of this very tag. On the day x is out. x·G is one of the
// keys in the book, and that is the coin.
import { concatBytes, decode, hashToPoint, hexToBytes, utf8ToBytes, word } from "./curve.js";
import { scopeOf } from "./book.js";
import { publicKey, SCOPE_TAG, tagOf } from "./proof.js";
import { holds, open, seal, SEAL } from "./seal.js";

const bases = new Map();
/** H, ready to be multiplied many times. */
function baseOf(place) {
  const scope = scopeOf(place), name = scope.join();
  if (!bases.has(name)) {
    const base = hashToPoint(scope, SCOPE_TAG);
    base.precompute(6);
    bases.set(name, base);
  }
  return bases.get(name);
}
/** A seal is good for one coin in one book, and for no other. */
const contextOf = ({ chainId, book }, token) => concatBytes(utf8ToBytes("Encore mask"), word(chainId), hexToBytes(book.slice(2)), hexToBytes(token.slice(2)));

/** @returns the mask for a coin that `record` stands behind, to fall when `round` is out: { round, seal } */
export const maskUntil = (round, record, place, token) =>
  ({ round, seal: seal({ base: baseOf(place), secret: record.secret, round, context: contextOf(place, token) }) });

/** What the book keeps for a coin: the proof, and right after it the seal, if there is one. */
export function papersIn(bytes, round) {
  const end = bytes.length - (Number(round) ? SEAL : 0);
  return { proof: bytes.subarray(0, end), mask: { round: Number(round), seal: bytes.subarray(end) } };
}

/** Will this mask fall on its date? */
export const willFall = ({ proof, mask }, place, token) =>
  holds({ base: baseOf(place), point: decode(tagOf(proof)), round: mask.round, context: contextOf(place, token) }, mask.seal);

/** Once the round is out: the secret, and the line of the coin that was under the mask. `signature` is drand's. */
export function takeOff({ proof, mask }, place, keys, signature) {
  const secret = open({ base: baseOf(place), point: decode(tagOf(proof)) }, mask.seal, signature), key = publicKey(secret);
  const line = keys.findIndex((each) => each.every((byte, i) => byte === key[i]));
  if (line < 0) throw new Error("this key is not in the book");
  return { secret, line };
}
