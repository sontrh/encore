import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { checkVouch, crowdOf, FOR_EVER, vouchFor } from "../../js/book.js";
import { concatBytes, hexToBytes, randomScalar } from "../../js/curve.js";
import { maskUntil, papersIn, takeOff, willFall } from "../../js/mask.js";
import { publicKey } from "../../js/proof.js";
import { SEAL } from "../../js/seal.js";

const bytes = (hex) => hexToBytes(hex.slice(2));
const saved = JSON.parse(fs.readFileSync(new URL("../fixtures/book.json", import.meta.url))), all = bytes(saved.keys);
const keys = Array.from({ length: saved.count }, (_, i) => all.subarray(i * 96, i * 96 + 96)), living = saved.dead.reduce((bits, line) => bits & ~(1n << BigInt(line)), (1n << BigInt(saved.count)) - 1n);
const place = { chainId: 31337, book: saved.book }, call = { ...place, keys, living }, [dated, stays] = saved.vouches, signature = bytes(saved.signature);
const papers = papersIn(concatBytes(bytes(dated.proof), bytes(dated.seal)), dated.round), other = "0x" + "aa".repeat(20);

test("the contract keeps the proof and the seal in one piece", () => {
  assert.equal(papers.mask.seal.length, SEAL);
  assert.ok(checkVouch(call, dated.token, papers.proof, papers.mask));
  const alone = papersIn(bytes(stays.proof), 0n);
  assert.deepEqual([alone.proof.length, alone.mask], [bytes(stays.proof).length, FOR_EVER]);
  assert.ok(checkVouch(call, stays.token, alone.proof, alone.mask));
});

test("a proof is good for its own mask only", () => {
  const { proof, mask } = papers;
  assert.ok(!checkVouch(call, dated.token, proof), "without the mask");
  assert.ok(!checkVouch(call, dated.token, proof, { ...mask, round: mask.round + 1 }), "with a later date");
  assert.ok(!checkVouch(call, dated.token, proof, { ...mask, seal: mask.seal.map((byte, i) => (i === 9999 ? byte ^ 1 : byte)) }), "with another seal");
});

test("everybody can check that a mask will fall, and on that day it does", () => {
  assert.ok(willFall(papers, place, dated.token));
  const { secret, line } = takeOff(papers, place, keys, signature);
  assert.equal(line, dated.line);
  assert.equal(secret, BigInt(dated.secret));
  assert.deepEqual(publicKey(secret), keys[line]);
});

test("a seal that will not open is found out at once", () => {
  assert.ok(!willFall(papers, place, other), "a seal from another coin");
  assert.ok(!willFall(papers, { ...place, chainId: 56 }, dated.token), "or from another chain");
  assert.ok(!willFall({ ...papers, mask: { ...papers.mask, round: papers.mask.round + 1 } }, place, dated.token), "for another date");
  // A maker who seals somebody else's secret, or just any number, under a proof that is good.
  const secret = randomScalar(), record = { secret, key: publicKey(secret) }, page = { ...call, keys: [...keys.slice(0, 5), record.key, ...keys.slice(6)] };
  const mask = maskUntil(papers.mask.round, { secret: secret + 1n }, place, other), proof = vouchFor(record, page, other, mask);
  assert.ok(checkVouch(page, other, proof, mask), "the contract would take it");
  assert.ok(!willFall({ proof, mask }, place, other), "and this page says so");
  assert.throws(() => takeOff({ proof, mask }, place, page.keys, signature), /does not open/);
});

test("no other day's number opens it", () => {
  // https://api.drand.sh/v2/beacons/quicknet/rounds/1000
  const early = hexToBytes("b44679b9a59af2ec876b1a6b1ad52ea9b1615fc3982b19576350f93447cb1125e342b73a8dd2bacbe47e4b6b63ed5e39");
  assert.throws(() => takeOff(papers, place, keys, early), /does not open/);
  assert.equal(crowdOf(keys, living).length, saved.count - saved.dead.length);
});
