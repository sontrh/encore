#!/usr/bin/env node
// Puts the book on BNB Chain, and starts the trials of coins in it. Nobody has to allow it: the book only reads the
// contracts of Four.meme and PancakeSwap, and anybody can start a trial. This spends real BNB. Run `forge build` first.
//
//   KEY_FILE=~/deployer.key node bot/mainnet.mjs --coins FILE --most 0.005 [--yes] [--rpc URL] [--out FILE]
//
// --coins: a file with one address of a coin on each line. --most: how much BNB this may cost. Without --yes it only counts.
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { encodeDeployData, encodeFunctionData, formatEther, getAddress, parseAbi, parseEther } from "viem";
import { bookAbi, networks, tokenAbi } from "../js/chain.js";
import { log, start } from "./kit.mjs";

const OPEN_FOUR = "0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3", CLASSIC = "0x5c952063c7fc8610FFDB798152D69F0B9550762b";
const PANCAKE = "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73"; // its V2 factory
const DAY = 86_400n, AT_ONCE = 40; // one transaction may not take more than 16.7 million gas
const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11", multicallAbi = parseAbi([
  "struct Call { address target; bool allowFailure; bytes callData; }", "struct Result { bool success; bytes returnData; }",
  "function aggregate3(Call[] calls) payable returns (Result[] results)",
]);
const { values: options } = parseArgs({ options: {
  coins: { type: "string" }, most: { type: "string" }, yes: { type: "boolean" }, rpc: { type: "string" },
  out: { type: "string", default: new URL("../js/networks.json", import.meta.url).pathname },
} });
const { network, client, us, done } = start({ rpc: options.rpc, chainId: 56 });
const budget = parseEther(options.most), price = await client.getGasPrice();
let spent = 0n;
fs.accessSync(path.dirname(options.out), fs.constants.W_OK); // better to know before anything is paid for

/** Counts what a transaction will cost before it is sent, and what it did cost afterwards. */
async function pay(what, gas, send) {
  if (spent + gas * price > budget) throw new Error(`${what}: ${formatEther(gas * price)} BNB more would be over the budget`);
  if (!options.yes) return log(what, "would take", gas, "gas,", formatEther(gas * price), "BNB"), spent += gas * price, undefined;
  const receipt = await done(await send(gas * 12n / 10n));
  spent += receipt.gasUsed * receipt.effectiveGasPrice;
  log(what, receipt.transactionHash, receipt.gasUsed, "gas");
  return receipt;
}

log("paying from", us.address, "with", formatEther(await client.getBalance(us)), "BNB");
let { book } = network;
if (!book) {
  const { abi, bytecode } = JSON.parse(fs.readFileSync(new URL("../out/EncoreBook.sol/EncoreBook.json", import.meta.url)));
  const monies = Object.keys(network.monies), floors = monies.map((money) => parseEther(network.monies[money].floor));
  const data = encodeDeployData({ abi, bytecode: bytecode.object, args: [OPEN_FOUR, CLASSIC, PANCAKE, 30n * DAY, DAY, monies, floors] });
  const receipt = await pay("the book", await client.estimateGas({ account: us.account, data }), (gas) => us.wallet.sendTransaction({ data, gas }));
  if (!receipt) process.exit();
  const all = structuredClone(networks);
  book = all[56].book = getAddress(receipt.contractAddress);
  log("the book is at", book);
  fs.writeFileSync(options.out, JSON.stringify(all, null, 2) + "\n");
}

const tokens = [...new Set(fs.readFileSync(options.coins, "utf8").split(/\s+/).filter(Boolean).map((each) => getAddress(each)))];
const read = (address, abi, functionName, ...args) => client.readContract({ address, abi, functionName, args });
const seen = async (token) => (await read(book, bookAbi, "coins", token))[2];
const waiting = (await Promise.all(tokens.map(async (token) => [token, await seen(token)]))).filter(([, time]) => !time).map(([token]) => token);
log(tokens.length, "coins,", waiting.length, "of them not on trial yet");
for (let from = 0; from < waiting.length; from += AT_ONCE) {
  // All or none. If some were allowed to fail, the estimate would be too low: running out of gas is a way to fail, too.
  const calls = waiting.slice(from, from + AT_ONCE).map((token) => (
    { target: book, allowFailure: false, callData: encodeFunctionData({ abi: bookAbi, functionName: "begin", args: [token] }) }));
  const what = { account: us.account, address: MULTICALL, abi: multicallAbi, functionName: "aggregate3", args: [calls] };
  await pay(`trials ${from + 1} to ${from + calls.length}`, await client.estimateContractGas(what), (gas) => us.wallet.writeContract({ ...what, gas }));
}

const began = (await Promise.all(tokens.map(async (token) => {
  if (!await seen(token)) return;
  const [[maker, money], symbol] = await Promise.all([read(book, bookAbi, "facts", token), read(token, tokenAbi, "symbol")]);
  return { token, symbol, maker, money };
}))).filter(Boolean);
if (options.yes) fs.writeFileSync(options.out.replace(/[^/]*$/, "on-trial.json"), `[\n${began.map((coin) => JSON.stringify(coin)).join(",\n")}\n]\n`);
log(began.length, "coins on trial, made by", new Set(began.map(({ maker }) => maker)).size, "wallets. This cost", formatEther(spent), "BNB");
