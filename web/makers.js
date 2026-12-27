// What a maker does, on the test network: a coin that lives, a line in the book, and the encore.
import { getAddress, isAddress, parseEther } from "viem";
import { PAGE } from "../js/book.js";
import { bookAbi, readBook, readCoin, readCrowd, tokenAbi } from "../js/chain.js";
import { bytesToHex } from "../js/curve.js";
import { roundAt } from "../js/drand.js";
import { addressOfCoin, coreAbi, encodeParams, registryAbi, signCreation } from "../js/openfour.js";
import { recordFromFile, recordFromSignature, recordMessage, recordToFile } from "../js/record.js";
import { button, clock, copy, el, helper, save, show, toast } from "./ui.js";
import { chainId, chooseWallet, client, connectWallet, network, send, signMessage } from "./wallet.js";

const { book, core, registry, money } = network, RAISE = parseEther("10000");
const read = (address, abi, functionName, args) => client.readContract({ address, abi, functionName, args });
let worker;

const STORE = `encore-coins-${book}`;
/** The coins that were made in this browser, the newest first. Free nodes do not keep the old logs that would tell. */
const mine = () => { try { return JSON.parse(localStorage.getItem(STORE)) ?? []; } catch { return []; } };
const keep = (coin) => { try { localStorage.setItem(STORE, JSON.stringify([coin, ...mine().filter(({ token }) => token !== coin.token)])); } catch { /* a browser that keeps nothing */ } };

export async function makersPage(root) {
  if (!book) return show(root, el("p.paper", "Encore is not on the test network yet. The rehearsal shows how it works."));
  const coins = mine(), coin = el("input", { placeholder: "0x…", spellcheck: false, autocomplete: "off", name: "coin", list: "mine", value: coins[0]?.token ?? "" });
  show(root, el(".stack", first(coin), second(coin), third(), el("datalist", { id: "mine" }, coins.map(({ token, symbol }) => el("option", { value: token }, symbol)))));
}

/** A list of steps that ticks itself off. */
function steps(node, names) {
  const list = el("ul.todo", names.map((name) => el("li", name)));
  show(node, list);
  let at = -1;
  return () => {
    list.children[at]?.setAttribute("class", "done");
    list.children[++at]?.setAttribute("class", "now");
  };
}

const field = (label, props) => { const input = el("input", { autocomplete: "off", spellcheck: false, ...props }); return [input, el("label", label, input)]; };

/** Make a coin with the connected wallet. With a record, it is one that has our module. */
async function create({ name, symbol, requestId = BigInt("0x" + bytesToHex(crypto.getRandomValues(new Uint8Array(8)))) }, presetId, paramsFor = async () => "0x") {
  const maker = await connectWallet();
  const [implementation, deployer] = await Promise.all([read(registry, registryAbi, "getPresetTokenImpl", [presetId]), read(registry, registryAbi, "createDeployer")]);
  const token = addressOfCoin({ requestId, presetId, maker, implementation, deployer }), params = await paramsFor(token, maker, requestId);
  const until = Math.floor(Date.now() / 1000) + 1800;
  await send(core, coreAbi, "createToken", await signCreation({ chainId, maker, presetId, requestId, until, name, symbol, raise: RAISE, money, params }));
  return token;
}

// 1. A coin that lives
function first(coin) {
  // Somebody who closed the page half way, or said no in their wallet, goes on with the same coin.
  const half = (what) => mine().find(({ begun, ...each }) => !begun && (!what || Object.keys(what).every((key) => each[key] === what[key]))), started = half();
  const [name, nameLabel] = field("Name", { value: started?.name ?? "First Night", maxLength: 40 }), [symbol, symbolLabel] = field("Symbol", { value: started?.symbol ?? "FIRST", maxLength: 10 });
  const progress = el("div");
  const go = button("Make it, and buy it all", async () => {
    const next = steps(progress, ["Make the coin", "Get test dollars", "Allow OpenFour to take them", "Buy the whole sale, so that it graduates to PancakeSwap", "Begin its trial"]);
    next();
    const maker = await connectWallet(), what = { maker, name: name.value, symbol: symbol.value }, old = half(what), token = old?.token ?? await create(what, BigInt(network.standard));
    keep({ token, ...what });
    const has = (functionName, ...args) => read(money, tokenAbi, functionName, [maker, ...args]);
    const sold = old && await client.simulateContract({ account: maker, address: book, abi: bookAbi, functionName: "begin", args: [token] }).then(() => true, () => false);
    next(); if (!sold && await has("balanceOf") < RAISE * 2n) await send(money, tokenAbi, "mint", [maker, RAISE * 2n]);
    next(); if (!sold && await has("allowance", core) < RAISE * 2n) await send(money, tokenAbi, "approve", [core, RAISE * 2n]);
    next(); if (!sold) await send(core, coreAbi, "buyByBudget", [token, RAISE * 2n, 0n, 0n, "0x"]);
    next(); await send(book, bookAbi, "begin", [token]);
    next();
    keep({ token, ...what, begun: true });
    coin.value = token;
    coin.dispatchEvent(new Event("input"));
    progress.append(el("p", "Your coin is ", el("code", token), ". Its trial has begun."));
  });
  return el("section.paper", el("h2", "I. A coin that lives"), el("p", "On Four.meme strangers would buy it. Here you do, with play money."),
    el(".two", nameLabel, symbolLabel), el("p", { style: { "margin-top": "18px" } }, go), progress);
}

