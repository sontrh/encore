// The other thread of "Try it": keys and proofs are made here, and the node is asked from here.
import { connect } from "../js/chain.js";
import { lookAhead } from "../js/ahead.js";
import list from "../js/on-trial.json" with { type: "json" };

const client = connect(56, undefined, 8_192);
let ahead;

const acts = {
  async open(mine) {
    ahead = await lookAhead(client, list, { mine });
    const { coins, dead, crowd, enterAt, rollAt } = ahead;
    return { coins, dead: dead?.symbol, crowd, enterAt, rollAt };
  },
  encore: (i, symbol, days) => ahead.encore(i, symbol, days),
  willFall: () => ahead.willFall(),
  cheat: (name) => ahead.cheat(name),
  question: () => ahead.question(),
  moves: () => ahead?.moves(),
};

let line = Promise.resolve();
onmessage = ({ data: { id, name, args } }) => {
  const work = async () => acts[name](...args);
  const answer = (done) => done.then((result) => postMessage({ id, result }), (error) => postMessage({ id, error: error.shortMessage ?? error.message }));
  if (name === "moves") answer(work()); // nobody waits for these, and they hold up nobody
  else line = answer(line.then(work));
};
