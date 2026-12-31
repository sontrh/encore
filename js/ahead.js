// BNB Chain, a month from now. The first trials there are still running, so nobody can have an encore yet. But a node
// can be asked: if these makers entered their coins on the day the trials are over, and Four.meme had added the module
// to its launcher, what would the contracts say?
//
// That is one eth_simulateV1 call. The contracts on BNB Chain answer it, with the coins, makers and pools of this very
// minute. Nothing in it is signed, nothing is sent, and nothing of it stays.
import { concatHex, decodeErrorResult, decodeFunctionResult, encodeAbiParameters, encodeFunctionData, getContractAddress, keccak256, parseEther, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { MIN_CROWD, vouchFor } from "./book.js";
import { bookAbi, networks, passes, readMoves, readTrials } from "./chain.js";
import { bytesToHex, hexToBytes } from "./curve.js";
import { roundAt, timeOf } from "./drand.js";
import { maskUntil, willFall } from "./mask.js";
import { addressOfCoin, coreAbi, encodeParams, registryAbi, signCreation, TEST_SIGNER } from "./openfour.js";
import { randomRecord } from "./record.js";

const CHAIN = 56, HOUR = 3600, { book, core, standard } = networks[CHAIN];
const PRESET = BigInt(standard) + 1_000_000n; // a number that Four.meme has not given to anything
const MODULE = keccak256(toHex("module.data.encore")), WBNB = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
/** A node works on a question for 50 million gas and no more. A hundred makers who enter their coins take 31 million. */
export const CROWD = 100;

const hex = (bytes) => "0x" + bytesToHex(bytes), wallet = () => hex(crypto.getRandomValues(new Uint8Array(20)));
const toBook = (from, functionName, args) => ({ from, to: book, data: encodeFunctionData({ abi: bookAbi, functionName, args }) });

/** What a contract gave back, or its refusal by name. */
function answer({ status, returnData, gasUsed, error }) {
  if (status === "0x1") return { data: returnData, gas: Number(gasUsed) };
  let name;
  try { name = decodeErrorResult({ abi: [...bookAbi, ...coreAbi], data: error?.data ?? returnData }).errorName; } catch { name = error?.message; }
  throw new Error(name ?? "refused");
}

/**
 * The coins to hide among: those that stand best today, one for each maker, so that a hundred coins are a hundred wallets.
 * @param trials  the coins on trial, each with what the contract has seen of it
 * @param mine    a wallet that made some of them, to have them in it for sure
 */
export function castFrom(trials, mine, size = CROWD) {
  const strength = ({ held, least, own, most }) => Math.min(Number((held * 1000n) / least), Number((most * 1000n) / (own + 1n)));
  const isMine = ({ maker }) => maker.toLowerCase() === mine?.toLowerCase(), makers = new Set();
  const best = trials.filter(passes).sort((a, b) => isMine(b) - isMine(a) || strength(b) - strength(a));
  return best.filter((coin) => isMine(coin) || (!makers.has(coin.maker) && makers.add(coin.maker))).slice(0, size);
}
/** In the order they come in, the lines of the book would say who was asked first. */
const shuffled = (all) => all.map((each) => [crypto.getRandomValues(new Uint32Array(1))[0], each]).sort(([a], [b]) => a - b).map(([, each]) => each);

/** @param list  the coins on trial: js/on-trial.json */
export async function lookAhead(client, list, { mine, size } = {}) {
  const read = (address, abi, functionName, ...args) => client.readContract({ address, abi, functionName, args });
  const [seen, trial, registry, owner, { timestamp }] = await Promise.all([
    readTrials(client, book, list.map(({ token }) => token)), read(book, bookAbi, "trial"), read(core, coreAbi, "registry"), read(core, coreAbi, "owner"), client.getBlock(),
  ]);
  const [keeper, preset, implementation, deployer] = await Promise.all([
    read(registry, registryAbi, "owner"), read(registry, registryAbi, "getPreset", BigInt(standard)),
    read(registry, registryAbi, "getPresetTokenImpl", BigInt(standard)), read(registry, registryAbi, "createDeployer"),
  ]);
  const trials = seen.map((each, i) => ({ ...list[i], ...each, face: i })).filter(({ line }) => !line), dead = trials.find((coin) => !passes(coin));
  const cast = shuffled(castFrom(trials, mine, size)).map((coin) => ({ ...coin, record: randomRecord({ chainId: CHAIN, book, coin: coin.token }) }));
  const enterAt = Math.max(...cast.map(({ seen }) => seen + Number(trial)), Number(timestamp)) + HOUR, rollAt = enterAt + 24 * HOUR;

  // Four.meme's part: its team would look at the module, and add it and a kind of coin that has it.
  const { default: code } = await import("../web/contracts.json", { with: { type: "json" } });
  const us = wallet(), module = getContractAddress({ from: us, nonce: 0n }), anybody = wallet();
  const added = [
    { from: us, data: concatHex([code.module, encodeAbiParameters([{ type: "address" }], [book])]) },
    { from: keeper, to: registry, data: encodeFunctionData({ abi: registryAbi, functionName: "upsertModule", args: [MODULE, module, 5,
      { moduleId: MODULE, version: "1.0.0", name: "Encore", description: "No coin without a record", author: us, feeShareBps: 0 }, true] }) },
    { from: keeper, to: registry, data: encodeFunctionData({ abi: registryAbi, functionName: "upsertPreset", args: [{ ...preset, id: PRESET, name: "Encore", customDataId: MODULE }] }) },
    { from: owner, to: core, data: encodeFunctionData({ abi: coreAbi, functionName: "setSigner", args: [privateKeyToAccount(TEST_SIGNER).address] }) },
  ];
  const entries = cast.map(({ maker, token, record }) => toBook(maker, "enter", [token, hex(record.key)]));

  let question;
  /** Everybody enters, a day later the roll is called, and then comes what we want to know. */
  async function ask(...calls) {
    question = { jsonrpc: "2.0", id: 1, method: "eth_simulateV1", params: [{ validation: false, blockStateCalls: [
      { blockOverrides: { time: toHex(enterAt) }, calls: entries },
      { blockOverrides: { time: toHex(rollAt) }, calls: [toBook(anybody, "rollCall", [0n]), ...added, ...calls] },
    ] }, "latest"] };
    const [first, second] = await client.request({ method: question.method, params: question.params });
    return { entered: first.calls, prelude: second.calls.slice(0, 1 + added.length), answers: second.calls.slice(1 + added.length) };
  }

  let serial = BigInt(Date.now());
  const place = (maker, requestId) => addressOfCoin({ requestId, presetId: PRESET, maker, implementation, deployer });
  /** A new coin, made in Four.meme's launcher. */
  async function creation(maker, requestId, symbol, proof) {
    const args = await signCreation({
      chainId: CHAIN, maker, presetId: PRESET, requestId, until: rollAt + HOUR, name: symbol, symbol, money: WBNB, raise: parseEther("18"),
      supply: parseEther("1000000000"), sale: parseEther("800000000"), params: proof ? encodeParams({ page: 0, time: rollAt, proof: hex(proof) }) : "0x",
    });
    return { from: maker, to: core, data: encodeFunctionData({ abi: coreAbi, functionName: "createToken", args }) };
  }

  const [opening, moves] = await Promise.all([
    ask(await creation(anybody, serial++, "NOBODY"), toBook(anybody, "living", [0n, BigInt(rollAt)]), toBook(anybody, "crowd", [0n, BigInt(rollAt)])),
    readMoves(client, cast).catch(() => []), // nice to have
  ]);
  opening.prelude.forEach(answer);
  const living = BigInt(answer(opening.answers[1]).data), ring = hexToBytes(decodeFunctionResult({ abi: bookAbi, functionName: "crowd", data: opening.answers[2].returnData }).slice(2));
  const keys = Array.from({ length: ring.length / 96 }, (_, i) => ring.slice(96 * i, 96 * i + 96));
  const all = { chainId: CHAIN, book, keys, living: (1n << BigInt(keys.length)) - 1n };
  const coins = cast.map(({ symbol, token, maker, face, record }, i) => ({ symbol, token, maker, face, move: moves[i], yours: maker.toLowerCase() === mine?.toLowerCase(), alive: keys.some((key) => hex(key) === hex(record.key)) }));
  if (keys.length < MIN_CROWD) throw new Error("CrowdTooSmall");

  let mineNow; // the encore that was made: { requestId, maker, token, proof, record, symbol }
  return {
    coins, dead, enterAt, rollAt, living, crowd: keys.length,
    /** The prices once more: { token: up or down }. */
    moves: async () => Object.fromEntries((await readMoves(client, cast)).map((move, i) => [cast[i].token, move])),
    /** The question that was asked last, for whoever wants to send it to a node of their own. */
    question: () => JSON.stringify(question),

    /**
     * The maker of coin `i` makes a new one, from a wallet that nobody has seen.
     * @param days  after which the mask falls, or 0. A mask with a date goes to the book ahead of the coin.
     */
    async encore(i, symbol, days = 0) {
      const { record } = cast[i], maker = wallet(), requestId = serial++, token = place(maker, requestId);
      const mask = days ? maskUntil(roundAt(rollAt + days * 24 * HOUR), record, all, token) : undefined, proof = vouchFor(record, all, token, mask);
      const ahead = mask ? [toBook(maker, "vouch", [token, 0n, BigInt(rollAt), hex(proof), BigInt(mask.round), hex(mask.seal)])] : [];
      const { answers } = await ask(...ahead, await creation(maker, requestId, symbol, mask ? undefined : proof), toBook(anybody, "coins", [token]));
      const [coin, made, ...vouched] = answers.reverse().map(answer);
      if (BigInt(made.data) !== BigInt(token)) throw new Error("The coin came out at another address than the proof was made for.");
      mineNow = { requestId, maker, token, proof, record, symbol, mask };
      return {
        symbol, maker, token, gas: made.gas + (vouched[0]?.gas ?? 0), bytes: proof.length, falls: mask && timeOf(mask.round),
        crowd: decodeFunctionResult({ abi: bookAbi, functionName: "coins", data: coin.data })[10],
      };
    },

    /** What a buyer can check from the first minute: that the seal will open on its day, with the right secret inside. */
    willFall: () => willFall({ proof: mineNow.proof, mask: mineNow.mask }, all, mineNow.token),

    /** Ways around it. The contracts have to refuse each one, with their own words. */
    async cheat(name) {
      const thief = wallet(), requestId = serial++, { proof, record, maker, symbol } = mineNow;
      const last = async (...calls) => answer((await ask(...calls)).answers.at(-1));
      if (name === "none") return last(await creation(thief, requestId, symbol));
      if (name === "catch") return last(await creation(thief, requestId, symbol, proof));
      if (name === "again") {
        // The record is used up by the first of the two, whether or not that one's mask has a date.
        const first = vouchFor(record, all, mineNow.token);
        return last(toBook(maker, "vouch", [mineNow.token, 0n, BigInt(rollAt), hex(first), 0n, "0x"]), await creation(thief, requestId, symbol, vouchFor(record, all, place(thief, requestId))));
      }
      const { key } = randomRecord({ chainId: CHAIN, book, coin: thief });
      if (name === "steal") return last(toBook(thief, "enter", [trials.find(({ token }) => !cast.some((coin) => coin.token === token)).token, hex(key)]));
      if (name === "dead") return last(toBook(dead.maker, "enter", [dead.token, hex(key)]));
      throw new Error(`no such trick: ${name}`);
    },
  };
}
