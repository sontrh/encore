// Reading the book, for the site and for the bots. Only views: free nodes do not keep old logs.
import { createPublicClient, custom, fallback, http, parseAbi } from "viem";
import { bsc, bscTestnet } from "viem/chains";
import { hexToBytes } from "./curve.js";
import { PAGE } from "./book.js";
import { papersIn } from "./mask.js";
import networks from "./networks.json" with { type: "json" };

export { networks };
export const chains = { 56: bsc, 97: bscTestnet };
export const ZERO = "0x0000000000000000000000000000000000000000";

export const bookAbi = parseAbi([
  "function trial() view returns (uint256)",
  "function day() view returns (uint256)",
  "function openFour() view returns (address)",
  "function floorOf(address money) view returns (uint256)",
  "function count() view returns (uint256 entered, uint256 vouched)",
  "function lines(uint256 from, uint256 to) view returns (address[] tokens, bytes[] keys)",
  "function encores(uint256) view returns (address)",
  "function coins(address token) view returns (uint256 sum, address pair, uint40 seen, bool first, bool alive, uint128 least, uint128 most, uint32 line, uint32 page, uint40 time, uint16 crowd)",
  "function masks(address token) view returns (uint64 round, address papers, address behind)",
  "function papersOf(address token) view returns (bytes)",
  "function living(uint256 page, uint256 time) view returns (uint256)",
  "function crowd(uint256 page, uint256 time) view returns (bytes ring)",
  "function lastCall(uint256 page) view returns (uint256)",
  "function facts(address token) view returns (address maker, address money)",
  "function held(address token) view returns (uint256 money, uint256 own)",
  "function begin(address token)",
  "function enter(address token, bytes key)",
  "function rollCall(uint256 page)",
  "function vouch(address token, uint256 page, uint256 time, bytes proof, uint64 round, bytes seal)",
  "function unmask(uint256 secret, uint256 line)",
  "error UnknownCoin()", "error MoneyNotAccepted()", "error NoPool()", "error NotYourCoin()", "error TooEarly()", "error NotAlive()",
  "error AlreadyEntered()", "error BadKey()", "error NoSuchPage()", "error OldRollCall()", "error CrowdTooSmall()",
  "error AlreadyVouched()", "error RecordUsed()", "error BadProof()", "error BadDate()", "error BadSeal()", "error WrongSecret()",
  "error PrecompileFailed()", "error CannotStore()",
  "error NoRecord()", "error OnlyOpenFour()",
]);

export const tokenAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address, address) view returns (uint256)",
  "function approve(address, uint256) returns (bool)",
  "function mint(address, uint256)",
]);

/** Free nodes hang now and then. One that is silent for a while gets company, and whoever answers first is heard. */
export const soonest = (nodes, patience = 2_500) => (options) => {
  const all = nodes.map((node) => node({ ...options, retryCount: 0 }));
  const request = (question) => new Promise((resolve, reject) => {
    let asked = 0, failed = 0, answered = false, timer;
    const next = () => {
      clearTimeout(timer);
      if (answered || asked === all.length) return;
      timer = setTimeout(next, patience);
      all[asked++].request(question).then((answer) => { answered = true; clearTimeout(timer); resolve(answer); }, (error) => (++failed === all.length ? reject(error) : next()));
    };
    next();
  });
  return custom({ request }, { retryCount: 0 })(options);
};

export function connect(chainId = 97, url, batchSize = 1_024) {
  const nodes = networks[chainId].rpc.map((each) => http(each, { timeout: 12_000 }));
  // On BNB Chain we only read. Where we also write, one node at a time: another one may be a block behind.
  const transport = url ? http(url) : chainId === 56 ? soonest(nodes) : fallback(nodes);
  return createPublicClient({ chain: chains[chainId], transport, batch: { multicall: { batchSize } }, pollingInterval: 1_000 });
}

const reader = (client, address, abi) => (functionName, ...args) => client.readContract({ address, abi, functionName, args });

const inPages = async (count, size, read) => {
  const pages = [];
  for (let from = 0; from < count; from += size) pages.push(read(BigInt(from), BigInt(Math.min(from + size, count))));
  return Promise.all(pages);
};

