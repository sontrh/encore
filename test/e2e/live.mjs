// The trials on BNB Chain, in a real browser. This asks the real network, and only reads. Needs `npm run build`.
import assert from "node:assert/strict";
import list from "../../js/on-trial.json" with { type: "json" };
import { openSite } from "./browser.mjs";

const { page, url, close } = await openSite();
await page.goto(`${url}#/live`);
await page.getByText(`${list.length} coins`, { exact: true }).waitFor();
assert.equal(await page.locator("#live-page .poster").count() >= 60, true);
if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/live.png`, fullPage: true });

const look = async (address, answer) => {
  await page.locator("#live-page input").fill(address);
  await page.getByRole("button", { name: "Look", exact: true }).click();
  await page.locator("#live-page .paper").getByText(answer).first().waitFor();
};
await look(list[0].token, "The least it takes");
await look("0x55d398326f99059fF775485246999027B3197955", "Not a coin from here.");
await look("hello", "This is not an address.");
await close();
console.log("the page of the trials works, with", list.length, "coins");
process.exit(0);
