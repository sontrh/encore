// Writes the fixtures the Solidity tests read, so that js/ and src/ check each other.
// Keys come from a fixed seed; proofs are random, so they differ from run to run.
import fs from "node:fs";
import { bytesToHex, concatBytes, keccak, scalarFromHash, utf8ToBytes, word } from "../../js/curve.js";
import { prove, publicKey, tagFor } from "../../js/proof.js";
import { scopeOf, vouchFor } from "../../js/book.js";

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

// 2. A page of 24 coins, three of them dead, and two makers who stand behind new coins. The address is where the
//    test's book ends up.
const old = new URL("book.json", import.meta.url);
const book = process.env.BOOK ?? (fs.existsSync(old) ? JSON.parse(fs.readFileSync(old, "utf8")).book : "0x" + "00".repeat(20));
const dead = [2, 9, 23], count = 24, page = keys.slice(0, count);
const living = dead.reduce((bits, line) => bits & ~(1n << BigInt(line)), (1n << BigInt(count)) - 1n);
const vouches = [[0, "0x" + "77".repeat(20)], [22, "0x" + "88".repeat(20)]].map(([line, token]) => ({
  line, token, proof: hex(vouchFor({ secret: secret(line), key: page[line] }, { chainId: 31337, book, keys: page, living }, token)),
}));
save("book.json", { book, count, dead, keys: hex(concatBytes(...page)), scope: hex(scopeOf({ chainId: 31337, book })), vouches });
console.log("proofs, and a book of", count, "coins with", vouches.length, "vouches");
