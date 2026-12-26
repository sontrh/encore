// "Is there a record behind this coin?" For buyers.
import { decodeAbiParameters, getAddress, isAddress } from "viem";
import { checkVouch } from "../js/book.js";
import { hexToBytes } from "../js/curve.js";
import { readBook, readCoin, readCrowd, readEncores, readNames, readParams } from "../js/chain.js";
import { busy, el, plural, poster, short, show } from "./ui.js";
import { chainId, client, network } from "./wallet.js";

const { book, core, explorer } = network;
const date = (time) => new Date(time * 1000).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });
const link = (address) => el("a", { href: `${explorer}/address/${address}`, target: "_blank", rel: "noreferrer" }, short(address));

export async function coinPage(root, token) {
  if (!book) return show(root, el("p.paper", "Encore is not on the test network yet. The rehearsal shows how it works."));
  const input = el("input", { value: token ?? "", placeholder: "0x…", spellcheck: false, autocomplete: "off" });
  const answer = el("div"), newest = el("section");
  show(root, el("form.line", { style: { "margin-bottom": "28px" }, onsubmit: (event) => {
    event.preventDefault();
    location.hash = `#/coin/${input.value.trim()}`;
  } }, el("label.wide", "The coin's address on BNB Testnet", input), el("button", "Check")), answer, newest);

  if (token) await check(answer, token);
  const { vouched } = await readBook(client, book), encores = await readNames(client, await readEncores(client, book, vouched));
  show(newest, encores.length > 0 && el("h2", "The newest encores"), el("ul.posters", encores.map((coin) =>
    el("li.poster.lit", el("span.bulb"), el("b", coin.symbol), el("a", { href: `#/coin/${coin.token}` }, short(coin.token))))));
}

async function check(root, text) {
  if (!isAddress(text, { strict: false })) return show(root, el("section.paper", "This is not an address."));
  show(root, el("section.paper", busy("Asking the contract…")));
  const token = getAddress(text), [coin, [{ name, symbol }]] = await Promise.all([readCoin(client, book, token), readNames(client, [token])]);
  if (!coin.maker) return show(root, el("section.paper", el("p.verdict", "Not a coin from here."), el("p", "The book only knows coins that were made on Four.meme, here on our test copy of it.")));

  const about = el("dl.facts", el("div", el("dt", "Coin"), el("dd", symbol, " ", el("small", name))), el("div", el("dt", "Made by"), el("dd", link(coin.maker))),
    el("div", el("dt", "In the book itself"), el("dd", coin.line ? `line ${coin.line}` : coin.seen ? "on trial" : "no")));
  if (!coin.vouch) {
    return show(root, el("section.paper", el("p.verdict", "Nobody in the book stands behind this coin."), about,
      el("p", "That is not a bad sign by itself. Every maker starts without a record, and most coins are made that way.")));
  }
  const { page, time, crowd } = coin.vouch, call = await readCrowd(client, book, page, time);
  const living = call.tokens.filter((_, i) => (call.living >> BigInt(i)) & 1n);
  const [names, makers] = await Promise.all([readNames(client, living), Promise.all(living.map(async (each) => (await readCoin(client, book, each)).maker))]);
  const mine = el("p", busy("Checking the proof again, in this page…"));
  show(root, el("section.paper", el("p.verdict", "Yes. A maker with a record stands behind it."), about,
    el("p", `One of the ${crowd} coins below is theirs. All of them were alive at the roll call of ${date(time)}, and ${plural(new Set(makers).size, "wallet")} made them. Which one it is, the chain does not say. That record cannot be used for another coin.`),
    el("p", "It says something about the maker's past, and nothing about what this coin will do."),
    mine, el("ul.posters", names.map((each, i) => poster({ ...each, maker: makers[i] }, { lit: true })))));
  show(mine, el("span", await again({ ...call, page, time }, token)));
}

/** The proof came with the coin, so this page can check it without trusting anybody. */
async function again(call, token) {
  const params = await readParams(client, core, token);
  if (!params || params === "0x") return "The contract checked the proof when it came. It is in the transaction that brought it.";
  const [{ proof }] = decodeAbiParameters([{ type: "tuple", components: [{ type: "uint256", name: "page" }, { type: "uint256", name: "time" }, { type: "bytes", name: "proof" }] }], params);
  await new Promise((resolve) => setTimeout(resolve, 30)); // let the page draw first
  return checkVouch({ chainId, book, keys: call.keys, living: call.living }, token, hexToBytes(proof.slice(2)))
    ? "This page has just checked the proof by itself, too. It holds."
    : "This page cannot confirm the proof. Do not trust this coin's encore.";
}

