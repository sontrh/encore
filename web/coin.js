// "Is there a record behind this coin?" For buyers.
import { getAddress, isAddress } from "viem";
import { bookAbi, readBook, readCoin, readCrowd, readEncores, readNames, readPapers, readUnmasked } from "../js/chain.js";
import { timeOf } from "../js/drand.js";
import { busy, button, clock, date, el, helper, plural, poster, short, show, toast } from "./ui.js";
import { chainId, client, connectWallet, network, send } from "./wallet.js";

const { book, explorer } = network, place = { chainId, book };
const link = (address, text = short(address)) => el("a", { href: `${explorer}/address/${address}`, target: "_blank", rel: "noreferrer" }, text);
let worker;

export async function coinPage(root, token) {
  if (!book) return show(root, el("p.paper", "Encore is not on the test network yet. The rehearsal shows how it works."));
  const input = el("input", { value: token ?? "", placeholder: "0x…", spellcheck: false, autocomplete: "off" });
  const answer = el("div"), newest = el("section");
  show(root, el("form.line", { style: { "margin-bottom": "28px" }, onsubmit: (event) => {
    event.preventDefault();
    location.hash = `#/coin/${input.value.trim()}`;
  } }, el("label.wide", "The coin's address on BNB Testnet", input), el("button", "Check")), answer, newest);

  const { vouched } = await readBook(client, book), tokens = await readEncores(client, book, vouched, 200);
  if (token) await check(answer, token, tokens);
  const encores = await readNames(client, tokens.slice(0, 24));
  show(newest, encores.length > 0 && el("h2", "The newest encores"), el("ul.posters", encores.map((coin) =>
    el("li.poster.lit", el("span.bulb"), el("b", coin.symbol), el("a", { href: `#/coin/${coin.token}` }, short(coin.token))))));
}

async function check(root, text, encores) {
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
  const { page, time, crowd, round, behind } = coin.vouch, call = await readCrowd(client, book, page, time);
  const living = call.tokens.filter((_, i) => (call.living >> BigInt(i)) & 1n);
  const [names, makers, unmasked, papers] = await Promise.all([
    readNames(client, living), Promise.all(living.map(async (each) => (await readCoin(client, book, each)).maker)), readUnmasked(client, book, encores), readPapers(client, book, token, round),
  ]);
  const wall = el("ul.posters", names.map((each, i) => poster({ ...each, maker: makers[i] }, { lit: true })));
  const known = living.filter((each) => unmasked.has(each) && each !== behind).length;
  const mask = el("div.mask"), proof = el("p", busy("Checking the proof again, in this page…"));
  show(root, el("section.paper", el("p.verdict", "Yes. A maker with a record stands behind it."), about, mask,
    el("p", `The proof says: one of the ${crowd} coins below is theirs. All of them were alive at the roll call of ${date(time)}, and ${plural(new Set(makers).size, "wallet")} made them.`,
      known > 0 && ` ${plural(known, "of them has", "of them have")} been shown behind other coins since, which leaves ${crowd - known}.`, " A record cannot be used for a second coin."),
    el("p", "It says something about the maker's past, and nothing about what this coin will do."), proof, wall));

  worker ??= helper("proof-worker.js");
  const off = (line, note) => {
    const old = names[living.indexOf(call.tokens[line])];
    for (const node of wall.children) node.classList.toggle("behind", node.dataset.token === old.token);
    show(mask, el("p.fallen", "The mask is off. It was ", el("b", old.symbol), `, made by `, link(makers[living.indexOf(old.token)]), "."), note);
  };
  const drawMask = async () => {
    if (behind) return off(call.tokens.indexOf(behind));
    if (!round) return show(mask, el("p", el("b", "This mask stays on. "), "Only its maker can take it off. Ask yourself why they set no date."));
    const day = timeOf(round), left = day - Date.now() / 1000;
    if (left > 0) {
      show(mask, el("p", el("b", `The mask falls on ${date(day)}, in ${clock(left)}. `), busy("Checking that it will…")));
      const good = await worker.ask("willFall", papers, place, token);
      // Whoever has the page open at that moment sees it fall.
      if (good && left < 86_400) setTimeout(() => mask.isConnected && drawMask(), (left + 4) * 1000);
      return show(mask, el("p", el("b", `The mask falls on ${date(day)}, in ${clock(left)}. `), good
        ? "Then this page shows whose coin it was. The maker cannot stop that: their secret is under a seal that opens by itself, and your browser has just checked that it is the right one."
        : el("strong", "But the seal does not hold their secret. This mask will not fall, whatever its maker says. Take that as a bad sign.")));
    }
    show(mask, busy("The date has come. Taking the mask off…"));
    try {
      const { secret, line } = await worker.ask("takeOff", papers, place, call.keys);
      off(line, el("p.small", "Your browser found out by itself. ", button("Write it on the chain", async () => {
        await connectWallet();
        await send(book, bookAbi, "unmask", [secret, BigInt(line + page * 256)]);
        toast("Done. Now everybody sees it at once.");
      }, "button.link"), " and others need not."));
    } catch (error) {
      show(mask, el("p", el("strong", "This mask should have fallen, and did not. "), error.message));
    }
  };
  await Promise.all([
    drawMask(),
    worker.ask("check", papers, { ...place, keys: call.keys, living: call.living }, token).then((good) => show(proof, good
      ? "This page has just checked the proof by itself, too. It holds."
      : el("strong", "This page cannot confirm the proof. Do not trust this coin's encore."))),
  ]);
}
