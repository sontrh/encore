// What the scripts in this folder share: a key file, a network, and a way to send a transaction and wait for it.
import fs from "node:fs";
import { createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { connect, networks } from "../js/chain.js";

export const pause = (seconds) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
export const log = (...words) => console.log(new Date().toISOString().slice(0, 19), ...words);

/** @param options  { rpc, network }: another node, or another file in the shape of js/networks.json */
export function start({ rpc, network: file } = {}) {
  const chainId = 97, network = (file ? JSON.parse(fs.readFileSync(file, "utf8")) : networks)[chainId];
  const client = connect(chainId, rpc), transport = http(rpc ?? network.rpc[0], { timeout: 60_000 });
  if (!process.env.KEY_FILE) throw new Error("KEY_FILE: a file with the private key of a test wallet");
  const key = fs.readFileSync(process.env.KEY_FILE, "utf8").trim();

  const done = async (hash) => {
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
    if (receipt.status !== "success") throw new Error(`failed: ${hash}`);
    return receipt;
  };
  /** A wallet that sends one call at a time, after a dry run. Others may be faster, so it takes some more gas along. */
  const as = (account) => {
    const wallet = createWalletClient({ account, chain: bscTestnet, transport });
    const call = async (address, abi, functionName, args, value) => {
      const what = { account, address, abi, functionName, args, value }, { request } = await client.simulateContract(what);
      return done(await wallet.writeContract({ ...request, gas: await client.estimateContractGas(what) * 13n / 10n }));
    };
    return { account, address: account.address, wallet, call };
  };
  return { chainId, network, client, key, done, as, us: as(privateKeyToAccount(key)) };
}
