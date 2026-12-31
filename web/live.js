// The coins of today, on BNB Chain: what the book has seen of them since their trials began. Needs no wallet.
import { formatEther, getAddress, isAddress } from "viem";
import { connect, networks, passes, readCoin, readMoves, readNames, readTrials } from "../js/chain.js";
import list from "../js/on-trial.json" with { type: "json" };
import { busy, button, clock, date, el, follow, plural, poster, short, show } from "./ui.js";

const DAY = 86_400, FIRST = 60;
const { book, explorer, monies } = networks[56] ?? {}, client = connect(56, undefined, 8_192);
const link = (address, text = short(address)) => el("a", { href: `${explorer}/address/${address}`, target: "_blank", rel: "noreferrer" }, text);
const number = (value) => Number(formatEther(value)).toLocaleString("en", { maximumFractionDigits: value < 10n ** 20n ? 1 : 0 });
const amount = (value, money) => `${number(value)} ${monies[money].symbol}`;
const share = ({ own, most }) => Number(own * 1000n / (most * 2n)) / 10;
/** Why a coin would not pass, in a few words. */
const trouble = ({ held, own, least, most }) => [held < least && "too little money in the pool", own > most && "most of the coins are back in the pool"].filter(Boolean).join(", and ");

export async function livePage(root) {
  const input = el("input", { placeholder: "0x…", spellcheck: false, autocomplete: "off" }), answer = el("div"), wall = el("section", busy("Asking the contract about every coin…"));
  show(root, wall, el("section", el("h2", "Is your coin on trial?"), el("form.line", { style: { "margin-bottom": "28px" }, onsubmit: (event) => {
    event.preventDefault();
    check(answer, input.value.trim()).catch((error) => show(answer, el("section.paper", error.shortMessage ?? error.message)));
  } }, el("label.wide", "The address of a Four.meme coin on BNB Chain", input), el("button", "Look")), answer));

  const [trials, { timestamp }] = await Promise.all([readTrials(client, book, list.map(({ token }) => token)), client.getBlock()]);
  const moves = await readMoves(client, trials).catch(() => []);
  const coins = trials.map((trial, i) => ({ ...list[i], ...trial, face: i, move: moves[i] })).sort((a, b) => Number(b.held * 1000n / b.least - a.held * 1000n / a.least));
  const now = Number(timestamp), began = Math.min(...coins.map(({ seen }) => seen)), entered = coins.filter(({ line }) => line).length, good = coins.filter(passes), bad = coins.filter((coin) => !passes(coin));
  const sum = (symbol) => coins.filter(({ money }) => monies[money].symbol === symbol).reduce((total, { held }) => total + held, 0n);
  const bill = (coin) => {
    const node = poster(coin, { lit: passes(coin), level: Number(coin.held * 100n / coin.least) / 100 });
    node.title += `\non average ${amount(coin.held, coin.money)} in the burned pool, and ${share(coin)}% of the coins${passes(coin) ? "" : `\n${trouble(coin)}`}`;
    node.insertBefore(el("span.until", amount(coin.held, coin.money)), node.lastChild);
    return node;
  };
  const posters = (all, start = FIRST) => {
    const grid = el("ul.posters", all.slice(0, start).map(bill));
    return [grid, all.length > start && button(`Show all ${all.length}`, (node) => { grid.append(...all.slice(start).map(bill)); node.remove(); }, "button.quiet")];
  };
  show(wall, el("dl.facts", [
    ["On trial", plural(coins.length, "coin")], ["Made by", plural(new Set(coins.map(({ maker }) => maker)).size, "wallet")],
    ["The trial", `day ${Math.min(30, Math.floor((now - began) / DAY) + 1)} of 30`], ["Would pass if it ended now", String(good.length)],
    ["In their burned pools, on average", `${number(sum("BNB"))} BNB and $${number(sum("USDT") + sum("USD1"))}`],
  ].map(([term, text]) => el("div", el("dt", term), el("dd", text)))),
  el("p", `The first of these trials began on ${date(began)}. Anybody can start one, and we started all of these. The makers have nothing to do with us. When the 30 days are over, the wallet that made a coin can enter it in the book. ${entered ? `So far ${plural(entered, "has", "have")} done so.` : "None has so far."} The first encore on BNB Chain needs sixteen living coins in there.`),
  el("p.small", "Every number here comes from ", link(book, "the contract"), ", which works it out from PancakeSwap's own price sums. The bar under a coin is a third full at the least that the book asks for. Up or down is the price now, against its average since the trial began, read again every 20 seconds. None of this is advice to buy anything."),
  el("h2", "Would pass today"), posters(good), bad.length > 0 && [el("h2", "Would not"), posters(bad)]);
  follow(wall, async () => Object.fromEntries((await readMoves(client, coins)).map((move, i) => [coins[i].token, move])));
}

async function check(root, text) {
  if (!isAddress(text, { strict: false })) return show(root, el("section.paper", "This is not an address."));
  show(root, el("section.paper", busy("Asking the contract…")));
  const token = getAddress(text), [coin, [{ name, symbol }]] = await Promise.all([readCoin(client, book, token), readNames(client, [token])]);
  if (!coin.maker) return show(root, el("section.paper", el("p.verdict", "Not a coin from here."), el("p", "The book only knows coins that were made on Four.meme.")));
  const facts = [["Coin", [symbol, " ", el("small", name)]], ["Made by", link(coin.maker)]];
  const page = (verdict, ...rest) => show(root, el("section.paper", el("p.verdict", verdict), el("dl.facts", facts.map(([term, value]) => el("div", el("dt", term), el("dd", value)))), rest));
  if (!monies[coin.money]) return page("This coin trades in a money that the book does not take.", el("p", "It takes BNB, USDT and USD1."));
  if (!coin.seen) return page("Not on trial yet.", el("p", "Anybody can start its trial, once it has a pool on PancakeSwap: ", el("code", "begin(coin)"), " on ", link(book, "the contract"), "."));
  const left = coin.seen + 30 * DAY - Date.now() / 1000;
  facts.push(["On trial since", date(coin.seen)], ["In the burned pool, on average", amount(coin.held, coin.money)], ["The least it takes", amount(coin.least, coin.money)], ["Coins in there, half at most", `${share(coin)}%`]);
  page(passes(coin) ? "It would pass if its trial ended now." : "It would not pass if its trial ended now.", !passes(coin) && el("p", `The reason: ${trouble(coin)}.`),
    el("p", left > 0 ? `${clock(left)} are left.` : "The 30 days are over. The wallet that made it can enter it."));
}
