#!/usr/bin/env node
// Fills the book on the test network with a cast of our own: makers whose coins sold out and lived, bought with play
// money. Without them the first visitor would have no crowd to stand in. They are labelled, and they are no crowd to
// hide in: all of them are ours. Run it again to pick up where it stopped.
//
//   KEY_FILE=~/cast.key node bot/cast.mjs [--size 20] [--rpc URL] [--network FILE]
import { parseArgs } from "node:util";
import { formatEther, parseAbi, parseEther } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bytesToHex, concatBytes, hexToBytes, keccak, toBig, utf8ToBytes, word } from "../js/curve.js";
import { bookAbi, readCoin, tokenAbi } from "../js/chain.js";
import { addressOfCoin, coreAbi, registryAbi, signCreation } from "../js/openfour.js";
import { recordFromSignature, recordMessage } from "../js/record.js";
import { log, pause, start } from "./kit.mjs";

const { values: options } = parseArgs({
  options: { size: { type: "string", default: "20" }, rpc: { type: "string" }, network: { type: "string" } },
});
const { chainId, network, client, key, us, as } = start(options);
const { book, core, registry, money } = network, presetId = BigInt(network.standard), RAISE = parseEther("10000");
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11";
const multicall = parseAbi(["function aggregate3Value((address target, bool allowFailure, uint256 value, bytes callData)[] calls) payable returns ((bool, bytes)[])"]);
const read = (address, abi, functionName, args) => client.readContract({ address, abi, functionName, args });

const seed = (i, what) => keccak(concatBytes(hexToBytes(key.slice(2)), hexToBytes(book.slice(2)), word(i), utf8ToBytes(what)));
const [implementation, deployer] = await Promise.all([read(registry, registryAbi, "getPresetTokenImpl", [presetId]), read(registry, registryAbi, "createDeployer")]);
const cast = Array.from({ length: Number(options.size) }, (_, i) => {
  const maker = as(privateKeyToAccount("0x" + bytesToHex(seed(i, "maker")))), requestId = toBig(seed(i, "request").subarray(0, 8));
  const number = String(i + 1).padStart(2, "0");
  return { ...maker, requestId, name: `Stand-in ${number}`, symbol: `CAST${number}`, token: addressOfCoin({ requestId, presetId, maker: maker.address, implementation, deployer }) };
});

// Gas for everybody, in one transaction.
const need = 9_000_000n * (await client.getGasPrice()), balances = await Promise.all(cast.map(({ address }) => client.getBalance({ address })));
const poor = cast.filter((_, i) => balances[i] < need / 4n);
if (poor.length) {
  const calls = poor.map(({ address }) => ({ target: address, allowFailure: false, value: need, callData: "0x" }));
  await us.call(MULTICALL, multicall, "aggregate3Value", [calls], need * BigInt(poor.length));
  log("gave", poor.length, "makers", formatEther(need), "BNB each");
}

/** Make a coin, buy all of it, and begin its trial. Every step looks first whether it was done before. */
async function rise({ address, call, token, requestId, name, symbol }) {
  if (!await client.getCode({ address: token })) {
    const until = Math.floor(Date.now() / 1000) + 3600;
    await call(core, coreAbi, "createToken", await signCreation({ chainId, maker: address, presetId, requestId, until, name, symbol, raise: RAISE, money }));
  }
  if ((await readCoin(client, book, token)).seen) return;
  // The buyer pays less than they have, so what is left tells that this was done.
  if (await read(money, tokenAbi, "balanceOf", [address]) === 0n) {
    await call(money, tokenAbi, "mint", [address, RAISE * 2n]);
    await call(money, tokenAbi, "approve", [core, RAISE * 2n]);
    await call(core, coreAbi, "buyByBudget", [token, RAISE * 2n, 0n, 0n, "0x"]);
  }
  await call(book, bookAbi, "begin", [token]);
  log(symbol, "sold out, and its trial began");
}

async function enter({ account, call, token, symbol }) {
  const coin = await readCoin(client, book, token);
  if (coin.line) return;
  while ((await client.getBlock()).timestamp < coin.seen + trial) await pause(3);
  const about = { chainId, book, coin: token };
  const record = recordFromSignature(await account.signMessage({ message: recordMessage(about) }), about);
  await call(book, bookAbi, "enter", [token, "0x" + bytesToHex(record.key)]);
  log(symbol, "lived, and is in the book");
}

/** Public nodes do not like a burst: a few at a time, and the first one alone. */
async function each(step) {
  const queue = [...cast], failed = [];
  const next = async () => {
    const maker = queue.shift();
    await step(maker).catch((error) => { failed.push(maker); log(maker.symbol, "trouble:", error.shortMessage ?? error.message); });
  };
  await next();
  await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) await next(); }));
  return failed.length;
}

const trial = Number(await read(book, bookAbi, "trial"));
const failed = await each(rise) + await each(enter);
log(failed ? "not everybody made it: run this again" : `all ${cast.length} are in the book`);
process.exitCode = failed ? 1 : 0;
