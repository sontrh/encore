// The slow parts, away from the page: making a proof and the seal of a mask, checking both, and taking a mask off.
import { checkVouch, FOR_EVER, vouchFor } from "../js/book.js";
import { fetchSignature } from "../js/drand.js";
import { maskUntil, takeOff, willFall } from "../js/mask.js";

const acts = {
  /** @param round  of drand, or 0 for a mask that stays on */
  prove(record, call, token, round) {
    const mask = round ? maskUntil(round, record, call, token) : FOR_EVER;
    return { proof: vouchFor(record, call, token, mask), mask };
  },
  check: ({ proof, mask }, call, token) => checkVouch(call, token, proof, mask),
  willFall,
  /** Waits for nobody: once the round is out, the secret is anybody's. */
  takeOff: async (papers, place, keys) => takeOff(papers, place, keys, await fetchSignature(papers.mask.round)),
};

onmessage = async ({ data: { id, name, args } }) => {
  try { postMessage({ id, result: await acts[name](...args) }); } catch (error) { postMessage({ id, error: error.message }); }
};
