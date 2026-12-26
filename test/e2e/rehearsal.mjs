// The rehearsal, played in a real browser from the first coin to the last guess. Needs no network at all.
import assert from "node:assert/strict";
import { openSite } from "./browser.mjs";

const { page, errors, url, close } = await openSite(8571);
const shot = async (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
const press = (name) => page.getByRole("button", { name, exact: true }).click();
const text = async (selector) => (await page.locator(selector).textContent()).replace(/\s+/g, " ");

await page.goto(url);
await shot("home");
await page.getByRole("link", { name: "See a rehearsal" }).click();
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
await press("Make it from a new wallet");
await press("Now find out who they are");
assert.equal(await page.locator(".tonight .poster").count(), 4);
for (const link of await page.getByRole("button", { name: "Check the proof" }).all()) await link.click();
await page.waitForFunction(() => [...document.querySelectorAll(".tonight button")].filter((node) => node.textContent === "The proof holds").length === 4);

const refusals = [/stands behind another coin/, /proof does not check out/, /proof does not check out/, /Refused/, /Only the wallet that made this coin/, /did not live/];
for (const [i, refusal] of refusals.entries()) {
  const trial = page.locator(".cheats > div").nth(i);
  await trial.getByRole("button").click();
  await trial.getByText("Refused.").waitFor();
  assert.match(await trial.locator("output").textContent(), refusal);
}
await shot("encore");
for (let i = 0; i < 17 && !await page.locator(".poster.right").count(); i++) await page.locator(".poster.open").first().click();
assert.match(await text(".backstage"), /Found after \d+ (try|tries)/);
await shot("guessed");
assert.deepEqual(errors, []);
await close();
console.log("the rehearsal works, from the first coin to the last guess");
process.exit(0);
