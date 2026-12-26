// The rehearsal's page: what everybody sees is on the stage, what only the visitor knows is backstage.
// The work happens in rehearsal-worker.js.
import { bytesToHex, word } from "../js/curve.js";
import { randomRecord } from "../js/record.js";
import { busy, button, el, plural, poster, reason, short, show, toast } from "./ui.js";

const ACTS = ["Opening night", "The month", "The book", "Encore", "Who was it?"];

export function startRehearsal(root) {
  const worker = new Worker(new URL("rehearsal-worker.js", document.baseURI), { type: "module" });
  const waiting = new Map(), listeners = {};
  let serial = 0;
  worker.onmessage = ({ data }) => {
    if (data.event) return listeners[data.event]?.(data.detail);
    const { resolve, reject } = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error) reject(new Error(data.error));
    else resolve(data.result);
  };
  worker.onerror = (event) => toast(`The rehearsal stopped: ${event.message}`);
  const ask = (name, ...args) => new Promise((resolve, reject) => {
    waiting.set(++serial, { resolve, reject });
    worker.postMessage({ id: serial, name, args });
  });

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
          el("p", "Now for the encore: a new coin, from a wallet that nobody has ever seen."), ask4("Name the new coin", "VELVET", "Make it from a new wallet", encore));
      }));
  }

  // 4. Encore
  const ribbon = (coin) => {
    const node = poster(coin, { lit: true }), answer = el("button.link", { type: "button", onclick: async () => {
      answer.disabled = true;
      answer.textContent = await ask("verify", coin.token, coin.proof) ? "The proof holds" : "Wrong!";
    } }, "Check the proof");
    node.append(el("span.ribbon", `Encore: 1 of ${crowd}`), answer);
    return node;
  };

  async function encore(symbol) {
    act(3);
    whisper(secret(), busy(`Proving that one of the ${crowd} living coins is yours…`));
    mine = await ask("encore", record.secret, symbol);
    tonight.append(el("li.cue", "Tonight"), ribbon({ ...mine, mine: true }));
    sign.textContent = `${mine.symbol} is out, by a wallet nobody knows. Somebody with a record stands behind it.`;
    listeners.encore = (coin) => tonight.append(ribbon(coin));
    whisper(el("p", `The proof went to the chain with the coin. It says: "one of these ${crowd} living coins is mine, and I never used it before". The contract checked it, for ${mine.gas.toLocaleString("en")} gas in all, and does not know which one it was.`),
      el("p", "The new wallet is ", el("code", short(mine.maker)), ". Only you know that it is yours. Three other makers are having an encore tonight, too."), busy("Waiting for them…"));
    await ask("others");
    backstage.lastChild.remove();
    backstage.append(button("Now find out who they are", guess));
    show(extra, cheats());
  }

  // 5. Who was it?
  function guess() {
    act(4);
    const target = [...tonight.querySelectorAll(".poster:not(.mine)")][0], name = target.querySelector("b").textContent, token = target.dataset.token;
    target.classList.add("target");
    sign.textContent = `${name} was made by one of the ${crowd - 1} others. Which one? Point at a bill on the wall.`;
    const score = el("p");
    let tries = 0;
    whisper(el("p", `You have seen everything the chain shows. Who is behind ${name}?`), score);
    ask("behind", token).then((answer) => {
      for (const node of wall.children) {
        if (node.classList.contains("mine") || !node.classList.contains("entered")) continue;
        node.tabIndex = 0;
        node.role = "button";
        node.classList.add("open");
        const point = () => {
          if (!node.classList.contains("open")) return;
          tries++;
          const right = node.dataset.token === answer;
          node.classList.remove("open");
          node.classList.add(right ? "right" : "wrong");
          if (right) {
            wall.querySelectorAll(".open").forEach((other) => other.classList.remove("open"));
            show(score, el("b", `Found after ${plural(tries, "try", "tries")}.`), ` Going through the list blindly takes ${(crowd / 2).toFixed(0)} on average, and nobody but this page could tell you when you are right: it plays the others itself.`);
            sign.textContent = "On a real chain, nobody could tell you.";
          } else score.textContent = `Not that one. ${plural(tries, "try", "tries")} so far.`;
        };
        node.onclick = point;
        node.onkeydown = (event) => ["Enter", " "].includes(event.key) && (event.preventDefault(), point());
      }
    });
  }

  function cheats() {
    const tries = [
      ["again", "Make a second new coin with the same record"],
      ["catch", "Catch somebody's proof on its way to the chain, and put it on your own coin"],
      ["nobody", "Make a proof without being in the book"],
      ["none", "Make a coin with no proof at all"],
      ["steal", "Enter a stranger's coin as if it were yours"],
      ["pump", "Give a dead coin a new trial, and pump its pool to a hundred times the money for ten of the thirty days"],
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

  return () => worker.terminate();
}
