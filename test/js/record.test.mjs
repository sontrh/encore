import assert from "node:assert/strict";
import test from "node:test";
import { bytesToHex } from "../../js/curve.js";
import { publicKey } from "../../js/proof.js";
import { randomRecord, recordFromFile, recordFromSignature, recordMessage, recordToFile } from "../../js/record.js";

const about = { chainId: 97, book: "0xAbCdEf0123456789aBcDeF0123456789abcdef01", coin: "0x00000000000000000000000000000000000Beef4" };
const signature = "0x" + "5a".repeat(65);

test("the same signature makes the same record, another one makes another", () => {
  const one = recordFromSignature(signature, about), two = recordFromSignature(signature, about);
  assert.equal(one.secret, two.secret);
  assert.deepEqual(one.key, publicKey(one.secret));
  assert.notEqual(recordFromSignature("0x" + "5b".repeat(65), about).secret, one.secret);
  assert.notEqual(randomRecord(about).secret, randomRecord(about).secret);
});

test("the message names the coin, the book and the chain, however they are written", () => {
  const message = recordMessage(about);
  for (const part of [about.coin.toLowerCase(), about.book.toLowerCase(), "Chain: 97"]) assert.ok(message.includes(part));
  assert.equal(recordMessage({ ...about, coin: about.coin.toLowerCase(), book: about.book.toUpperCase().replace("X", "x") }), message);
  assert.notEqual(recordMessage({ ...about, coin: about.book }), message);
});

test("a record survives its file", () => {
  const record = randomRecord(about), again = recordFromFile(recordToFile(record));
  assert.deepEqual(again, record);
  assert.equal(bytesToHex(again.key), bytesToHex(publicKey(record.secret)));
});

test("other files are refused", () => {
  const file = JSON.parse(recordToFile(randomRecord(about)));
  for (const bad of ["", "null", "[]", "not json", JSON.stringify({ ...file, secret: "0x12" }), JSON.stringify({ ...file, coin: "<b>" }), JSON.stringify({ ...file, chainId: "97" }), JSON.stringify({ ...file, book: undefined })]) {
    assert.throws(() => recordFromFile(bad), /not an Encore record/);
  }
});
