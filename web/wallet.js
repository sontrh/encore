// The visitor's wallet, through the interface every browser wallet offers.
import { createWalletClient, custom, numberToHex } from "viem";
import { bscTestnet } from "viem/chains";
import { connect, networks } from "../js/chain.js";
import { $, short } from "./ui.js";

const chain = bscTestnet;
export const network = networks[chain.id], chainId = chain.id, client = connect(chain.id);
let provider, account, shown = "";

const use = (chosen) => {
  account = chosen;
  $("#wallet").textContent = account ? short(account) : "Connect wallet";
};
/** The accounts that the wallet shows us, the one in use first. It says the same more than once. */
function changed(accounts) {
  if (accounts.join() === shown) return;
  shown = accounts.join();
  use(accounts[0]);
}

export const address = () => account;
/** Take the first wallet that shows up. If it knows this page from an earlier visit, nobody has to be asked again. */
function meet(found) {
  if (provider || !found) return;
  provider = found;
  provider.on?.("accountsChanged", changed);
  provider.request({ method: "eth_accounts" }).then(changed, () => {});
}
meet(window.ethereum);
window.addEventListener("eip6963:announceProvider", ({ detail }) => meet(detail.provider));
window.dispatchEvent(new Event("eip6963:requestProvider"));

/** A question to the wallet. */
const ask = (method, params) => provider.request({ method, params }).catch((error) => {
  throw error.code === -32002 ? new Error("Your wallet still waits for an answer to an earlier question. Open it.") : error;
});

/** The address in use, after asking for one if there is none yet. */
export async function connectWallet() {
  if (!provider) throw new Error("No wallet found in this browser. On a phone, open this page inside your wallet's app. The rehearsal needs none.");
  changed(await ask("eth_requestAccounts"));
  await comeOver();
  return account;
}
/** Lets the visitor pick another account. A wallet shows a page only the accounts that were picked for it, so switching
 *  over in the wallet is not enough. Of several, it takes the first that `suits`. */
export async function chooseWallet(suits = () => true) {
  await ask("wallet_requestPermissions", [{ eth_accounts: {} }]);
  const accounts = await ask("eth_accounts");
  changed(accounts);
  use(accounts.find(suits) ?? accounts[0]);
  await comeOver();
  return account;
}

/** Asks the wallet to come over to our network, if it is on another. */
async function comeOver() {
  const wanted = numberToHex(chain.id);
  if (await ask("eth_chainId") === wanted) return;
  try {
    await ask("wallet_switchEthereumChain", [{ chainId: wanted }]);
  } catch (error) {
    if (error.code === 4001) throw error;
    // The words of the public list at chainid.network. About any others, wallets warn their owner.
    await ask("wallet_addEthereumChain", [{
      chainId: wanted, chainName: "BNB Smart Chain Testnet", nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
      rpcUrls: [network.rpc[0]], blockExplorerUrls: [network.explorer],
    }]);
  }
}

/** Without this, a wallet that is out of gas says so in words that nobody understands. */
async function canPay(price, gas = 0n) {
  if (await client.getBalance({ address: account }) <= gas * price) throw new Error("This wallet has too little test BNB for that. Get some at www.bnbchain.org/en/testnet-faucet");
}

const wallet = () => createWalletClient({ account, chain, transport: custom(provider) });
export const signMessage = (message) => wallet().signMessage({ message });

/** Send a call if a dry run says it works, and wait until it is in a block. The chain moves on in between, so it takes
 *  some more gas along: a coin's first trial costs more a second after its pool has opened than in that second. The
 *  price of gas is the network's own and a fifth more: on the test network MetaMask would offer ten times that. */
export async function send(address, abi, functionName, args) {
  const what = { account, address, abi, functionName, args };
  await comeOver();
  const gasPrice = (await client.getGasPrice() * 6n) / 5n;
  await canPay(gasPrice);
  const { request } = await client.simulateContract(what), gas = (await client.estimateContractGas(what) * 13n) / 10n;
  await canPay(gasPrice, gas);
  const hash = await wallet().writeContract({ ...request, gas, gasPrice });
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (receipt.status !== "success") throw new Error("The transaction failed.");
  return receipt;
}
