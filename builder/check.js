#!/usr/bin/env node
/* Tests this copy of the kit: `node builder/check.js`. Prints one line per part, ok or what is wrong and what to do
 * instead, and exits 1 when a part fails. Changes nothing in the kit. */
"use strict";
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const KIT = path.join(__dirname, ".."), B = (f) => path.join(__dirname, f);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "trip-kit-"));
let bad = 0, altered = [];
const part = (name, instead, test) => { try { const note = test(); console.log(`ok     ${name}${note ? ` (${note})` : ""}`); }
  catch (e) { bad++; const why = String(e.stderr || "").split("\n").filter((l) => l.trim() && !/^\s+at /.test(l)).slice(0, 4).join(" ") || String(e.message).split("\n")[0];
    console.log(`BROKEN ${name}\n       ${why.slice(0, 300)}\n       Until it is fixed: ${instead}`); } };
const few = (list) => list.slice(0, 6).join(", ") + (list.length > 6 ? ` and ${list.length - 6} more` : "");
const run = (file, ...args) => cp.execFileSync(process.execPath, [B(file), ...args], { encoding: "utf8", timeout: 30000, stdio: ["ignore", "pipe", "pipe"] });
const must = (cond, why) => { if (!cond) throw new Error(why); };
const PLAN = ["plan", "tokyo:4,hakone:1,kyoto:4", "--in", "HND", "--out", "KIX", "--start", "2027-10-05"];

part("Node.js", "install Node.js 18 or newer", () => { must(+process.versions.node.split(".")[0] >= 18, `this is ${process.version}; the kit needs 18 or newer`); return process.version; });
part("kit files", "restore the files named (`git checkout -- <file>` in a git copy), or download the kit again", () => {
  const m = JSON.parse(fs.readFileSync(path.join(KIT, "MANIFEST.json"), "utf8")), files = Object.keys(m.outputs);
  const gone = files.filter((f) => !fs.existsSync(path.join(KIT, f)));
  const sha = (f) => require("crypto").createHash("sha256").update(fs.readFileSync(path.join(KIT, f))).digest("hex");
  const differ = files.filter((f) => !gone.includes(f) && m.outputs[f].sha256 && sha(f) !== m.outputs[f].sha256);
  altered = differ; const changed = differ.length ? `changed since the release: ${few(differ)}` : "";
  must(!gone.length, [`missing: ${few(gone)}`, changed].filter(Boolean).join("; ")); return `built ${m.built}`; });
part("route menu", "read data/spines.md", () => { const n = (run("route.js", "spines", "--nights", "12").match(/^\| \*{0,2}The |^\| /gm) || []).length; must(n > 5, "`spines` printed no routes"); });
part("plan and travel times", "add up the legs from data/corridors.md, showing the sum", () => { const t = run("route.js", ...PLAN); must(/Tokyo/.test(t) && /Kyoto/.test(t) && /Totals/i.test(t), "`plan` did not print the itinerary table and totals"); });
part("places to stay", "search data/inns.md and data/hotels.md", () => must(/\| Stay \|/.test(run("route.js", "stays", "kyoto")), "`stays kyoto` printed no table"));
part("route page as one file", "give the routes as tables", () => { const f = path.join(tmp, "route.html"); run("route.js", ...PLAN, "--page", f); const h = fs.readFileSync(f, "utf8"); must(h.includes("KIT_ROUTE") && h.includes("tokyo:4") && !/<script src=/.test(h), "the page came out without its route or its data"); return `${Math.round(h.length / 1024)} KB`; });
part("trip page", "hand over the itinerary table; it is the deliverable", () => { const f = path.join(tmp, "trip.html"); run("trip-page.js", ...PLAN.slice(1), "--out-file", f); must(/Kyoto/.test(fs.readFileSync(f, "utf8")), "the page came out empty"); });
part("restaurants and shops", "open guides/dining/index.md, then one city's page", () => { must(/^\| \*\*/m.test(run("places.js", "find", "--city", "kyoto", "--limit", "3")), "`find` printed no places"); const f = path.join(tmp, "trip.json"); fs.writeFileSync(f, run("places.js", "save", "--example")); run("places.js", "save", f, "--out", tmp); must(["ics", "kml"].every((x) => fs.readdirSync(tmp).some((n) => n.endsWith(x))), "`save` made no map or calendar file"); });
part("page and widget for walking around", "give them the page from `places.js save`", () => { const f = path.join(tmp, "walk.json"), out = path.join(tmp, "walk"); fs.writeFileSync(f, run("places.js", "save", "--example")); run("out-and-about.js", f, "--out", out, "--no-fetch"); const h = fs.readFileSync(path.join(out, "out-and-about.html"), "utf8"), w = fs.readFileSync(path.join(out, "near-me-now", "widget.js"), "utf8"); must(h.includes("Ace Hotel Kyoto") && !h.includes("/*DATA*/null"), "the page came out empty"); must(Buffer.byteLength(w) < 65536 && !/__[A-Z]+__/.test(w), "the widget is unfinished or too large"); });
fs.rmSync(tmp, { recursive: true, force: true });
if (altered.length) console.log(`CHANGED ${few(altered)}\n       Not as released. If nobody meant to change ${altered.length > 1 ? "them" : "it"}, restore ${altered.length > 1 ? "them" : "it"} first: git checkout -- <file>, or download the kit again.`);
console.log(bad ? `\n${bad} part${bad > 1 ? "s" : ""} broken. guides/if-something-breaks.md says how to repair this copy.` : altered.length ? "\nEverything tested here works, in a copy that is not as released." : "\nEverything works.");
process.exit(bad ? 1 : 0);
