// The rehearsal's other thread: the chain, the time, and everybody but the visitor.
import { bytesToHex, hexToBytes, randomScalar } from "../js/curve.js";
import { crowdOf, vouchFor, checkVouch, FOR_EVER } from "../js/book.js";
import { fetchSignature, roundAt } from "../js/drand.js";
import { maskUntil, papersIn, takeOff, willFall } from "../js/mask.js";
import { encodeParams } from "../js/openfour.js";
import { publicKey } from "../js/proof.js";
import { CHAIN, DAY, RAISE, Theatre, TRIAL } from "./engine.js";
import code from "./contracts.json" with { type: "json" };

const NAMES = ["TOAST", "GOOSE", "PICKLE", "SOCKS", "WALRUS", "BISCUIT", "TURNIP", "OTTER", "KAZOO", "MITTEN", "WAFFLE", "BEETLE", "TEAPOT", "YETI", "RADISH", "PUDDLE", "LLAMA", "ACORN", "NOODLE", "MUFFIN"];
const NEW = ["COMET", "LANTERN", "MARBLE", "PEBBLE"];
const DOOMED = 4; // so that the book has a crowd, and the visitor sees that not everybody makes it
const wallet = () => "0x" + bytesToHex(crypto.getRandomValues(new Uint8Array(20)));
const shuffled = (list) => list.map((each) => [Math.random(), each]).sort(([a], [b]) => a - b).map(([, each]) => each);
const tell = (event, detail) => postMessage({ event, detail });
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let theatre, coins, call, serial = 1n;
const backers = new Map(); // which coin is behind each encore. Only the people in question know this

const acts = {
  /** Twenty-one coins sell out on the same day. One is the visitor's. */
  async open(symbol) {
    theatre = await Theatre.open(code, Math.floor(Date.now() / 1000) - TRIAL - 2 * DAY);
    const fates = shuffled(NAMES.map((_, i) => i < DOOMED));
    const me = { symbol, maker: wallet(), mine: true };
    coins = shuffled([me, ...NAMES.map((name, i) => ({ symbol: name === symbol ? name + "2" : name, maker: wallet(), doomed: fates[i] ? 3 + Math.floor(Math.random() * 14) : 0 }))]);
    for (const coin of coins) {
      coin.token = (await theatre.create(coin.maker, serial++)).result;
      await theatre.graduate(coin.token);
      await theatre.write("begin", [coin.token]);
      coin.level = 1;
    }
    return { coins: coins.map(({ symbol, maker, token, mine }) => ({ symbol, maker, token, mine })), book: theatre.book };
  },

  /** Thirty days of trading. A pool at 1 holds what it opened with. At 0.22 nearly every coin is back in it. */
  async month() {
    for (let day = 1; day <= 30; day++) {
      theatre.time += DAY;
      for (const coin of coins) {
        const drift = coin.doomed && day >= coin.doomed ? 0.22 + (coin.level - 0.22) * 0.35 : coin.level * (0.86 + Math.random() * 0.31);
        coin.level = Math.min(3, Math.max(coin.doomed && day >= coin.doomed ? 0.22 : 0.8, drift));
        await theatre.trade(coin.token, (RAISE * 98n * BigInt(Math.round(coin.level * 1000))) / 100_000n);
      }
      tell("day", { day, levels: coins.map(({ level }) => level) });
      await pause(90);
    }
  },

  /** Everybody whose coin lived goes into the book, the visitor with the key they give. */
  async enter(key) {
    let gas;
    for (const coin of coins) {
      if (!coin.mine) coin.secret = randomScalar();
      const theirs = coin.mine ? hexToBytes(key.slice(2)) : publicKey(coin.secret);
      try {
        ({ gas } = await theatre.write("enter", [coin.token, "0x" + bytesToHex(theirs)], coin.maker));
        coin.line = Number(await theatre.read("count").then(([entered]) => entered)) - 1;
        tell("entered", { token: coin.token, line: coin.line });
      } catch (error) {
        tell("refused", { token: coin.token, why: error.message });
      }
      await pause(60);
    }
    return { gas };
  },

  async roll() {
    theatre.time = Math.max(theatre.time + DAY, Math.floor(Date.now() / 1000));
    const { gas } = await theatre.write("rollCall", [0n]);
    const time = await theatre.read("lastCall", 0n), living = await theatre.read("living", 0n, time);
    const [entered] = await theatre.read("count"), [, keys] = await theatre.read("lines", 0n, entered);
    call = { chainId: CHAIN, book: theatre.book, page: 0, time: Number(time), living, keys: keys.map((each) => hexToBytes(each.slice(2))) };
    return { gas, time: call.time, living: living.toString(), crowd: crowdOf(call.keys, living).length };
  },

  /** A new wallet makes a new coin, with a proof. The secret is only used here, to make it. */
  encore: async (secret, symbol, round) => encore(coins.find(({ mine }) => mine), BigInt(secret), symbol, round),

  /** Others do the same tonight, so that there is something to compare with. One of them never wants to be known. */
  async others(round) {
    const behind = shuffled(coins.filter(({ mine, line }) => !mine && line !== undefined)).slice(0, 3);
    for (const [i, coin] of behind.entries()) tell("encore", await encore(coin, coin.secret, NEW[i], i === 1 ? 0 : round));
  },

  /** The date has come. One number from drand opens all the seals, and nobody is asked. */
  async fall(round) {
    const signature = await fetchSignature(round);
    for (const token of backers.keys()) {
      const papers = await papersOf(token);
      if (papers.mask.round !== round) continue;
      const { secret, line } = takeOff(papers, call, call.keys, signature);
      const { gas } = await theatre.write("unmask", [secret, BigInt(line)]);
      tell("fallen", { token, gas, behind: (await theatre.read("masks", token))[2] });
      await pause(700);
    }
  },

  /** Try to break it. Every one of these has to be refused by the contracts. */
  async cheat(name, secret) {
    const maker = wallet(), next = async () => (await theatre.addressOf(serial, maker));
    const make = async (proof) => theatre.create(maker, serial, encodeParams({ page: 0, time: call.time, proof }));
    const mine = coins.find(({ mine }) => mine), dead = coins.find(({ line }) => line === undefined);
    if (name === "again") return void await make(prove(secret, mine.line, await next()));
    if (name === "catch") {
      const other = coins.find(({ mine, line, token }) => !mine && line !== undefined && ![...backers.values()].includes(token));
      return void await make(prove(other.secret, other.line, wallet()));
    }
    if (name === "nobody") return void await make("0x" + bytesToHex(vouchForStranger(await next())));
    if (name === "none") return void await theatre.create(maker, serial, "0x");
    if (name === "early") {
      for (const token of backers.keys()) {
        const papers = await papersOf(token);
        if (papers.mask.round) return void takeOff(papers, call, call.keys, await fetchSignature(roundAt(Date.now() / 1000) - 2));
      }
    }
    if (name === "steal") {
      const theirs = coins.find(({ line, mine }) => line !== undefined && !mine);
      return void await theatre.write("enter", [theirs.token, "0x" + bytesToHex(publicKey(randomScalar()))], maker);
    }
    if (name === "pump") {
      // The maker of a dead coin starts its trial again and pumps the pool a hundredfold for ten days of the thirty.
      const back = theatre.time;
      await theatre.write("begin", [dead.token], dead.maker);
      theatre.time += 20 * DAY;
      await theatre.trade(dead.token, RAISE * 100n);
      theatre.time += 10 * DAY;
      try { await theatre.write("enter", [dead.token, "0x" + bytesToHex(publicKey(randomScalar()))], dead.maker); } finally { theatre.time = back; }
    }
  },

  /** From what the contract keeps, as a buyer would. */
  async verify(token) {
    const papers = await papersOf(token);
    return { proof: checkVouch(call, token, papers.proof, papers.mask), seal: papers.mask.round ? willFall(papers, call, token) : undefined };
  },
};