// 2. The book
function second(coin) {
  const status = el("p"), progress = el("div");
  let timer;
  const look = async () => {
    clearTimeout(timer);
    go.hidden = true;
    const token = coin.value.trim();
    if (!token) return show(status, "The address of a coin you made.");
    if (!isAddress(token, { strict: false })) return show(status, "This is not an address.");
    const [{ maker, seen, line, vouch }, trial, { timestamp }] = await Promise.all([readCoin(client, book, getAddress(token)), read(book, bookAbi, "trial"), client.getBlock()]);
    const left = seen + Number(trial) - Number(timestamp); // by the chain's clock, because the contract goes by that
    if (!maker) return show(status, "This coin was not made here.");
    if (line) {
      const { lines, day } = await readBook(client, book), { alive } = lines[line - 1], wait = seen + day - Number(timestamp);
      show(status, `It is in the book, on line ${line}. `, vouch ? "It is an encore itself. " : "",
        alive ? "It was alive at the last roll call. Its record can stand behind one new coin."
          : wait > 0 ? `The next roll call it can answer is in ${clock(wait)}. If it is alive then, it can stand behind a new coin.` : "It is waiting for the next roll call.");
      if (!alive) timer = setTimeout(look, 1000 * Math.max(1, Math.min(5, wait)));
      return;
    }
    go.hidden = false;
    go.textContent = seen ? "Enter it" : "Begin its trial";
    go.disabled = seen > 0 && left > 0;
    show(status, !seen ? "Its trial has not begun." : left > 0 ? `Its trial ends in ${clock(left)}.` : "Its trial is over. If it lived, you can enter it.");
    if (left > 0 && seen) timer = setTimeout(look, 1000 * Math.min(5, left + 1));
  };
  const go = button("Enter it", async () => {
    const token = getAddress(coin.value.trim());
    await connectWallet();
    if (go.textContent !== "Enter it") { await send(book, bookAbi, "begin", [token]); return look(); }
    const next = steps(progress, ["Make your record: your wallet signs a message", "Save it to a file", "Put its public half into the book"]), about = { chainId, book, coin: token };
    next(); const record = recordFromSignature(await signMessage(recordMessage(about)), about);
    next(); save(`encore-${token.slice(2, 8)}.json`, recordToFile(record));
    next(); await send(book, bookAbi, "enter", [token, "0x" + bytesToHex(record.key)]);
    next(); await look();
    progress.append(el("p", "Keep the file to yourself. Whoever has it can use your record, and can tell which coin is yours. The same wallet can make it again by signing the same message."),
      el("p.small", "No file? The browser inside a wallet's app may not save any. ", button("Copy the record", async () => { await copy(recordToFile(record)); toast("Copied. Paste it where the page asks for your record."); }, "button.link"), " instead."));
  });
  coin.addEventListener("input", () => look().catch((error) => show(status, error.shortMessage ?? error.message)));
  look();
  return el("section.paper", el("h2", "II. The book"), el("label", "Your coin", coin), el("p", { style: { "margin-top": "14px" } }, status), el("p", go), progress);
}

