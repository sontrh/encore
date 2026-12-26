#!/usr/bin/env node
// Calls the roll, so that a proof always has a fresh one to point at. Anybody can, and one caller is enough.
//
//   KEY_FILE=~/roll.key node bot/roll.mjs [--every 3600] [--once] [--rpc URL] [--network FILE]
import { parseArgs } from "node:util";
import { bookAbi, readBook, readCoin } from "../js/chain.js";
import { PAGE } from "../js/book.js";
import { log, pause, start } from "./kit.mjs";

const { values: options } = parseArgs({
  options: { every: { type: "string", default: "3600" }, once: { type: "boolean" }, rpc: { type: "string" }, network: { type: "string" } },
});
const { network, client, us } = start(options), { book } = network;
const judged = new Set(); // coins that a call of ours found dead: no reason to call again before the next regular time

async function round() {
  const now = Number((await client.getBlock()).timestamp), { pages, lines, day } = await readBook(client, book);
  for (const { page, time } of pages) {
    const waiting = lines.slice(page * PAGE, (page + 1) * PAGE).filter(({ token, alive }) => !alive && !judged.has(token));
    const ready = (await Promise.all(waiting.map(({ token }) => readCoin(client, book, token)))).filter(({ seen }) => now >= seen + day);
    if (now - time < Number(options.every) && !ready.length) continue;
    const { gasUsed } = await us.call(book, bookAbi, "rollCall", [BigInt(page)]);
    ready.forEach(({ token }) => judged.add(token));
    const living = await client.readContract({ address: book, abi: bookAbi, functionName: "living", args: [BigInt(page), await client.readContract({ address: book, abi: bookAbi, functionName: "lastCall", args: [BigInt(page)] })] });
    log(`page ${page}:`, [...living.toString(2)].filter((bit) => bit === "1").length, "coins alive,", gasUsed, "gas");
  }
}

log("calling the roll from", us.address);
do {
  try {
    await round();
  } catch (error) {
    log("trouble:", error.shortMessage ?? error.message);
  }
  if (!options.once) await pause(20);
} while (!options.once);
