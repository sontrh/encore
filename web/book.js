// Everybody in the book, and who was alive at the last roll call.
import { bookAbi, readBook, readCoin, readNames } from "../js/chain.js";
import { PAGE } from "../js/book.js";
import { busy, button, clock, el, plural, poster, show } from "./ui.js";
import { client, connectWallet, network, send } from "./wallet.js";

const { book } = network;

export async function bookPage(root) {
  if (!book) return show(root, el("p.paper", "Encore is not on the test network yet. The rehearsal shows how it works."));
  show(root, busy("Reading the book…"));
  const { lines, pages, vouched, trial, day } = await readBook(client, book), now = Date.now() / 1000;
  const [names, coins] = await Promise.all([readNames(client, lines.map(({ token }) => token)), Promise.all(lines.map(({ token }) => readCoin(client, book, token)))]);
  const alive = lines.filter((line) => line.alive).length;
  show(root, el("dl.facts",
    [["In the book", plural(lines.length, "coin")], ["Alive at the last roll call", String(alive)], ["Encores", String(vouched)], ["A trial takes", clock(trial)], ["Each coin is judged every", clock(day)]]
      .map(([term, text]) => el("div", el("dt", term), el("dd", text)))),
  pages.map(({ page, time }) => el("section",
    el("p", pages.length > 1 && el("b", `Page ${page + 1}. `), time ? `The roll was called ${clock(Math.max(0, now - time))} ago. ` : "The roll was never called. ",
      now - time > day && button("Call it now", async () => {
        await connectWallet();
        await send(book, bookAbi, "rollCall", [BigInt(page)]);
        await bookPage(root);
      }, "button.link")),
    el("ul.posters", lines.slice(page * PAGE, (page + 1) * PAGE).map(({ token, line, alive }) =>
      poster({ ...names[line], token, maker: coins[line].maker }, { lit: alive }))))),
  el("p.small", { style: { "margin-top": "24px" } }, "The coins named CAST are ours. They are there so that you can try this without finding fifteen other makers first. They are no crowd to hide in."));
}
