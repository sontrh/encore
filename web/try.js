// "Be a maker for a minute": an encore among real coins. The contracts on BNB Chain answer, asked about the day when the
// first trials are over. The work happens in js/ahead.js.
import { networks } from "../js/chain.js";
import list from "../js/on-trial.json" with { type: "json" };
import { busy, button, copy, el, follow, helper, logo, plural, poster, reason, short, show, toast } from "./ui.js";

const { explorer, book, core, rpc } = networks[56], MONTH = 30;
const link = (address, text) => el("a", { href: `${explorer}/address/${address}`, target: "_blank", rel: "noreferrer" }, text);
const day = (time) => new Date(time * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function startTrying(root) {
  const { ask, stop } = helper("try-worker.js");
  const sign = el("p.sign", { "aria-live": "polite" }), wall = el("ul.posters.crowd"), tonight = el("ul.posters.tonight");
  const stage = el("section.stage.closed", el("h2", "On stage ", el("small", "what everyone sees")), sign, tonight, wall,
    el("p.small", "Up or down: the price now, against its average since the coin's trial began, from its own pool on PancakeSwap. Read again every 20 seconds. None of this is advice to buy anything.")), backstage = el("section.backstage"), extra = el(".after");
  show(root, stage, backstage, extra);
  const whisper = (...children) => show(backstage, el("h2", "Backstage ", el("small", "only you know")), ...children);

  let coins, scene, me, picking = false;

  async function open(mine) {
    picking = false;
    show(extra);
    show(tonight);
    stage.classList.add("closed");
    sign.textContent = "";
    whisper(busy("Asking BNB Chain which coins live…"));
    try {
      scene = await ask("open", mine);
    } catch (error) {
      return whisper(el("p", `BNB Chain gave no answer. ${reason(error)}`), el("p", el("a", { href: "#/rehearsal" }, "The rehearsal"), " needs no node."), button("Try again", () => open(mine)));
    }
    coins = scene.coins;
    show(wall, coins.map((coin, i) => {
      const node = poster(coin, { lit: coin.alive });
      if (!coin.alive) return node;
      Object.assign(node, { tabIndex: 0, role: "button", onclick: () => pick(i), onkeydown: (event) => ["Enter", " "].includes(event.key) && (event.preventDefault(), pick(i)) }).classList.add("open");
      return node;
    }));
    stage.classList.remove("closed");
    picking = true;
    const makers = new Set(coins.map(({ maker }) => maker)).size;
    sign.textContent = `${coins.length} real coins of Four.meme, made by ${plural(makers, "wallet")}. All of them live today. Point at one, and be its maker.`;
    const yours = coins.findIndex((coin) => coin.yours && coin.alive);
    if (yours >= 0) return pick(yours);
    if (mine) toast("Your coin is on trial, but it would not pass today. You can still be somebody else.");
    whisper(el("p", "Point at a coin on the wall, and be its maker for a minute."),
      button("Pick one for me", () => pick(Math.floor(Math.random() * coins.length))), search());
  }

  /** For somebody who really made one. The page looks for the address in its own list, and the node
   *  hears of it as one of a hundred makers. */
  function search() {
    const input = el("input", { placeholder: "0x…", spellcheck: false, autocomplete: "off" });
    return el("form.line.own", { onsubmit: (event) => {
      event.preventDefault();
      const address = input.value.trim().toLowerCase(), made = list.filter(({ maker }) => maker.toLowerCase() === address);
      if (!made.length) return toast("None of the coins on trial was made by this wallet.");
      open(address);
    } }, el("label.wide", "Did you make a coin on Four.meme? Then be yourself. Your wallet's address:", input), el("button.quiet", "Find my coins"));
  }

  function pick(i) {
    if (!picking || !coins[i]?.alive) return;
    me = i;
    [...wall.children].forEach((node, k) => node.classList.toggle("chosen", k === i));
    const { symbol, maker, face } = coins[i], input = el("input", { value: "VELVET", maxLength: 9, size: 10, autocomplete: "off", spellcheck: false });
    const mask = el("select", el("option", { value: MONTH }, "falls after 30 days"), el("option", { value: 0 }, "stays on"));
    const go = button("Make it from a new wallet", () => encore(input.value.trim().toUpperCase() || "VELVET", Number(mask.value)));
    whisper(el(".who", logo(face), el("p", "You are the maker of ", el("b", symbol), ". Everybody can look up the wallet that made it, ", link(maker, short(maker)), ", and bots watch it.")),
      el("p", "So make your next coin from a wallet that nobody has ever seen, and prove that a maker with a record stands behind it. If you like, set a date for your mask to fall: buyers want somebody to blame, and the bots only care about the first days."),
      el("form.line", { onsubmit: (event) => { event.preventDefault(); go.click(); } }, el("label", "Name the new coin", input), el("label", "Your mask", mask), go));
    if (backstage.getBoundingClientRect().top > innerHeight) backstage.scrollIntoView({ block: "end" });
  }

  async function encore(symbol, days) {
    picking = false;
    const { symbol: old } = coins[me];
    whisper(busy(`Making the proof${days ? " and the seal" : ""} in this tab, and asking Four.meme's launcher on BNB Chain…`));
    let made;
    try {
      made = await ask("encore", me, symbol, days);
    } catch (error) {
      picking = true;
      return whisper(el("p", `That did not work: ${reason(error)}`), button("Try again", () => encore(symbol, days)));
    }
    // From here on the stage shows what everybody sees, and that is no longer who you are.
    [...wall.children].forEach((node) => { node.classList.remove("chosen", "open"); node.removeAttribute("role"); node.removeAttribute("tabindex"); });
    const bill = poster(made, { lit: true });
    bill.prepend(el("img", { src: "mask.svg", alt: "" }));
    bill.append(el("span.ribbon", `Encore: 1 of ${made.crowd}`), el("span.until", made.falls ? `Mask falls on ${day(made.falls)}` : "Mask stays on"));
    if (made.falls) {
      const check = el("button.link", { type: "button", onclick: async () => {
        check.disabled = true;
        check.textContent = "Checking…";
        check.textContent = await ask("willFall").then((yes) => (yes ? "It will open, and the right secret is inside" : "It will not open!"), reason);
      } }, "Check the seal");
      bill.append(check);
    }
    show(tonight, el("li.cue", "Tonight"), bill);
    sign.textContent = `${symbol} is out. The maker of one of these ${made.crowd} coins stands behind it. Which one? The chain cannot tell.`;
    whisper(el("p", `Four.meme's launcher took the coin. All that the chain got from you is a proof of ${made.bytes.toLocaleString("en")} bytes, which says: "one of these ${made.crowd} living coins is mine, and I never used it before". Only you know that it was `, el("b", old), "."),
      made.falls && el("p", `On ${day(made.falls)} everybody will know. Your secret went along under a seal, which opens with the number that drand, a public clock, gives out on that day. Nobody has that number yet, and nobody can stop it. Not even you.`),
      el("dl.facts", [["The new wallet", short(made.maker)], ["The new coin", short(made.token)], ["You hide among", plural(made.crowd, "coin")], ["Gas, all in all", [made.gas.toLocaleString("en"), " ", el("small", `${(made.gas * 5e-11).toFixed(5)} BNB`)]]]
        .map(([term, value]) => el("div", el("dt", term), el("dd", value)))),
      button("Again, with another coin", () => open(), "button.quiet"));
    show(extra, cheats(), honest(), itself());
    stage.scrollIntoView({ block: "start" });
  }

  function cheats() {
    const tries = [
      ["none", "Make a coin with no proof at all"],
      ["catch", "Catch your proof on its way, and put it on another coin"],
      ["again", "Stand behind a second coin with the same record"],
      ["steal", "Enter a stranger's coin as if it were yours"],
      scene.dead && ["dead", `Enter ${scene.dead}, a real coin that does not hold up`],
    ].filter(Boolean);
    return el("section.paper", el("h2", "Try to get around it"), el("p", "Each of these is another question to the same contracts on BNB Chain."), el(".cheats", tries.map(([name, text]) => {
      const output = el("output");
      return el("div", el("span", text), button("Try", async () => {
        output.textContent = "…";
        try {
          await ask("cheat", name);
          output.textContent = "It worked. It should not have!";
        } catch (error) {
          output.textContent = `Refused. ${reason(error)}`;
        }
      }, "button.quiet"), output);
    })));
  }

  const honest = () => el("section.two", [
    ["What is real here", [
      ["The coins, their makers, and what is in their pools at this minute."],
      ["The contracts: ", link(book, "Encore's book"), ", ", link(core, "Four.meme's launcher"), " and PancakeSwap's pools, as they are on BNB Chain."],
      ["The proof, made in your browser."],
      ["Every yes and every no. A node of BNB Chain works them out."],
    ]],
    ["What is played", [
      [`The date. The first trials end on ${day(scene.enterAt)}, so the page asks about ${day(scene.rollAt)}, as if the pools stayed as they are now.`],
      ["The makers. None of them has entered the book yet, and we have nothing to do with them. The page enters their coins for them. That only works in a question."],
      ["Four.meme's yes. Only its team can add Encore to the launcher. In the question, the page does it for them."],
    ]],
  ].map(([title, points]) => el(".paper", el("h2", title), el("ul", points.map((point) => el("li", point))))));

  const itself = () => el("section", el("h2", "Ask a node yourself"),
    el("p", "Every answer on this page is one call, ", el("code", "eth_simulateV1"), ". Nothing in it is signed, and nothing of it stays on the chain. You can send the last one to any node of BNB Chain and read the answer."),
    el("p.buttons", button("Copy the question, for a terminal", async () => { await copy(`curl -s ${rpc[0]} -H 'content-type: application/json' -d @- <<'END'\n${await ask("question")}\nEND\n`); toast("Copied. It is long: it has a hundred makers in it."); }, "button.quiet"),
      el("a.button.quiet", { href: "#/rehearsal" }, "Wait for a mask to fall, in the rehearsal")));

  open();
  follow(wall, () => ask("moves"));
  return stop;
}
