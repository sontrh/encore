// The live pages, used by a maker with two wallets: a coin that lives, a line in the book, an encore, and what a buyer
// sees. The chain is a copy of BNB Testnet with OpenFour's real contracts on it. Takes about four minutes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { numberToHex } from "viem";
import { readBook, readCoin, readEncores } from "../../js/chain.js";
import { timeOf } from "../../js/drand.js";
import { openSite } from "./browser.mjs";
import { pause, setStage } from "./stage.mjs";

const stage = await setStage({ size: 16 }), { client, person, log, network: { book } } = stage;
execFileSync(process.execPath, [new URL("../../web/build.mjs", import.meta.url).pathname], { env: { ...process.env, NETWORKS: stage.networkFile }, stdio: "inherit" });
const { page, errors, url, close } = await openSite(8572);
const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const press = (name) => page.getByRole("button", { name, exact: true }).click();

// A wallet, as browsers offer them. It says yes to everything, and it can switch to another account.
const known = await person("0.05", "known"), fresh = await person("0.05", "fresh");
let current = known;
await page.exposeFunction("askWallet", async (method, params = []) => {
  if (method === "eth_requestAccounts" || method === "eth_accounts") return [current.account.address];
  if (method === "eth_chainId") return numberToHex(97);
  if (method === "personal_sign") return current.account.signMessage({ message: { raw: params[0] } });
  if (method === "eth_sendTransaction") return current.wallet.sendTransaction({ to: params[0].to, data: params[0].data, gas: BigInt(params[0].gas) });
  return client.request({ method, params });
});
await page.addInitScript(() => { window.ethereum = { request: ({ method, params }) => window.askWallet(method, params), on() {} }; });

await page.goto(`${url}#/makers`);
const [first, second, third] = [0, 1, 2].map((i) => page.locator("#makers .paper").nth(i));
await first.getByLabel("Name").fill("Seen in a browser");
await first.getByLabel("Symbol").fill("SEEN");
await press("Make it, and buy it all");
await page.getByText("Its trial has begun.").waitFor({ timeout: 180_000 });
const old = await second.getByLabel("Your coin").inputValue();
assert.equal((await readCoin(client, book, old)).maker, known.account.address);
log("a coin that sold out:", old);
await page.getByText("Its trial is over.").waitFor({ timeout: 180_000 });
const [file] = await Promise.all([page.waitForEvent("download"), press("Enter it")]);
await page.getByText("Keep the file to yourself.").waitFor();
assert.equal((await readCoin(client, book, old)).line, 17);
log("it is in the book");
await shot("makers");

// Too early: nobody has looked at the coin again yet.
await third.locator("input[type=file]").setInputFiles(await file.path());
await press("Make it, with a proof");
await page.getByText(/^(The book looks at your coin again in|This wallet made the old coin)/).waitFor();
for (;; await pause(2)) if ((await readBook(client, book)).lines.at(-1).alive) break;
log("the bot called the roll, and it is alive");

// The wallet that made the old coin is not the one to use.
await press("Make it, with a proof");
await page.getByText("This wallet made the old coin.").waitFor();
current = fresh;
await third.getByLabel("Name").fill("Nobody knows");
await third.getByLabel("Symbol").fill("WHO");
await page.evaluate(() => { document.querySelector("select[name=mask]").options[0].value = 75; }); // seconds, instead of 30 days
await press("Make it, with a proof");
await page.getByText("See what a buyer sees").waitFor({ timeout: 180_000 });
const [encore] = await readEncores(client, book, 1), coin = await readCoin(client, book, encore);
assert.equal(coin.maker, fresh.account.address);
assert.equal(coin.vouch.crowd, 17);
assert.ok(coin.vouch.round > 0 && !coin.vouch.behind);
log("a new coin, by a new wallet, with one of 17 behind it:", encore);
await page.getByText("See what a buyer sees").click();
await page.getByText("Yes. A maker with a record stands behind it.").waitFor();
await page.getByText("This page has just checked the proof by itself, too. It holds.").waitFor();
assert.equal(await page.locator("#coin-page section").first().locator(".poster").count(), 17);
await page.getByText("your browser has just checked that it is the right one").waitFor();
assert.equal(await page.locator("#coin-page .behind").count(), 0);
await shot("coin");

// The date comes. The page takes the mask off by itself, and writes it on the chain for the others.
await pause(Math.max(0, timeOf(coin.vouch.round) + 3 - Date.now() / 1000));
await page.reload();
await page.getByText("The mask is off. It was SEEN").waitFor();
assert.equal((await page.locator("#coin-page .behind").getAttribute("data-token")).toLowerCase(), old.toLowerCase());
await shot("coin-off");
await press("Write it on the chain");
await page.getByText("Now everybody sees it at once.").waitFor();
assert.equal((await readCoin(client, book, encore)).vouch.behind, old);
log("the mask fell on its date");

// The same record again, for a coin that exists already.
await page.goto(`${url}#/makers`);
await third.locator("input[type=file]").setInputFiles(await file.path());
await third.getByLabel("Its address").fill(old);
await press("Stand behind it");
await page.getByText("This record stands behind another coin.").waitFor();
await page.goto(`${url}#/coin/${old}`);
await page.getByText("Nobody in the book stands behind this coin.").waitFor();
await page.goto(`${url}#/coin/0x000000000000000000000000000000000000dEaD`);
await page.getByText("Not a coin from here.").waitFor();
await page.goto(`${url}#/book`);
await page.locator("#book-page .poster").nth(16).waitFor();
assert.equal(await page.locator("#book-page .poster.lit").count(), 17);
await shot("book");
assert.deepEqual(errors, []);
await close();
log("the site works, from the first coin to what a buyer sees");
process.exit(0);
