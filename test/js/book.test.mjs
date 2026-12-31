import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { decodeAbiParameters } from "viem";
import { castFrom } from "../../js/ahead.js";
import { checkVouch, crowdOf, messageFor, MIN_CROWD, scopeOf, vouchFor } from "../../js/book.js";
import { bytesToHex, hexToBytes, randomScalar } from "../../js/curve.js";
import { encodeParams } from "../../js/openfour.js";
import { publicKey, tagOf } from "../../js/proof.js";

const saved = JSON.parse(fs.readFileSync(new URL("../fixtures/book.json", import.meta.url)));
const all = hexToBytes(saved.keys.slice(2)), keys = Array.from({ length: saved.count }, (_, i) => all.subarray(i * 96, i * 96 + 96));
const living = saved.dead.reduce((bits, line) => bits & ~(1n << BigInt(line)), (1n << BigInt(saved.count)) - 1n);
const call = { chainId: 31337, book: saved.book, keys, living }, [vouch, other] = saved.vouches;
const A = "0x" + "aa".repeat(20), B = "0x" + "bb".repeat(20);

test("the proofs that the contract accepts are accepted here, for their coin only", () => {
  const mask = { round: vouch.round, seal: hexToBytes(vouch.seal.slice(2)) }, proof = hexToBytes(vouch.proof.slice(2));
  assert.equal("0x" + bytesToHex(scopeOf(call)), saved.scope);
  assert.ok(checkVouch(call, vouch.token, proof, mask));
  assert.ok(checkVouch(call, other.token, hexToBytes(other.proof.slice(2))));
  assert.ok(!checkVouch(call, other.token, proof, mask));
  assert.ok(!checkVouch({ ...call, living: living | 4n }, vouch.token, proof, mask), "another crowd");
  assert.ok(!checkVouch({ ...call, chainId: 97 }, vouch.token, proof, mask), "another chain");
});

test("the crowd is the living, in the order of the book", () => {
  const crowd = crowdOf(keys, living);
  assert.equal(crowd.length, saved.count - saved.dead.length);
  assert.equal(crowd[2], keys[3], "line 2 is dead");
});

test("a record has one tag, whichever coin it is used for", () => {
  const secret = randomScalar(), record = { secret, key: publicKey(secret) }, page = { ...call, keys: [...keys.slice(0, 5), record.key, ...keys.slice(6)] };
  const [one, two] = [A, B].map((token) => vouchFor(record, page, token));
  assert.deepEqual(tagOf(one), tagOf(two));
  assert.notDeepEqual(one, two);
  assert.ok(checkVouch(page, A, one) && checkVouch(page, B, two) && !checkVouch(page, A, two));
  assert.notDeepEqual(tagOf(vouchFor(record, { ...page, book: A }, A)), tagOf(one), "in another book it has another");
  assert.notDeepEqual(messageFor({ ...call, token: A }), messageFor({ ...call, token: B }));
});

test("no proof for the dead, and none in a small crowd", () => {
  const secret = randomScalar(), record = { secret, key: publicKey(secret) };
  assert.throws(() => vouchFor(record, call, A), /was not at the roll call/);
  const page = { ...call, keys: [record.key, ...keys.slice(1)] };
  assert.throws(() => vouchFor(record, { ...page, living: living & ~1n }, A), /was not at the roll call/);
  assert.throws(() => vouchFor(record, { ...page, living: (1n << BigInt(MIN_CROWD - 1)) - 1n }, A), /no crowd to hide in/);
});

test("the module gets one tuple, as OpenFour wants it", () => {
  const params = encodeParams({ page: 3, time: 1_800_000_000, proof: "0xc0de" });
  const [{ a, b, c }] = decodeAbiParameters([{ type: "tuple", components: [{ type: "uint256", name: "a" }, { type: "uint256", name: "b" }, { type: "bytes", name: "c" }] }], params);
  assert.deepEqual([a, b, c], [3n, 1_800_000_000n, "0xc0de"]);
  assert.equal(BigInt(params.slice(0, 66)), 32n, "an offset comes first");
});

test("a crowd of real coins: the strongest, one for each maker, and the visitor's own", () => {
  const coin = (token, maker, held, own = 10n) => ({ token, maker, held, own, least: 100n, most: 50n });
  const trials = [coin("a", "0xAA", 150n), coin("b", "0xAA", 900n), coin("c", "0xBB", 99n), coin("d", "0xCC", 300n), coin("e", "0xDD", 800n, 51n), coin("f", "0xEE", 200n), coin("g", "0xee", 100n)];
  const names = (...args) => castFrom(trials, ...args).map(({ token }) => token).join("");
  assert.equal(names(), "bdfg", "not c, which is too poor, nor e, whose coins are back in the pool, nor a, whose maker is in already");
  assert.equal(names(undefined, 2), "bd");
  assert.equal(names("0xaa", 3), "bad", "both of the visitor's, and in front, so that the limit does not cut them off");
});
