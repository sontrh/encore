// "Be a maker for a minute", in a real browser. The answers come from the real contracts on BNB Chain: this asks them,
// and sends nothing. Needs `npm run build`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import list from "../../js/on-trial.json" with { type: "json" };
import { openSite } from "./browser.mjs";

const { page, errors, url, close } = await openSite(8572);
const shot = async (name, fullPage = true) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage });
const press = (name) => page.getByRole("button", { name, exact: true }).click();
const text = async (selector) => (await page.locator(selector).textContent()).replace(/\s+/g, " ");

await page.goto(url);
await page.getByRole("link", { name: "Be a maker for a minute" }).click();
const pick = page.getByRole("button", { name: "Pick one for me" });
await pick.waitFor();
assert.equal(await page.locator(".crowd .poster").count(), 100);
assert.equal(await page.locator(".crowd .face").count(), 100);
assert.ok(await page.locator(".crowd .move.up").count() + await page.locator(".crowd .move.down").count() > 0, "nothing moved?");
assert.ok(await page.evaluate(() => new Promise((resolve) => { const all = new Image(); all.onload = () => resolve(all.width / all.height === 21 / 20); all.onerror = () => resolve(false); all.src = "coins.webp"; })), "the picture with the logos");
await page.waitForTimeout(1800); // the curtain
await shot("try-1");

// The prices are read again while the page is open: a wrong one does not stay.
await page.evaluate(() => { document.querySelector(".crowd .move").textContent = "▲ 777%"; });
await page.waitForFunction(() => ![...document.querySelectorAll(".crowd .move")].some((node) => node.textContent.includes("777")), undefined, { timeout: 45_000 });

// A wallet that made a real coin finds itself, and a wallet that did not hears so.
const { maker, symbol } = list.find((coin) => list.filter(({ maker }) => maker === coin.maker).length === 1);
await page.getByLabel(/Your wallet's address/).fill("0x000000000000000000000000000000000000dEaD");
await press("Find my coins");
await page.getByText("None of the coins on trial was made by this wallet.").waitFor();
await page.getByLabel(/Your wallet's address/).fill(maker);
await press("Find my coins");
await page.getByText("Name the new coin").waitFor();
console.log("found:", symbol, "| on stage:", await text(".crowd .chosen b"));
assert.match(await text(".sign"), /^100 real coins of Four\.meme, made by \d+ wallets?\./);

const other = page.locator(".crowd .poster.open").nth(41), old = await other.locator("b").textContent();
await other.click();
await page.getByText(`You are the maker of ${old}.`).waitFor();
await shot("try-2");
await page.getByLabel("Name the new coin").fill("moonpie");
await press("Make it from a new wallet");
await page.getByText("Four.meme's launcher took the coin.").waitFor();
assert.match(await text(".tonight .until"), /^Mask falls on \d+ \w+ 20\d\d$/);
await press("Check the seal");
await page.getByText("It will open, and the right secret is inside").waitFor();
const crowd = Number((await text(".tonight .ribbon")).match(/1 of (\d+)/)[1]);
assert.ok(crowd >= 90, `a crowd of ${crowd}`);
assert.equal(await page.locator(".crowd .chosen").count(), 0);
assert.equal(await page.locator(".stage").evaluate((stage) => stage.scrollLeft), 0, "the stage slid away from under its curtain");
assert.ok(!(await text(".sign")).includes(old));
await page.waitForTimeout(700);
await shot("try-3");
console.log("the launcher took a coin with a proof, out of", crowd);

const refusals = [/needs somebody with a record/, /proof does not check out/, /stands behind another coin/, /Only the wallet that made this coin/, /did not live/];
assert.equal(await page.locator(".cheats > div").count(), refusals.length);
for (const [i, refusal] of refusals.entries()) {
  const trial = page.locator(".cheats > div").nth(i);
  await trial.getByRole("button").click();
  await trial.getByText("Refused.").waitFor();
  assert.match(await trial.locator("output").textContent(), refusal);
}
await shot("try-4");

// The question on the clipboard is the whole question: a terminal gets the same answer.
await page.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text; }; });
await press("Copy the question, for a terminal");
await page.waitForFunction(() => window.copied);
const answer = JSON.parse(execFileSync("bash", { input: await page.evaluate(() => window.copied), maxBuffer: 1e8 }));
assert.equal(answer.result[0].calls.filter(({ status }) => status === "0x1").length, 100);
console.log("and the copied question works in a terminal");
assert.deepEqual(errors, []);
await close();
console.log("the contracts on BNB Chain refused every trick");
process.exit(0);
