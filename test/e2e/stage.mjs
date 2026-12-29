// What the end-to-end tests share: a copy of BNB Testnet with OpenFour's and PancakeSwap's real contracts on it, and
// Encore put there by the same scripts that put it on the real one. Needs forge's output in out/ and anvil.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createTestClient, createWalletClient, http, parseAbi, parseEther } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { connect } from "../../js/chain.js";
import { registryAbi } from "../../js/openfour.js";

const FORK = process.env.BSC_TESTNET_RPC ?? "https://bsc-testnet-rpc.publicnode.com";
const REGISTRY = "0xE5014c0616e528B0ABF7CC120A58032c1FbE7060"; // Four.meme's own, on BNB Testnet
export const pause = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

export async function setStage({ port = 8576, size = 18 } = {}) {
  const rpc = `http://127.0.0.1:${port}`, children = [], began = Date.now(), bot = (name) => new URL(`../../bot/${name}.mjs`, import.meta.url).pathname;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "encore-")), networkFile = path.join(folder, "networks.json");
  const log = (...words) => console.log(`${((Date.now() - began) / 1000).toFixed(0).padStart(4)}s`, ...words);
  const run = (command, args, env) => {
    const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: "inherit" });
    children.push(child);
    return new Promise((resolve) => child.on("exit", resolve));
  };
  process.on("exit", () => {
    children.forEach((child) => child.kill());
    fs.rmSync(folder, { recursive: true, force: true });
  });

  run("anvil", ["--fork-url", FORK, "--fork-block-number=-5", "--port", String(port), "--chain-id", "97", "--hardfork", "prague", "--block-time", "1", "--silent"]);
  const client = connect(97, rpc), chain = createTestClient({ mode: "anvil", chain: bscTestnet, transport: http(rpc, { timeout: 60_000 }) });
  // Until the copy has made a block of its own, it asks the public node for the newest one, and that node may not have it yet.
  for (let tries = 0, first; ; tries++) {
    try {
      const now = await client.getBlockNumber({ cacheTime: 0 });
      if (now > (first ??= now)) break;
      if (tries > 60) throw new Error("the copy of the chain makes no blocks");
    } catch (error) { if (tries > 60) throw error; }
    await pause(0.5);
  }
  const mined = async (hash) => {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 60_000 });
    assert.equal(receipt.status, "success");
    return receipt;
  };
  /** Somebody with money, and a file with their key for a script to use. */
  const person = async (bnb, name) => {
    const key = generatePrivateKey(), account = privateKeyToAccount(key), file = path.join(folder, `${name}.key`);
    await chain.setBalance({ address: account.address, value: parseEther(bnb) });
    fs.writeFileSync(file, key, { mode: 0o600 });
    return { key, account, file, wallet: createWalletClient({ account, chain: bscTestnet, transport: http(rpc, { timeout: 60_000 }) }) };
  };

  // On this copy Four.meme's registry and core are given to us. On the real network we make a copy of our own instead.
  const deployer = await person("5", "deployer"), ownable = parseAbi(["function transferOwnership(address)", "function owner() view returns (address)"]);
  for (const address of [REGISTRY, await client.readContract({ address: REGISTRY, abi: registryAbi, functionName: "openFourCore" })]) {
    const owner = await client.readContract({ address, abi: ownable, functionName: "owner" });
    await chain.impersonateAccount({ address: owner });
    await chain.setBalance({ address: owner, value: parseEther("1") });
    const wallet = createWalletClient({ account: owner, chain: bscTestnet, transport: http(rpc) });
    await mined(await wallet.writeContract({ address, abi: ownable, functionName: "transferOwnership", args: [deployer.account.address] }));
  }
  const script = async (name, who, ...args) => assert.equal(await run(process.execPath, [bot(name), "--rpc", rpc, ...args], { KEY_FILE: who.file }), 0, `${name} works`);
  await script("deploy", deployer, "--registry", REGISTRY, "--trial", "40", "--day", "20", "--out", networkFile);
  log("Encore is on the copy");
  await script("cast", await person("5", "cast"), "--network", networkFile, "--size", String(size));
  log(size, "makers are in the book");
  const caller = await person("5", "roll");
  run(process.execPath, [bot("roll"), "--rpc", rpc, "--network", networkFile], { KEY_FILE: caller.file });

  const network = JSON.parse(fs.readFileSync(networkFile, "utf8"))[97];
  network.rpc = [rpc];
  fs.writeFileSync(networkFile, JSON.stringify({ 97: network }));
  return { rpc, client, network, networkFile, person, mined, log, folder };
}