const papersOf = async (token) => papersIn(hexToBytes((await theatre.read("papersOf", token)).slice(2)), (await theatre.read("masks", token))[0]);
const prove = (secret, line, token, mask) => "0x" + bytesToHex(vouchFor({ secret: BigInt(secret), key: call.keys[line] }, call, token, mask));

/** A made-up key at a stranger's place: the best somebody without a record can do. */
function vouchForStranger(token) {
  const secret = randomScalar(), keys = [...call.keys];
  const line = keys.findIndex((_, i) => (BigInt(call.living) >> BigInt(i)) & 1n);
  keys[line] = publicKey(secret);
  return vouchFor({ secret, key: keys[line] }, { ...call, keys }, token);
}

/** The proof comes with the coin. If the mask has a date, the proof and the seal go ahead, straight to the book. */
async function encore(coin, secret, symbol, round) {
  const maker = wallet(), requestId = serial++, token = await theatre.addressOf(requestId, maker);
  const mask = round ? maskUntil(round, { secret }, call, token) : FOR_EVER, proof = prove(secret, coin.line, token, mask);
  let gas = 0;
  if (round) ({ gas } = await theatre.write("vouch", [token, 0n, BigInt(call.time), proof, BigInt(round), "0x" + bytesToHex(mask.seal)], maker));
  gas += (await theatre.create(maker, requestId, round ? "0x" : encodeParams({ page: 0, time: call.time, proof }))).gas;
  backers.set(token, coin.token);
  return { symbol, maker, token, gas, round };
}

// One thing at a time, in the order it was asked.
let line = Promise.resolve();
onmessage = ({ data: { id, name, args } }) => {
  line = line.then(() => acts[name](...args)).then((result) => postMessage({ id, result }), (error) => postMessage({ id, error: error.message }));
};
