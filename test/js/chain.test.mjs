import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { soonest } from "../../js/chain.js";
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
  const transports = servers.map((server) => node(`http://127.0.0.1:${server.address().port}`, { timeout: 2_000 }));
  const client = createPublicClient({ transport: soonest(transports, 100) });
  return { asked, ask: () => client.getChainId(), close: () => servers.forEach((server) => { server.closeAllConnections(); server.close(); }) };
}

test("one node is enough, as long as it answers", async (t) => {
  const { ask, asked, close } = await nodes("answers", "answers");
  t.after(close);
  assert.equal(await ask(), 1);
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.deepEqual(asked, [0]);
});

test("a node that is silent or fails does not hold up the page", async (t) => {
  const { ask, asked, close } = await nodes("is silent", "fails", "answers", "answers");
  t.after(close);
  const began = Date.now();
  assert.equal(await ask(), 3);
  assert.ok(Date.now() - began < 1_500);
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert.deepEqual(asked, [0, 1, 2], "and nobody is asked any more once there is an answer");
});

test("if all of them fail, so does the question", async (t) => {
  const { ask, close } = await nodes("fails", "fails");
  t.after(close);
  await assert.rejects(ask());
});
