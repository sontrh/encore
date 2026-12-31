import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { readMoves, soonest } from "../../js/chain.js";
import { createPublicClient, http as node } from "viem";

/** Nodes that behave as told: each answers with its own number, fails, or says nothing at all. */
async function nodes(...manners) {
  const asked = [], servers = await Promise.all(manners.map((manner, i) => new Promise((resolve) => {
    const server = http.createServer((request, response) => request.resume().on("end", () => {
      asked.push(i);
      if (manner === "fails") response.writeHead(500).end();
      if (manner === "answers") response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x" + (i + 1) }));
    })).listen(0, "127.0.0.1", () => resolve(server));
  })));
  const transports = servers.map((server) => node(`http://127.0.0.1:${server.address().port}`, { timeout: 10_000 }));
  const client = createPublicClient({ transport: soonest(transports, 1_000) });
  return { asked, ask: () => client.getChainId(), close: () => servers.forEach((server) => { server.closeAllConnections(); server.close(); }) };
}

test("one node is enough, as long as it answers", async (t) => {
  const { ask, asked, close } = await nodes("answers", "answers");
  t.after(close);
  assert.equal(await ask(), 1);
  await new Promise((resolve) => setTimeout(resolve, 1_300));
  assert.deepEqual(asked, [0]);
});

test("a node that is silent or fails does not hold up the page", async (t) => {
  const { ask, asked, close } = await nodes("is silent", "fails", "answers", "answers");
  t.after(close);
  const began = Date.now();
  assert.equal(await ask(), 3);
  assert.ok(Date.now() - began < 6_000);
  await new Promise((resolve) => setTimeout(resolve, 1_300));
  assert.deepEqual(asked, [0, 1, 2], "and nobody is asked any more once there is an answer");
});

test("if all of them fail, so does the question", async (t) => {
  const { ask, close } = await nodes("fails", "fails");
  t.after(close);
  await assert.rejects(ask());
});

test("up or down is the price now, against its average over the trial", async () => {
  // On average the pool held 400 coins and 25 of money: 1/16 for a coin. Now it is 500 and 40.
  const trial = { held: 25n, own: 400n }, reserves = { "0xa": [500n, 40n, 0], "0xb": [40n, 500n, 0], "0xc": [0n, 0n, 0] };
  const client = { readContract: async ({ address }) => reserves[address] };
  const moves = await readMoves(client, [{ pair: "0xa", first: true, ...trial }, { pair: "0xb", first: false, ...trial }, { pair: "0xc", first: true, ...trial }, { pair: "0xa", first: true, held: 0n, own: 0n }]);
  assert.deepEqual(moves.map((move) => move && Math.round(move * 100)), [28, 28, undefined, undefined]);
});