// 3. The encore
function third() {
  const file = el("input", { type: "file", accept: ".json,application/json" }), pasted = el("input", { placeholder: "or paste it", autocomplete: "off", spellcheck: false, "aria-label": "Your record, pasted" }), progress = el("div");
  const [name, nameLabel] = field("Name", { value: "Second Night", maxLength: 40 }), [symbol, symbolLabel] = field("Symbol", { value: "SECOND", maxLength: 10 });
  const DAY = 86_400, mask = el("select", { name: "mask" }, [[30 * DAY, "falls in 30 days"], [7 * DAY, "falls in 7 days"], [365 * DAY, "falls in a year"], [600, "falls in ten minutes, to see it happen"], [0, "stays on"]].map(([value, text]) => el("option", { value }, text)));
  const [existing, existingLabel] = field(["Its address ", el("small", "from Four.meme's own answer, or of a coin that exists")], { placeholder: "0x…" });

  async function recordGiven() {
    const text = pasted.value.trim() || await file.files[0]?.text();
    if (!text) throw new Error("Choose your record file first, or paste the record.");
    const record = recordFromFile(text);
    if (record.chainId !== chainId || record.book !== book.toLowerCase()) throw new Error("This record is for another book.");
    return record;
  }
  /** Nobody may send a proof from a wallet that made one of the coins in the crowd: everybody would know whose proof it
   *  is. If the wallet in use did, the visitor is asked for another. */
  async function newWallet(record) {
    const { lines } = await readBook(client, book), at = lines.findIndex(({ token }) => token.toLowerCase() === record.coin), page = Math.floor(at / PAGE);
    if (at < 0) throw new Error("This record's coin is not in the book.");
    const facts = await Promise.all(lines.slice(page * PAGE, (page + 1) * PAGE).map(({ token }) => read(book, bookAbi, "facts", [token])));
    const isNew = (account) => !facts.some(([maker]) => maker === getAddress(account));
    if (!isNew(await connectWallet()) && !isNew(await chooseWallet(isNew))) throw new Error("This wallet made a coin that is in the book. Take a new one, or everybody will know who you are. In your wallet's window, press the account to pick another.");
  }
  /** A roll call that our coin was at, of the last day or two. If there is none, call one. */
  async function crowdFor(record) {
    for (let tries = 0; ; tries++) {
      const { lines, pages, day } = await readBook(client, book), line = lines.findIndex(({ token }) => token.toLowerCase() === record.coin);
      const { page, time } = pages[Math.floor(line / PAGE)], now = Number((await client.getBlock()).timestamp);
      if (lines[line].alive && now - time < 1.8 * day) return readCrowd(client, book, page, time);
      if (tries) throw new Error("Your coin was not alive at the roll call.");
      const { seen } = await readCoin(client, book, lines[line].token);
      if (now < seen + day) throw new Error(`The book looks at your coin again in ${clock(seen + day - now)}. Try then.`);
      await send(book, bookAbi, "rollCall", [BigInt(page)]);
    }
  }
  async function prove(record, token, next) {
    const call = await crowdFor(record), left = Number(mask.value);
    next();
    worker ??= helper("proof-worker.js");
    const { proof, mask: { round, seal } } = await worker.ask("prove", record, { chainId, book, keys: call.keys, living: call.living }, token, left && roundAt(Date.now() / 1000 + left));
    return { page: call.page, time: call.time, proof: "0x" + bytesToHex(proof), round, seal: "0x" + bytesToHex(seal) };
  }
  const toBook = (token, { page, time, proof, round, seal }) => send(book, bookAbi, "vouch", [token, BigInt(page), BigInt(time), proof, BigInt(round), seal]);
  const done = (token) => progress.append(el("p", "Done. ", el("a", { href: `#/coin/${token}` }, "See what a buyer sees")));

  let ahead; // a coin whose proof is in the book already, if making the coin itself did not work out
  const make = button("Make it, with a proof", async () => {
    const record = await recordGiven();
    await newWallet(record);
    const dated = Number(mask.value) > 0, coin = ahead ?? { name: name.value, symbol: symbol.value };
    const next = steps(progress, ["Find a fresh roll call", dated ? "Make the proof and the seal, in this page" : "Make the proof, in this page", dated && "Send both to the book", "Make the coin"].filter(Boolean));
    next();
    const token = await create(coin, BigInt(network.encore), async (token, maker, requestId) => {
      if (ahead) { next(); next(); next(); return "0x"; }
      const papers = await prove(record, token, next);
      next();
      if (!papers.round) return encodeParams(papers);
      await toBook(token, papers);
      ahead = { ...coin, requestId };
      next();
      return "0x";
    });
    ahead = undefined;
    next();
    done(token);
  });
  const vouch = button("Stand behind it", async () => {
    if (!isAddress(existing.value.trim(), { strict: false })) throw new Error("This is not an address.");
    const record = await recordGiven();
    await newWallet(record);
    const token = getAddress(existing.value.trim()), next = steps(progress, ["Find a fresh roll call", "Make the proof, in this page", "Send it to the book"]);
    next();
    const papers = await prove(record, token, next);
    next();
    await toBook(token, papers);
    next();
    done(token);
  }, "button.quiet");
  return el("section.paper", el("h2", "III. Encore"),
    el("p", "This has to come from a new wallet, one that never got money from the old one. The page asks for it. On a real network, use another browser and another connection, too."),
    el("p.small", "To try it out here, you can send the new wallet a little test BNB from the old one."),
    el(".two", el("div", { style: { display: "grid", gap: "8px" } }, el("label", "Your record", file), pasted), el("label", { style: { "align-content": "start" } }, "Your mask", mask)),
    el("p.small", { style: { "margin-top": "10px" } }, "A mask with a date falls by itself. From that day on everybody can see which coin was yours, and you cannot put it off. Buyers have a reason to like that."),
    el(".two", { style: { "margin-top": "22px" } }, el("div", el("h3", "Make a new coin"), el("form", { onsubmit: (event) => event.preventDefault() }, nameLabel, symbolLabel, el("p", make))),
      el("div", el("h3", "Or stand behind a coin made elsewhere"), el("form", { onsubmit: (event) => event.preventDefault() }, existingLabel, el("p", vouch)))),
    progress);
}

