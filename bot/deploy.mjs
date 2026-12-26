#!/usr/bin/env node
// Puts Encore on BNB Testnet, next to a copy of OpenFour that we may change: the book, the module, a preset with the
// module in it, and play money. Writes the addresses into js/networks.json. Run `forge build` first.
//
// Four.meme's own registry is theirs to change. Its developer kit makes a copy that is ours:
//   https://github.com/four-meme-community/openfour-docs, developer/fork-deploy
//
//   KEY_FILE=~/deployer.key node bot/deploy.mjs --registry 0x... [--trial 600] [--day 600] [--rpc URL] [--out FILE]
import fs from "node:fs";
import { parseArgs } from "node:util";
import { formatEther, keccak256, parseEther, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { networks, ZERO } from "../js/chain.js";
import { coreAbi, registryAbi, TEST_SIGNER } from "../js/openfour.js";
import { start } from "./kit.mjs";

const PANCAKE = "0x6725F303b657a9451d8BA641348b6761A6CC7a17"; // PancakeSwap's V2 factory on BNB Testnet
const FLOOR = parseEther("2000"); // test dollars
const file = new URL("../js/networks.json", import.meta.url).pathname;
const { values: options } = parseArgs({
  options: {
    registry: { type: "string" }, trial: { type: "string", default: "600" }, day: { type: "string", default: "600" },
    rpc: { type: "string" }, out: { type: "string", default: file },
  },
});
const { chainId, network, client, us, done } = start({ rpc: options.rpc });
const registry = options.registry, standard = BigInt(network.standard), encore = standard + 80_000n;
const read = (address, abi, functionName, args) => client.readContract({ address, abi, functionName, args });

async function deploy(name, args = []) {
  const { abi, bytecode } = JSON.parse(fs.readFileSync(new URL(`../out/${name}.sol/${name}.json`, import.meta.url)));
  const { contractAddress, gasUsed } = await done(await us.wallet.deployContract({ abi, bytecode: bytecode.object, args }));
  console.log(name, contractAddress, `(${gasUsed} gas)`);
  return contractAddress;
}

console.log("deploying from", us.address, "with", formatEther(await client.getBalance(us)), "BNB");
const core = await read(registry, registryAbi, "openFourCore");
const money = await deploy("TestDollar");
const book = await deploy("EncoreBook", [core, ZERO, PANCAKE, BigInt(options.trial), BigInt(options.day), [money], [FLOOR]]);
const module = await deploy("EncoreModule", [book]);

const id = keccak256(toBytes("CUSTOM_ENCORE"));
const metadata = { moduleId: id, version: "1.0.0", name: "Encore", description: "No coin without a record", author: us.address, feeShareBps: 0 };
await us.call(registry, registryAbi, "upsertModule", [id, module, 5, metadata, true]);
const preset = await read(registry, registryAbi, "getPreset", [standard]);
await us.call(registry, registryAbi, "upsertPreset", [{ ...preset, id: encore, name: "Encore", description: "Standard bonding, and somebody with a record behind it", customDataId: id }]);
await us.call(core, coreAbi, "setSigner", [privateKeyToAccount(TEST_SIGNER).address]);
console.log("preset", encore, "on", registry);

const all = fs.existsSync(options.out) ? JSON.parse(fs.readFileSync(options.out, "utf8")) : structuredClone(networks);
Object.assign(all[chainId], { book, module, registry, core, encore: String(encore), money });
fs.writeFileSync(options.out, JSON.stringify(all, null, 2) + "\n");
