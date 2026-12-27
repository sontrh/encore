// Writes the fixtures the Solidity tests read, so that js/ and src/ check each other.
// Keys come from a fixed seed; proofs are random, so they differ from run to run.
import fs from "node:fs";
import { bytesToHex, concatBytes, keccak, scalarFromHash, utf8ToBytes, word } from "../../js/curve.js";
import { prove, publicKey, tagFor } from "../../js/proof.js";
import { FOR_EVER, scopeOf, vouchFor } from "../../js/book.js";
import { maskUntil } from "../../js/mask.js";

const hex = (bytes) => "0x" + bytesToHex(bytes);
const save = (name, value) => fs.writeFileSync(new URL(name, import.meta.url), JSON.stringify(value, null, 1) + "\n");
const secret = (i) => scalarFromHash(keccak(utf8ToBytes(`fixture key ${i}`)));
const keys = Array.from({ length: 256 }, (_, i) => publicKey(secret(i)));

// 1. Proofs for crowds of 2 to 256.
const scope = keccak(utf8ToBytes("fixture scope")), message = word(0xc0de);
save("proofs.json", {
  proofs: [[2, 0], [3, 2], [4, 3], [5, 4], [16, 0], [17, 16], [64, 33], [65, 7], [200, 199], [256, 137]].map(
    ([count, index]) => {
      const ring = keys.slice(0, count);
      return {
        count, index, scope: hex(scope), message: hex(message), ring: hex(concatBytes(...ring)),
        tag: hex(tagFor(secret(index), scope)),
        proof: hex(prove({ ring, index, secret: secret(index), scope, message })),
      };
    },
  ),
});

// 2. A page of 24 coins, three of them dead, and two makers who stand behind new coins. The mask of the first has a
//    date, that of the second stays on. The address is where the test's book ends up, in December 2023: that way
//    drand's number of the date is out already.
const old = new URL("book.json", import.meta.url);
const book = process.env.BOOK ?? (fs.existsSync(old) ? JSON.parse(fs.readFileSync(old, "utf8")).book : "0x" + "00".repeat(20));
const dead = [2, 9, 23], count = 24, page = keys.slice(0, count);
const living = dead.reduce((bits, line) => bits & ~(1n << BigInt(line)), (1n << BigInt(count)) - 1n);
const ROUND = 3_493_279, SIGNATURE = "0x82cfa18d9a7e71d1c1b32febd51c3c8b61d0e38638e81d47ef900d521edcabe0fc08750072a8e733b0f439ff48c88b01"; // https://api.drand.sh/v2/beacons/quicknet/rounds/3493279
const place = { chainId: 31337, book };
const vouches = [[0, "0x" + "77".repeat(20), ROUND], [22, "0x" + "88".repeat(20), 0]].map(([line, token, round]) => {
  const record = { secret: secret(line), key: page[line] }, mask = round ? maskUntil(round, record, place, token) : FOR_EVER;
  return { line, token, round, seal: hex(mask.seal), proof: hex(vouchFor(record, { ...place, keys: page, living }, token, mask)), secret: hex(word(secret(line))) };
});
save("book.json", { book, count, dead, keys: hex(concatBytes(...page)), scope: hex(scopeOf(place)), signature: SIGNATURE, vouches });
console.log("proofs, and a book of", count, "coins with", vouches.length, "vouches");
