// A record is one secret number. Its public half went into the book with a coin that lived. Whoever has the secret can
// stand behind one new coin with it, once.
import { bytesToHex, concatBytes, hexToBytes, keccak, randomScalar, scalarFromHash, utf8ToBytes, word } from "./curve.js";
import { publicKey } from "./proof.js";

/** What the wallet that made the coin signs. It can sign the same again later, to get a lost record back. */
export const recordMessage = ({ chainId, book, coin }) =>
  `This makes your Encore record.\n\nCoin: ${coin.toLowerCase()}\nBook: ${book.toLowerCase()}\nChain: ${chainId}\n\n` +
  `Anyone who gets this signature can use your record. Sign it only on the Encore site.`;

export const recordFromSignature = (signature, about) =>
  makeRecord(scalarFromHash(keccak(concatBytes(utf8ToBytes("Encore record"), hexToBytes(signature.slice(2))))), about);

export const randomRecord = (about) => makeRecord(randomScalar(), about);

const makeRecord = (secret, { chainId, book, coin }) => ({
  chainId, book: book.toLowerCase(), coin: coin.toLowerCase(), secret, key: publicKey(secret),
});

export const recordToFile = ({ chainId, book, coin, secret }) =>
  JSON.stringify({ note: "Encore record. Keep it to yourself: whoever has it can use it.", chainId, book, coin, secret: "0x" + bytesToHex(word(secret)) }, null, 2);

export function recordFromFile(text) {
  let file = {};
  try { file = JSON.parse(text); } catch { /* the check below says it */ }
  const { chainId, book, coin, secret } = file ?? {}, isAddress = (value) => /^0x[0-9a-f]{40}$/.test(value);
  if (!Number.isInteger(chainId) || !isAddress(book) || !isAddress(coin) || !/^0x[0-9a-f]{64}$/.test(secret)) {
    throw new Error("This is not an Encore record.");
  }
  return makeRecord(BigInt(secret), { chainId, book, coin });
}
