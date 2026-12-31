// The rehearsal, played in a real browser from the first coin until the masks fall, by a real number of drand.
import assert from "node:assert/strict";
import { openSite } from "./browser.mjs";

const { page, errors, url, close } = await openSite(8571);
const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const press = (name) => page.getByRole("button", { name, exact: true }).click();
const text = async (selector) => (await page.locator(selector).textContent()).replace(/\s+/g, " ");

await page.goto(url);
await shot("home");
await page.getByRole("link", { name: "See the whole story" }).click();
await shot("closed");
await page.getByLabel("Name it").fill("moonpie");
await press("Open the curtain");
await page.getByRole("button", { name: "Let a month pass" }).waitFor();
assert.equal(await page.locator(".posters .poster").count(), 21);
assert.equal(await page.locator(".poster.mine b").textContent(), "MOONPIE");
await press("Let a month pass");
await page.getByText(/Day [12]\d of 30/).waitFor();
await shot("month");
await press("Make my record and enter the book");
await page.getByText("The book has 17 coins. The contract refused the 4 that died.").waitFor();
await press("Call the roll");
await page.getByText("Roll call: 17 coins are alive today.").waitFor();
await page.getByLabel("Name the new coin").fill("velvet");
await page.getByLabel("Your mask").selectOption("falls in 90 seconds");
await press("Make it from a new wallet");
await page.getByText("Point at a bill on the wall.").waitFor({ timeout: 90_000 });
console.log("four encores are out");
assert.equal(await page.locator(".tonight .poster").count(), 4);
assert.equal(await page.locator(".tonight .poster[data-dated]").count(), 3);
for (let left = 4; left; left--) await page.getByRole("button", { name: "Check the proof" }).first().click();
await page.waitForFunction(() => [...document.querySelectorAll(".tonight button")].filter((node) => node.textContent === "The proof holds, and the seal will open").length === 3, undefined, { timeout: 60_000 });
assert.equal(await page.getByRole("button", { name: "The proof holds", exact: true }).count(), 1);

const refusals = [/stands behind another coin/, /proof does not check out/, /proof does not check out/, /Refused/, /Only the wallet that made this coin/, /did not live/, /does not open the seal/];
for (const [i, refusal] of refusals.entries()) {
  const trial = page.locator(".cheats > div").nth(i);
  await trial.getByRole("button").click();
  await trial.getByText("Refused.").waitFor();
  assert.match(await trial.locator("output").textContent(), refusal);
}
assert.equal(await page.locator(".tonight .fallen").count(), 0);
const guess = page.locator(".poster.open").first(), said = await guess.locator("b").textContent();
await guess.click();
await page.getByText(`You say ${said}.`).waitFor();
await shot("encore");
console.log("nothing could be cheated, and the masks are still on");

await page.waitForFunction(() => document.querySelectorAll(".tonight .fallen").length === 3, undefined, { timeout: 150_000 });
assert.match(await text(".tonight .mine .until"), /^It was MOONPIE$/);
const truth = await text(".tonight .target .until"), after = await text(".backstage");
assert.match(truth, /^It was [A-Z]+$/);
assert.ok(after.includes(truth === `It was ${said}` ? "You got it, by luck: one in 16." : `${truth}, not ${said}.`), after);
assert.match(after, /VELVET is yours, the maker of MOONPIE/);
assert.match(after, /set no date\. That mask stays on/);
await page.waitForTimeout(1000); // for the last one to turn around
await shot("fallen");
assert.deepEqual(errors, []);
await close();
console.log("the rehearsal works, and the masks fell on time");
process.exit(0);