/** The whole book: its lines, the last roll call of each page, and the coins that somebody in it stands behind. */
export async function readBook(client, book) {
  const read = reader(client, book, bookAbi);
  const [[entered, vouched], trial, day] = await Promise.all([read("count"), read("trial"), read("day")]);
  const pages = await Promise.all(Array.from({ length: Math.ceil(Number(entered) / PAGE) }, async (_, page) => {
    const time = await read("lastCall", BigInt(page));
    return { page, time: Number(time), living: time ? await read("living", BigInt(page), time) : 0n };
  }));
  const parts = await inPages(Number(entered), 200, (from, to) => read("lines", from, to));
  const tokens = parts.flatMap(([part]) => part), keys = parts.flatMap(([, part]) => part);
  const lines = tokens.map((token, line) => {
    const { living } = pages[Math.floor(line / PAGE)];
    return { line, token, key: hexToBytes(keys[line].slice(2)), alive: Boolean((living >> BigInt(line % PAGE)) & 1n) };
  });
  return { book, trial: Number(trial), day: Number(day), pages, lines, vouched: Number(vouched) };
}

/** The newest coins with somebody behind them. */
export async function readEncores(client, book, count, newest = 24) {
  const from = Math.max(0, count - newest), read = reader(client, book, bookAbi);
  return (await Promise.all(Array.from({ length: count - from }, (_, i) => read("encores", BigInt(from + i))))).reverse();
}

export async function readNames(client, tokens) {
  const read = async (token, functionName) => {
    try { return await client.readContract({ address: token, abi: tokenAbi, functionName }); } catch { return ""; }
  };
  return Promise.all(tokens.map(async (token) => {
    const [name, symbol] = await Promise.all([read(token, "name"), read(token, "symbol")]);
    return { token, name, symbol: symbol || "?" };
  }));
}

/** What the book has on one coin, and who made it. `maker` is undefined if it is no coin of Four.meme's. */
export async function readCoin(client, book, token) {
  const read = reader(client, book, bookAbi);
  const [[, pair, seen, , alive, least, most, line, page, time, crowd], facts, held, [round, , behind]] = await Promise.all([
    read("coins", token), read("facts", token).catch(() => []), read("held", token).catch(() => [0n, 0n]), read("masks", token),
  ]);
  return {
    token, maker: facts[0], money: facts[1], pair, seen: Number(seen), alive, least, most, line: Number(line),
    held: held[0], own: held[1], vouch: crowd ? { page: Number(page), time: Number(time), crowd: Number(crowd), round: Number(round), behind: behind === ZERO ? undefined : behind } : undefined,
  };
}

/** How far the trials of these coins have come: what their pools held on average since each began. */
export async function readTrials(client, book, tokens) {
  const read = reader(client, book, bookAbi);
  return Promise.all(tokens.map(async (token) => {
    const [[, pair, seen, first, , least, most, line], [held, own]] = await Promise.all([read("coins", token), read("held", token)]);
    return { token, pair, first, seen: Number(seen), least, most, line: Number(line), held, own };
  }));
}

const pairAbi = parseAbi(["function getReserves() view returns (uint112, uint112, uint32)"]);
/** Each coin's price now, against its average since the trial began: 0.1 is 10% up. Both come from the coin's own pool. */
export async function readMoves(client, trials) {
  return Promise.all(trials.map(async ({ pair, first, held, own }) => {
    const [a, b] = await client.readContract({ address: pair, abi: pairAbi, functionName: "getReserves" }), [coins, money] = first ? [a, b] : [b, a];
    return coins && held ? (Number(money) / Number(coins)) / (Number(held) / Number(own)) - 1 : undefined;
  }));
}
/** What the contract asks at the end of a trial. */
export const passes = ({ held, own, least, most }) => held >= least && own <= most;

/** The crowd at one roll call: which coins were alive, and their keys. */
export async function readCrowd(client, book, page, time) {
  const read = reader(client, book, bookAbi);
  const [[entered], living] = await Promise.all([read("count"), read("living", BigInt(page), BigInt(time))]);
  const from = page * PAGE, to = Math.min(from + PAGE, Number(entered));
  const [tokens, keys] = await read("lines", BigInt(from), BigInt(to));
  return { page, time, living, tokens, keys: keys.map((key) => hexToBytes(key.slice(2))) };
}

/** The proof that came with a coin, and its mask. */
export async function readPapers(client, book, token, round) {
  return papersIn(hexToBytes((await reader(client, book, bookAbi)("papersOf", token)).slice(2)), round);
}

/** The coins whose makers have shown themselves behind a newer one: they hide nobody any more. */
export async function readUnmasked(client, book, tokens) {
  const read = reader(client, book, bookAbi);
  return new Set((await Promise.all(tokens.map((token) => read("masks", token)))).map(([, , behind]) => behind).filter((behind) => behind !== ZERO));
}
