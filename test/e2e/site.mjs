// The live pages, used by a maker with two wallets: a coin that lives, a line in the book, an encore, and what a buyer
// sees. The chain is a copy of BNB Testnet with OpenFour's real contracts on it. Takes about four minutes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { readBook, readCoin, readEncores } from "../../js/chain.js";
import { timeOf } from "../../js/drand.js";
import { openSite } from "./browser.mjs";
import { pause, setStage } from "./stage.mjs";
import { giveWallet } from "./wallet.mjs";

const stage = await setStage({ size: 16 }), { client, person, log, network: { book } } = stage;
execFileSync(process.execPath, [new URL("../../web/build.mjs", import.meta.url).pathname], { env: { ...process.env, NETWORKS: stage.networkFile }, stdio: "inherit" });
const { page, errors, url, close } = await openSite(8577);
const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const press = (name) => page.getByRole("button", { name, exact: true }).click();

const known = await person("0.05", "known"), fresh = await person("0.05", "fresh"), wallet = await giveWallet(page, [known, fresh], { chainId: 97, client });

// The site is updated while somebody has it open, and the part that they go to next has another name by then.
await page.goto(url);
// The rule stays in place afterwards: taking it away while the page loads again can leave that hanging.
let missing = 0;
await page.route("**/code/**", (route) => (missing++ ? route.continue() : route.fulfill({ status: 404 })));
await page.getByRole("navigation").getByRole("link", { name: "For makers" }).click();
await page.getByRole("heading", { name: "I. A coin that lives" }).waitFor();
errors.length = 0;

const [first, second, third] = [0, 1, 2].map((i) => page.locator("#makers .paper").nth(i));
await first.getByLabel("Name").fill("Seen in a browser");
await first.getByLabel("Symbol").fill("SEEN");
// Somebody says no half way, and closes the page. It goes on with the same coin.
wallet.no.add(4);
await press("Make it, and buy it all");
await wallet.pickWrong(() => press("Make it, and buy it all"));
await page.getByText("User rejected the request").waitFor({ timeout: 60_000 });
await page.reload();
await page.getByText("Its trial has not begun.").waitFor();
assert.equal(await first.getByLabel("Name").inputValue(), "Seen in a browser");
wallet.forgets();
await press("Make it, and buy it all");
await page.getByText("Its trial has begun.").waitFor({ timeout: 180_000 });
assert.equal(wallet.asked.filter((method) => method === "wallet_requestPermissions").length, 1, "asked for the account once more, and only after the wallet had lost it");
assert.equal(wallet.sent.length, 5, "each step once: the coin, the money, the approval, the purchase, the trial");
const old = await second.getByLabel("Your coin").inputValue();
assert.equal((await readCoin(client, book, old)).maker, known.account.address);
log("a coin that sold out:", old);
await page.getByText("Its trial is over.").waitFor({ timeout: 180_000 });
const [file] = await Promise.all([page.waitForEvent("download"), press("Enter it")]);
await page.getByText("Keep the file to yourself.").waitFor();
await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
await press("Copy the record");
await page.getByText("Paste it where the page asks").waitFor();
const copied = await page.evaluate(() => navigator.clipboard.readText());
assert.equal(copied, fs.readFileSync(await file.path(), "utf8"));
assert.equal((await readCoin(client, book, old)).line, 17);
log("it is in the book");
await shot("makers");

// Too early: nobody has looked at the coin again yet.
await third.locator("input[type=file]").setInputFiles(await file.path());
wallet.using = 1;
await press("Make it, with a proof");
await wallet.pick();
await page.getByText(/^The book looks at your coin again in/).waitFor();
for (;; await pause(2)) if ((await readBook(client, book)).lines.at(-1).alive) break;
log("the bot called the roll, and it is alive");

// The wallet that made the old coin is not the one to use. The page asks for another, because a wallet does not tell a
// page about accounts that it has not seen before.
wallet.using = 0;
await page.locator("#wallet").click();
await wallet.pick();
await page.waitForFunction((end) => document.querySelector("#wallet").textContent.toLowerCase().endsWith(end), known.account.address.slice(-4).toLowerCase());
await press("Make it, with a proof");
await wallet.pick();
await page.getByText("This wallet made a coin that is in the book.").waitFor();
wallet.using = 1;
await third.locator("input[type=file]").setInputFiles([]); // no file this time, as inside a wallet's app
await third.getByLabel("Your record, pasted").fill(copied);
await third.getByLabel("Name").fill("Nobody knows");
await third.getByLabel("Symbol").fill("WHO");
await page.evaluate(() => { document.querySelector("select[name=mask]").options[0].value = 75; }); // seconds, instead of 30 days
await press("Make it, with a proof");
await wallet.pick();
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
