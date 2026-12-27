// What the book knows, worked out the same way outside the chain.
import { concatBytes, hexToBytes, keccak, word } from "./curve.js";
import { prove, verify } from "./proof.js";

export const PAGE = 256;
export const MIN_CROWD = 16;

const address = (hex) => concatBytes(new Uint8Array(12), hexToBytes(hex.slice(2)));

/** What a tag is for: this one book, whatever it is used for there. */
export const scopeOf = ({ chainId, book }) => keccak(concatBytes(word(chainId), address(book)));

/** A mask that stays on. One with a date is made by js/mask.js. */
export const FOR_EVER = { round: 0, seal: new Uint8Array() };

/** What a proof is bound to: this one coin, and this one mask. */
export const messageFor = ({ chainId, book, token }, { round, seal } = FOR_EVER) =>
  keccak(concatBytes(word(chainId), address(book), address(token), word(round), keccak(seal)));

/** The crowd at a roll call: the lines of the page whose bit is set. */
export const crowdOf = (keys, living) => keys.filter((_, line) => (BigInt(living) >> BigInt(line)) & 1n);

/**
 * Stand behind a coin.
 * @param record  { secret: bigint, key: Uint8Array }, ours
 * @param call    { chainId, book, keys, living }: the page's keys, and the bits of a roll call
 * @param token   the coin's address. It need not exist yet.
 * @param mask    { round, seal }
 */
export function vouchFor(record, { chainId, book, keys, living }, token, mask) {
  const ring = crowdOf(keys, living);
  if (ring.length < MIN_CROWD) throw new Error(`only ${ring.length} living coins on this page: no crowd to hide in`);
  const same = (key) => key.every((byte, i) => byte === record.key[i]);
  const index = ring.findIndex(same);
  if (index < 0) throw new Error("this record's coin was not at the roll call");
  return prove({ ring, index, secret: record.secret, scope: scopeOf({ chainId, book }), message: messageFor({ chainId, book, token }, mask) });
}

/** What the contract checked when the coin was made. Anybody can check it again. */
export const checkVouch = ({ chainId, book, keys, living }, token, proof, mask) =>
  verify({ ring: crowdOf(keys, living), scope: scopeOf({ chainId, book }), message: messageFor({ chainId, book, token }, mask), proof });
