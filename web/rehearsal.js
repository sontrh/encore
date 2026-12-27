// The rehearsal's page: what everybody sees is on the stage, what only the visitor knows is backstage.
// The work happens in rehearsal-worker.js.
import { bytesToHex, word } from "../js/curve.js";
import { randomRecord } from "../js/record.js";
import { roundAt, timeOf } from "../js/drand.js";
import { busy, button, clock, el, helper, plural, poster, reason, short, show } from "./ui.js";

const ACTS = ["Opening night", "The month", "The book", "Encore", "The masks fall"];
const MASK = 90; // seconds that a mask stays on in here

export function startRehearsal(root) {
  const listeners = {}, { ask, stop } = helper("rehearsal-worker.js", listeners);
  let timer;

  const program = el("ol.program", ACTS.map((name) => el("li", name)));
  const act = (now) => [...program.children].forEach((node, i) => { node.className = i < now ? "done" : i === now ? "now" : ""; });
  const sign = el("p.sign", { "aria-live": "polite" }), wall = el("ul.posters"), tonight = el("ul.posters.tonight");
  const stage = el("section.stage.closed", el("h2", "On stage ", el("small", "what everyone sees")), sign, wall, tonight), backstage = el("section.backstage"), extra = el("div");
  show(root, program, stage, backstage, extra);
  const whisper = (...children) => show(backstage, el("h2", "Backstage ", el("small", "only you know")), ...children);
  const bill = (token) => wall.querySelector(`[data-token="${token}"]`);

  let coins, me, record, crowd, mine;
  const secret = () => {
    const hex = bytesToHex(word(record.secret)), code = el("code", "•".repeat(20));
    return el("p", "Your record: ", code, " ", el("button.link", { type: "button", onclick: () => { code.textContent = `${hex.slice(0, 20)}…`; } }, "look"));
  };
  const ask4 = (label, value, text, action) => {
    const input = el("input", { value, maxLength: 9, size: 10, autocomplete: "off", spellcheck: false });
    const go = button(text, () => action(input.value.trim().toUpperCase() || value));
    return el("form.line", { onsubmit: (event) => { event.preventDefault(); go.click(); } }, el("label", label, input), go);
  };

  // 1. Opening night
  act(0);
  sign.textContent = "Twenty other makers are getting ready.";
  whisper(el("p", "You are about to make a coin. Your wallet's address will be on it for everybody to see, as on Four.meme."),
    ask4("Name it", "MOONPIE", "Open the curtain", open));

  async function open(symbol) {
    whisper(busy("Twenty-one coins are being made, and sell out…"));
    ({ coins } = await ask("open", symbol));
    me = coins.find((coin) => coin.mine);
    show(wall, coins.map((coin) => poster(coin, { level: 1, lit: true })));
    stage.classList.remove("closed");
    sign.textContent = "Opening night: 21 new coins, each with the wallet that made it.";
    whisper(el("p", "Yours is the golden one. All of them sold out and have a pool on PancakeSwap. Now they have to live."), button("Let a month pass", month));
  }

  // 2. The month
  async function month() {
    act(1);
    whisper(el("p", "The bar on each bill is the money in the coin's pool. When people sell, it drains, and the coins pile up in there instead. The contract keeps the average of the whole month."));
    listeners.day = ({ day, levels }) => {
      sign.textContent = `Day ${day} of 30`;
      levels.forEach((level, i) => {
        wall.children[i].querySelector(".pool i").style.setProperty("--level", level);
        wall.children[i].classList.toggle("lit", level > 0.5);
      });
    };
    await ask("month");
    const lost = [...wall.children].filter((node) => !node.classList.contains("lit")).length;
    sign.textContent = `A month later: ${plural(lost, "coin")} of 21 did not make it.`;
    whisper(el("p", `${me.symbol} lived. That is worth something: most coins do not. Put it in the book, with a key. The key's other half is your record, and it stays with you.`),
      button("Make my record and enter the book", enter));
  }

  // 3. The book
  async function enter() {
    act(2);
    record = randomRecord({ chainId: 97, book: "0x" + "00".repeat(20), coin: me.token });
    whisper(secret(), busy("You and the others enter your coins…"));
    let lines = 0;
    listeners.entered = ({ token }) => { lines++; bill(token).classList.add("entered"); sign.textContent = `The book has ${plural(lines, "coin")}.`; };
    listeners.refused = ({ token }) => bill(token).classList.add("refused");
    await ask("enter", "0x" + bytesToHex(record.key));
    sign.textContent = `The book has ${lines} coins. The contract refused the ${21 - lines} that died.`;
    whisper(secret(), el("p", "Everybody can see that your wallet entered. That is fine: it is the last thing this wallet has to do."),
      button("Call the roll", async () => {
        const call = await ask("roll");
        crowd = call.crowd;
        sign.textContent = `Roll call: ${crowd} coins are alive today.`;
        whisper(secret(), el("p", `The contract looked at every coin in the book again. These ${crowd} are the crowd you stand in. Checking them cost ${call.gas.toLocaleString("en")} gas, and anybody can do it.`),
          el("p", "Now for the encore: a new coin, from a wallet that nobody has ever seen. Nobody will know that it is you. Unless you set a date for your mask to fall: buyers like that, because it gives them somebody to blame."), encoreForm());
      }));
  }

  // 4. Encore
  const encoreForm = () => {
    const mask = el("select", el("option", { value: "date" }, "falls in 90 seconds"), el("option", { value: "never" }, "stays on"));
    const form = ask4("Name the new coin", "VELVET", "Make it from a new wallet", (symbol) => encore(symbol, mask.value === "date"));
    form.lastChild.before(el("label", "Your mask", mask));
    return form;
  };
  const ribbon = (coin) => {
    const node = poster(coin, { lit: true }), answer = el("button.link", { type: "button", onclick: async () => {
      answer.disabled = true;
      answer.textContent = "Checking…";
      const { proof, seal } = await ask("verify", coin.token);
      answer.textContent = !proof || seal === false ? "Wrong!" : seal ? "The proof holds, and the seal will open" : "The proof holds";
    } }, "Check the proof");
    node.append(el("span.ribbon", `Encore: 1 of ${crowd}`), el("span.until", coin.round ? "Mask with a date" : "Mask stays on"), answer);
    if (coin.round) node.dataset.dated = "";
    return node;
  };

  let round; // of drand, when the masks fall
  async function encore(symbol, dated) {
    act(3);
    round = roundAt(Date.now() / 1000 + MASK);
    whisper(secret(), busy(dated ? `Proving that one of the ${crowd} living coins is yours, and sealing your record until the date…` : `Proving that one of the ${crowd} living coins is yours…`));
    mine = await ask("encore", record.secret, symbol, dated ? round : 0);
    tonight.append(el("li.cue", "Tonight"), ribbon({ ...mine, mine: true }));
    sign.textContent = `${mine.symbol} is out, by a wallet nobody knows. Somebody with a record stands behind it.`;
    listeners.encore = (coin) => tonight.append(ribbon(coin));
    whisper(el("p", `The proof went to the chain with the coin. It says: "one of these ${crowd} living coins is mine, and I never used it before". The contract checked it, for ${mine.gas.toLocaleString("en")} gas in all, and does not know which one it was.`),
      el("p", "The new wallet is ", el("code", short(mine.maker)), ". Only you know that it is yours. Three other makers are having an encore tonight, too."), busy("Waiting for them…"));
    await ask("others", round);
    backstage.lastChild.remove();
    show(extra, cheats());
    guess();
  }

  // 5. The masks fall
  function guess() {
    act(4);
    const target = tonight.querySelector(".poster[data-dated]:not(.mine)"), name = target.querySelector("b").textContent;
    target.classList.add("target");
    const left = el("b"), choice = el("p", "Point at a bill on the wall."), open = [...wall.children].filter((node) => !node.classList.contains("mine") && node.classList.contains("entered"));
    let chosen;
    backstage.append(el("p", `Now you. You have seen everything the chain shows. Who is behind ${name}? You will know in `, left, "."), choice);
    for (const node of open) {
      Object.assign(node, { tabIndex: 0, role: "button" }).classList.add("open");
      const point = () => {
        if (!node.classList.contains("open")) return;
        chosen?.classList.remove("chosen");
        (chosen = node).classList.add("chosen");
        choice.textContent = `You say ${node.querySelector("b").textContent}. You can still change your mind.`;
      };
      node.onclick = point;
      node.onkeydown = (event) => ["Enter", " "].includes(event.key) && (event.preventDefault(), point());
    }
    const tick = () => {
      const seconds = timeOf(round) - Date.now() / 1000;
      left.textContent = clock(Math.max(0, seconds));
      sign.textContent = `Who is behind ${name}? The mask falls in ${left.textContent}.`;
      if (seconds > -1) return;
      clearInterval(timer);
      open.forEach((node) => node.classList.remove("open"));
      fall(target.dataset.token, chosen);
    };
    clearInterval(timer);
    timer = setInterval(tick, 500);
    tick();
  }

  async function fall(target, chosen) {
    const nameOf = (token) => bill(token).querySelector("b").textContent, stays = [...tonight.querySelectorAll(".poster:not([data-dated]) b")].map((node) => node.textContent);
    sign.textContent = "The date has come. drand's number is out, and the seals open…";
    whisper(busy("Taking the masks off…"));
    listeners.fallen = ({ token, behind }) => {
      const node = tonight.querySelector(`[data-token="${token}"]`);
      node.classList.add("fallen");
      node.querySelector(".until").textContent = `It was ${nameOf(behind)}`;
      node.querySelector("button").remove();
      if (token !== target) return;
      bill(behind).classList.add("right");
      if (chosen && chosen.dataset.token !== behind) chosen.classList.add("wrong");
      const said = chosen?.querySelector("b").textContent, it = nameOf(behind), coin = node.querySelector("b").textContent;
      sign.textContent = `${coin} was made by the maker of ${it}.`;
      whisper(el("p", el("b", !said ? `It was ${it}. You did not say anybody.` : said === it ? `It was ${it}. You got it, by luck: one in ${crowd - 1}.` : `It was ${it}, not ${said}.`)),
        el("p", "Nobody was asked, and nobody could have stopped it. Each secret came out from under its seal, and the contract checked that it belongs to the coin."),
        mine.round > 0 && el("p", `Your mask fell as well. Everybody can see now that ${mine.symbol} is yours, the maker of ${me.symbol}.`),
        stays.length > 0 && el("p", `${stays.join(" and ")} set no date. ${stays.length > 1 ? "Those masks stay" : "That mask stays"} on, and not even this page will tell you more.`));
    };
    try {
      await ask("fall", round);
    } catch (error) {
      sign.textContent = "The masks are still on.";
      whisper(el("p", `drand's number could not be fetched: ${error.message}. Without it nobody can open the seals.`), button("Try again", () => fall(target, chosen)));
    }
  }

  function cheats() {
    const tries = [
      ["again", "Make a second new coin with the same record"],
      ["catch", "Catch somebody's proof on its way to the chain, and put it on your own coin"],
      ["nobody", "Make a proof without being in the book"],
      ["none", "Make a coin with no proof at all"],
      ["steal", "Enter a stranger's coin as if it were yours"],
      ["pump", "Give a dead coin a new trial, and pump its pool to a hundred times the money for ten of the thirty days"],
      ["early", "Open somebody's seal with the newest number that drand has"],
    ];
    return el("section.paper", el("h2", "Try to cheat"), el("p", "Each of these goes to the same contracts."), el(".cheats", tries.map(([name, text]) => {
      const answer = el("output");
      return el("div", el("span", text), button("Try", async () => {
        answer.textContent = "…";
        try {
          await ask("cheat", name, record.secret);
          answer.textContent = "It worked. It should not have!";
        } catch (error) {
          answer.textContent = `Refused. ${reason(error)}`;
        }
      }, "button.quiet"), answer);
    })));
  }

  return () => { stop(); clearInterval(timer); };
}
