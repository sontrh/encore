// Small helpers for building pages. Text always goes in as text, because names come from a chain anyone can write to.
export const $ = (selector, root = document) => root.querySelector(selector);

/** el("p.small", {onclick}, "text", child, ...) */
export function el(name, ...rest) {
  const [tag, ...classes] = name.split(".");
  const node = document.createElement(tag || "div");
  if (classes.length) node.className = classes.join(" ");
  const props = rest[0]?.constructor === Object ? rest.shift() : {};
  for (const [key, value] of Object.entries(props)) {
    if (key === "style") for (const [name, v] of Object.entries(value)) node.style.setProperty(name, v);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...rest.flat(9).filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

export const show = (node, ...children) => node.replaceChildren(...children.flat(9).filter(Boolean));
export const short = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;
export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const busy = (text) => el("p", el("span.wait"), text);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function clock(seconds) {
  const d = Math.floor(seconds / 86400), h = Math.floor((seconds % 86400) / 3600), m = Math.floor((seconds % 3600) / 60), s = Math.floor(seconds % 60);
  const parts = d ? [`${d} d`, h && `${h} h`] : h ? [`${h} h`, m && `${m} min`] : m ? [`${m} min`, s && `${s} s`] : [`${s} s`];
  return parts.filter(Boolean).join(" ");
}

export const date = (time) => new Date(time * 1000).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" });

let hide;
export function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(hide);
  hide = setTimeout(() => node.classList.remove("show"), 6000);
}

export function save(name, text) {
  const link = el("a", { href: URL.createObjectURL(new Blob([text], { type: "application/json" })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
/** Not every browser lets a page write to the clipboard. */
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); } catch { prompt("Copy this:", text); }
}

/** A button that is busy while its action runs, and says what went wrong. */
export function button(text, action, kind = "button") {
  const node = el(kind, { type: "button", onclick: async () => {
    node.disabled = true;
    try { await action(node); } catch (error) { toast(reason(error)); }
    node.disabled = false;
  } }, text);
  return node;
}

/** A worker as a set of functions. `on` gets what it says without being asked. */
export function helper(file, on = {}) {
  const worker = new Worker(new URL(file, document.baseURI), { type: "module" }), waiting = new Map();
  let last = 0;
  worker.onmessage = ({ data }) => {
    if (data.event) return on[data.event]?.(data.detail);
    const { resolve, reject } = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error === undefined) resolve(data.result);
    else reject(new Error(data.error));
  };
  worker.onerror = (event) => { for (const { reject } of waiting.values()) reject(new Error(event.message || "This browser cannot run that part of the page.")); waiting.clear(); };
  return {
    ask: (name, ...args) => new Promise((resolve, reject) => { waiting.set(++last, { resolve, reject }); worker.postMessage({ id: last, name, args }); }),
    stop: () => worker.terminate(),
  };
}

/** A coin's bill on the wall: its name, its maker, a bulb that says whether it lives, and how full its pool is. */
export function poster({ symbol, maker, token, mine, face, move }, { level, lit } = {}) {
  return el(`li.poster${mine ? ".mine" : ""}${lit ? ".lit" : ""}`, { "data-token": token, title: `${symbol}\n${token}\nmade by ${maker}` },
    face === undefined ? el("span.bulb") : el("span.crest", logo(face), change(move)), el("b", symbol), el("code", short(maker)),
    level !== undefined && el("span.pool", el("i", { style: { "--level": level } })));
}

const ACROSS = 21; // logos in a row of coins.webp, in the order of js/on-trial.json
export const logo = (face) => el("span.face", { style: { "--x": face % ACROSS, "--y": Math.floor(face / ACROSS) } });
/** Up or down, against the average since the trial began. */
function change(move) {
  if (move === undefined) return null;
  const parts = Math.abs(move * 100), text = `${parts.toFixed(parts < 9.95 ? 1 : 0)}%`, still = text === "0.0%";
  return el(`span.move${still ? "" : move > 0 ? ".up" : ".down"}`, { title: "its price now, against its average since the trial began" }, still ? text : `${move > 0 ? "▲" : "▼"} ${text}`);
}

/** Reads the prices again every 20 seconds, for as long as the wall is on the screen. `read` gives { token: move }. */
export function follow(wall, read) {
  const again = () => setTimeout(async () => {
    if (!wall.offsetParent) return; // the visitor went to another part of the page
    const moves = document.hidden ? undefined : await read().catch(() => undefined);
    for (const node of moves ? wall.querySelectorAll("[data-token]") : []) {
      const old = node.querySelector(".move"), now = change(moves[node.dataset.token]);
      if (!old || !now || old.textContent === now.textContent) continue;
      now.classList.add("fresh");
      old.replaceWith(now);
    }
    again();
  }, 20_000);
  again();
}

/** What the contracts' refusals mean. */
const REASONS = {
  AlreadyEntered: "This coin is in the book already.",
  AlreadyVouched: "Somebody stands behind this coin already.",
  BadDate: "A mask can fall within a year from now, not later and not in the past.",
  BadKey: "This key is not usable, or it is in the book already.",
  BadProof: "The proof does not check out.",
  BadSeal: "This seal has the wrong length.",
  CannotStore: "There was not enough gas to store the proof.",
  CoreErrRequestExpired: "Took too long. Try again.",
  CrowdTooSmall: "Fewer than 16 living coins on this page: no crowd to hide in.",
  MoneyNotAccepted: "The book does not take coins that trade in this money.",
  NoPool: "This coin has not graduated: it has no pool on PancakeSwap.",
  NoRecord: "This kind of coin needs somebody with a record behind it.",
  NotAlive: "This coin did not live: over the trial its pool had too little money in it, or most of the coins.",
  NotYourCoin: "Only the wallet that made this coin can do that.",
  OldRollCall: "That roll call is too old.",
  RecordUsed: "This record stands behind another coin. One living coin, one encore.",
  TooEarly: "The trial is not over.",
  UnknownCoin: "Not a coin that was made on Four.meme.",
  WrongSecret: "This is not the secret behind any coin.",
  "does not open": "It does not open the seal. Only the number of the right day does, and nobody has that yet.",
};
export const reason = (error) => {
  const name = error?.walk?.((e) => e?.data?.errorName)?.data?.errorName ?? Object.keys(REASONS).find((key) => error?.message?.includes(key));
  return REASONS[name] ?? error?.shortMessage ?? error?.message ?? String(error);
};
