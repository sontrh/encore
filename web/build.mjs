#!/usr/bin/env node
// Builds the site into dist/. Run `forge build` first: the rehearsal uses the compiled contracts.
import { build } from "esbuild";
import fs from "node:fs";

const here = (path) => new URL(path, import.meta.url).pathname;
const code = (file) => JSON.parse(fs.readFileSync(here(`../out/${file}.sol/${file}.json`))).bytecode.object;
fs.writeFileSync(here("contracts.json"), JSON.stringify({ book: code("EncoreBook"), module: code("EncoreModule"), standIn: code("StandIn") }));

fs.rmSync(here("../dist"), { recursive: true, force: true });
await build({
  entryPoints: ["main.js", "rehearsal-worker.js", "proof-worker.js", "try-worker.js"].map(here), outdir: here("../dist"), bundle: true, splitting: true, format: "esm",
  minify: true, target: "es2022", chunkNames: "code/[name]-[hash]", define: { global: "globalThis" }, logLevel: "warning",
  plugins: [{
    // A test can point the site at a local chain: NETWORKS=file.json
    name: "networks",
    setup: ({ onLoad }) => process.env.NETWORKS && onLoad({ filter: /networks\.json$/ }, () => ({ contents: fs.readFileSync(process.env.NETWORKS, "utf8"), loader: "json" })),
  }],
});
for (const file of ["index.html", "style.css", "logo.svg", "card.jpg", "mask.svg", "coins.webp", "fonts"]) fs.cpSync(here(file), here(`../dist/${file}`), { recursive: true });
