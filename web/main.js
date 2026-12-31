// Which part of the page to show. Each part loads its code when it is first needed.
import { $, reason, toast } from "./ui.js";

const views = [...document.querySelectorAll("[data-view]")];
let leave;

/** If the site was updated while this page was open, the parts that it has not loaded yet have other names by now. */
function renewed({ message }) {
  if (!/dynamically imported module|Importing a module script failed/i.test(message) || Date.now() - sessionStorage.getItem("renewed") < 60_000) return false;
  sessionStorage.setItem("renewed", Date.now());
  location.reload();
  return true;
}

async function route() {
  leave?.();
  leave = undefined;
  const [, name = "", argument] = location.hash.split("/"), view = name || "home";
  if (!views.some(({ id }) => id === view)) return location.replace("#/");
  views.forEach((node) => { node.hidden = node.id !== view; });
  document.querySelectorAll("nav a").forEach((link) => link.toggleAttribute("aria-current", link.hash === `#/${name}`));
  scrollTo(0, 0);
  try {
    if (view === "try") leave = (await import("./try.js")).startTrying($("#try-page"));
    if (view === "rehearsal") leave = (await import("./rehearsal.js")).startRehearsal($("#play"));
    if (view === "coin") await (await import("./coin.js")).coinPage($("#coin-page"), argument);
    if (view === "book") await (await import("./book.js")).bookPage($("#book-page"));
    if (view === "live") await (await import("./live.js")).livePage($("#live-page"));
    if (view === "makers") await (await import("./makers.js")).makersPage($("#makers-page"));
  } catch (error) {
    if (!renewed(error)) toast(reason(error));
  }
}

$("#wallet").addEventListener("click", async () => {
  try {
    const { address, chooseWallet, connectWallet } = await import("./wallet.js");
    await (address() ? chooseWallet : connectWallet)();
  } catch (error) {
    toast(reason(error));
  }
});
window.addEventListener("hashchange", route);
route();
