#!/usr/bin/env node
/* trip-page.js — draws a finished plan as one self-contained web page. Dependency-free Node, beside route.js.
 *
 *   node builder/trip-page.js "tokyo:5,hakone:1,kyoto:5,nara:1" --in HND --out KIX --start 2027-10-20 \
 *     --stay "tokyo=K5|The Okura" --stay "hakone=Gora Kadan" --out-file japan-trip-plan.html
 *
 * Every leg, night, date, check and total comes from route.js; this file works out no time of its own. The look comes
 * from guides/trip-visual-template.html, read when the command runs: its <style> and its outline of Japan are used as they
 * stand, so the design has one owner. Map points come from guides/trip-visual-stops.json, and
 * stays from builder/shortlist.json. The page asks for nothing from the network: inn photos are fetched here, while
 * the page is being made, and stored inside it. With no network the cards simply have no photos.
 */
"use strict";
const fs = require("fs"), path = require("path"), { execFile } = require("child_process");

const USAGE = `usage: node builder/trip-page.js "<stops>" ["<a second version>"] --in HND --out KIX [options]
  "<stops>"               the route as route.js takes it: "tokyo:5,hakone:1,kyoto:5" (2r = two room-only nights)
  --in, --out CODE        arrival and departure airports; left out, route.js picks the nearest and the page says "assumed"
  --start YYYY-MM-DD      the first night; fills in the dates
  --title "..."           the page's title
  --stay "place=A|B"      the chosen stay, then the alternate; once per stop; a second visit is "tokyo@2=..."
  --watch "a>b=..."       one sentence of warning inside the journey from a to b
  --no-photos             leave the inn photos out (a much smaller file)
  --out-file FILE.html    where to write it (default japan-trip-plan.html)`;

const fail = (m) => { throw new Error(m); };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const r1 = (x) => Math.round(x * 10) / 10;

const DIR = process.env.KIT_BUILDER_DIR ? path.resolve(process.env.KIT_BUILDER_DIR) : __dirname, GUIDES = path.join(DIR, "..", "guides");
function read(file) {
  if (!fs.existsSync(file)) fail(`missing file ${path.relative(process.cwd(), file) || file} — this command needs the whole kit folder, not builder/ alone`);
  return fs.readFileSync(file, "utf8");
}
const readJson = (file) => { const t = read(file); try { return JSON.parse(t); } catch (e) { return fail(`${path.basename(file)} is not valid JSON`); } };
let R = null;   // route.js, loaded in main() so that a missing file gets a plain message

/* ───────────── 1. the command line ───────────── */
function parseArgs(argv) {
  const o = { plans: [], stays: [], watches: [], photos: true, file: "japan-trip-plan.html" };
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i], inline = null;
    if (!a.startsWith("--")) { if (/^-/.test(a)) fail(`unknown option ${a}\n${USAGE}`); o.plans.push(a); continue; }
    const m = /^(--[a-z-]+)=([\s\S]*)$/.exec(a); if (m) { a = m[1]; inline = m[2]; }
    const val = () => { const v = inline != null ? inline : argv[++i]; if (v == null || v === "" || (inline == null && /^--/.test(v))) fail(`${a} needs a value\n${USAGE}`); return v; };
    if (a === "--help") o.help = true;
    else if (a === "--in") o.in = val().toUpperCase();
    else if (a === "--out") o.out = val().toUpperCase();
    else if (a === "--start") o.start = parseDate(val());
    else if (a === "--title") o.title = val();
    else if (a === "--stay") o.stays.push(val());
    else if (a === "--watch") o.watches.push(val());
    else if (a === "--no-photos") o.photos = false;
    else if (a === "--out-file") o.file = val();
    else fail(`unknown option ${a}\n${USAGE}`);
  }
  if (o.help) return o;
  if (!o.plans.length) fail(`give the route as a stop list\n${USAGE}`);
  if (o.plans.length > 3) fail(`${o.plans.length} routes given; three is the most one page holds. Put the whole stop list inside one pair of quotes`);
  if (!/\.html?$/i.test(o.file)) fail(`--out-file takes a file name ending in .html, not "${o.file}"`);
  const dir = path.dirname(path.resolve(o.file)); if (!fs.existsSync(dir)) fail(`--out-file: there is no folder ${dir}`);
  return o;
}
function parseDate(s) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + "T00:00:00Z") : null;
  if (!d || isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) fail(`--start takes a real date as YYYY-MM-DD, not "${s}"`);
  return d;
}
/* "tokyo@2=K5|The Okura" → {loc, visit, names} */
function parseStay(s) {
  const i = s.indexOf("="); if (i < 1) fail(`--stay takes "place=Chosen|Alternate", not "${s}"`);
  const key = s.slice(0, i).trim(), m = /^(.*?)(?:[@#](\d+))?$/.exec(key);
  const names = s.slice(i + 1).split("|").map((x) => x.trim()); if (!names.some(Boolean)) fail(`--stay "${key}=" names no stay`);
  return { key, loc: R.resolveLoc(m[1]), visit: +(m[2] || 1), names };
}
function parseWatch(s) {
  const m = /^([^>=]+)>([^=]+)=([\s\S]+)$/.exec(s); if (!m) fail(`--watch takes "place>place=one sentence", not "${s}"`);
  const end = (x) => { const c = x.trim().toUpperCase(); return R.AIRPORT[c] ? c : R.resolveLoc(x.trim().replace(/[@#]\d+$/, "")); };
  return { from: end(m[1]), to: end(m[2]), text: m[3].trim(), used: false, raw: s };
}

/* ───────────── 2. stays: names matched to the shortlist, then to the whole catalogue ───────────── */
/* an exact name (or an inn's slug) matches anywhere; part of a name matches only inside the stop's own place, and only
 * when it points at one stay. An inn that is in the catalogue but not on the shortlist is known too, without a price.
 * Anything else is printed as given, with a map search and no facts beside it. */
const plainName = (s) => norm(s).replace(/([aeiou])\1/g, "$1").replace(/ou/g, "o");   // Bessou, Bessoo and Bessō are one word
let CATALOGUE = null;
function fromCatalogue(name, loc) {
  if (!CATALOGUE) { const f = path.join(DIR, "..", "catalog", "catalog.json"); try { const c = JSON.parse(fs.readFileSync(f, "utf8")); CATALOGUE = c.inns || c; } catch (e) { CATALOGUE = []; } }
  const at = R.coord(loc), away = (i) => (at && i.geo ? R.km(at, [i.geo.lat, i.geo.lng]) : 999), place = new Set(plainName(R.short(loc)).split(" "));
  const bare = (s) => plainName(s).split(" ").filter((w) => !GENERIC.has(w) && !place.has(w)).join(" "), n = plainName(name), b = bare(name);
  const same = CATALOGUE.filter((i) => plainName(i.name) === n || i.slug === norm(name).replace(/ /g, "-")), near = same.length ? same : b ? CATALOGUE.filter((i) => away(i) < 40 && bare(i.name) === b) : [];
  if (near.length !== 1) return null;
  const i = near[0], here = away(i) < 40;
  return { inn: true, name: i.name, loc: here ? loc : null, town: here ? "" : i.location, map: (i.links || {}).map, about: i.url, price: "", slug: i.slug };
}
const GENERIC = new Set(["the", "hotel", "ryokan", "inn", "onsen", "and", "by", "at", "in", "of"]);
function matchStay(name, loc, notes) {
  const S = R.SHORTLIST || {}, n = norm(name);
  const all = (S.inns || []).map((i) => ({ inn: true, town: R.short(i.loc), name: i.name, loc: i.loc, map: i.map, about: i.url, price: i.band, slug: i.slug, slugN: norm(i.slug) }))
    .concat((S.hotels || []).map((h) => ({ inn: false, town: R.short(h.city), area: h.area, name: h.name, loc: h.city, map: h.map, about: h.site, price: h.rate })));
  const exact = all.filter((s) => norm(s.name) === n || s.slugN === n);
  let hit = exact.find((s) => s.loc === loc) || exact[0];
  if (!hit) hit = fromCatalogue(name, loc);
  if (!hit) {
    const place = new Set(norm(R.label(loc)).split(" ")), words = n.split(" ").filter((w) => w && !GENERIC.has(w) && !place.has(w));
    const near = words.length ? all.filter((s) => s.loc === loc && words.every((w) => norm(s.name).split(" ").includes(w))) : [];
    if (near.length === 1) hit = near[0];
    else if (near.length > 1) notes.push(`"${name}" could be ${near.map((s) => s.name).join(" or ")}; printed as given. Use the full name to get its link and price.`);
    else notes.push(`"${name}" is not on the shortlist for ${R.label(loc)}; printed as given, with a map search for a link and its price and meals marked as not known.`);
  }
  if (!hit) return { name, known: false, inn: R.isInnKind((R.placeOf(loc) || {}).kind),
    map: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name}, ${R.short(loc)}, Japan`)}` };
  if (hit.loc !== loc) notes.push(`${hit.name} is in ${hit.town}, but the stop is ${R.label(loc)}: the times are to ${R.label(loc)}.`);
  return Object.assign({ known: true, elsewhere: hit.loc !== loc ? hit.town : "" }, hit);
}
/* where it is, in words, so that the card still says so where the links are blocked: "Marunouchi, Tokyo" */
const areaOf = (s) => (s && s.area && !s.area.includes("↔") ? s.area.replace(/\([^)]*\)/g, "").split(/,| — | \/ /)[0].trim() : "");
const whereText = (s, place) => (s.elsewhere ? `${s.elsewhere} (travel times are to ${place})` : areaOf(s).includes(place) ? areaOf(s) : [areaOf(s), place].filter(Boolean).join(", "));
const COMMAS = (s) => s.replace(/\d{4,}/g, (d) => d.replace(/\B(?=(\d{3})+$)/g, ","));
const placeWord = (s) => (s.inn ? "inn" : "hotel");
/* the shortlist's band, or null where it holds no figure */
const band = (s) => (/\d/.test(s.price || "") ? COMMAS(s.price.replace(/ · /g, ", ").replace(/–/g, "\u2060–\u2060")) : null);
function priceText(s) {
  if (!s.known) return `Meals and price not known yet; ask the ${placeWord(s)}`;
  const t = band(s); if (!t) return `Price not known yet; ask the ${placeWord(s)}`;
  return /^\$[\d,]+(\u2060–\u2060[\d,]+)?$/.test(t) ? `${t} a night for two` : `${t}; a night for two`;
}
const mealText = (s) => (s.inn ? "dinner and breakfast" : "room only");

/* ───────────── 3. one plan: route.js's figures, plus the stays ───────────── */
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const addDays = (start, n) => new Date(+start + n * 864e5);
const day = (start, n) => { const d = addDays(start, n); return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)}`; };
const baseKind = (loc) => (R.placeOf(loc) || {}).kind || "city";
function makePlan(spec, o, stays, notes) {
  const stops = R.parseStops(spec); if (!stops.length) fail("the stop list is empty");
  const seen = {};
  stops.forEach((st) => {
    if (st.nights < 1) fail(`${R.label(st.loc)}:0 — a stop needs at least one night`);
    st.visit = seen[st.loc] = (seen[st.loc] || 0) + 1;
    const g = stays.find((s) => s.loc === st.loc && s.visit === st.visit); if (g) g.used = true;
    const names = g ? g.names : st.inn ? [st.name.split(" · ")[0]] : [];
    st.stay = names[0] ? matchStay(names[0], st.loc, notes) : null;
    st.alts = names.slice(1).filter(Boolean).map((x) => matchStay(x, st.loc, notes));
    /* route.js counts a stop that names an inn as an inn night, and a room-only night as one with no inn dinner */
    if (st.stay && st.stay.known) { if (st.stay.inn) st.kind = "inn"; else if (st.kind !== "city") st.roomOnly = true; }
    st.meal = st.roomOnly ? "room only" : st.stay && st.stay.known ? mealText(st.stay) : "";
    /* the colour: an inn, a city, or a small town where they do not sleep at an inn */
    st.look = (st.stay && st.stay.known ? st.stay.inn : R.isInnKind(st.kind)) && !st.roomOnly ? "inn" : baseKind(st.loc) === "city" ? "city" : "town";
  });
  const P = R.buildPlan(stops, { in: o.in, out: o.out, start: o.start });
  const text = R.printPlan(P, P.opt);
  let night = 1;
  stops.forEach((st) => { st.from = night; night += st.nights; st.to = night - 1;
    st.dates = !o.start ? "" : st.nights === 1 ? day(o.start, st.from - 1) : `${day(o.start, st.from - 1)} – ${day(o.start, st.to)}`; });
  P.totalsLine = (/^\*\*Totals:\*\* (.+)$/m.exec(text) || [])[1] || "";
  P.carPlaces = [...new Set(stops.map((s) => s.loc))].filter((l) => R.placeOf(l).car).map(R.short);
  P.names = [...new Set(stops.map((s) => R.short(s.loc)))].join(", ");
  return P;
}
/* route.js prints 2h45; the page spells the same figure out */
const words = (h) => R.hm(h).replace(/^(\d+)h(\d+)?$/, (_, H, M) => `${H} hr${M ? ` ${+M} min` : ""}`);
const modeText = (m) => String(m).replace(/^car\/train/, "car or train").replace(/^car(?= \+|$)/, "car (rental or taxi)").replace(/^scenic/, "train").replace(/^shinkansen/, "Shinkansen");
/* What a journey is made on, in order: ["ferry", "train"]. A joined journey is read one half at a time, and a half that
 * mixes a bus or a boat with a train is read from the first sentence of its own record. "train" covers the Shinkansen as
 * soon as there is more than one kind. A taxi, or the inn's own car, counts as a taxi when the record starts or ends with it. */
const KINDS = [["taxi", /\btaxis?\b|\bcab\b|chauffeured car|\b(?:inn|hotel)(?:'s|-synced)?(?: free| courtesy)? (?:car|shuttle|pick-?up)|[+&] (?:inn |hotel |free |resort )*(?:shuttle|pick-?up)\b|\bhotel car\b|^shuttle to|(?:then|\+) (?:(?:the|a|an) )?(?:(?!airport|port)[^,.;→+]){0,45}\b(?:shuttle|car|drive)\b(?! ferry)|\bmin(?:-| by | )(?:car|cab)\b/gi], ["ferry", /ferry|jetfoil|ocean arrow|\bboat\b/gi], ["bus", /\bbus\b/gi],
  ["train", /shinkansen|ltd exp|limited express|\bJR\b|\bline\b|railway|\b(nozomi|kodama|hikari|sakura|mizuho|komachi|hayabusa|yamabiko|tsubasa|toki|hakutaka|kagayaki|tsurugi|hida|kamome|azusa|yufu)\b/gi]];
function kindsIn(text, mode, a, b) {
  if (/^(drive|car|flight|—)/.test(mode)) return [mode];
  let t = String(text || ""), back = /^Reverse of:/.test(t), was; t = t.replace(/^Reverse of:\s*/, "");
  do { was = t; t = t.replace(/\([^()]*\)/g, " "); } while (t !== was);
  t = t.split(/⚠|;| — (?=the |no |short |about |all|it )|\.\s+(?=[A-ZŌ'])| or the | variant| alternative/)[0].replace(/railway\/bus/gi, "railway").replace(/(?:\S+[- ]line|\S*express\w*|ltd exp '[^']+'|route) bus/gi, "bus").replace(/JR bus/g, "bus").replace(/line boat/gi, "boat").replace(/(bus|boat)\/taxi/gi, "$1").replace(/taxi or subway/gi, "").replace(/(taxi|shuttle|car)\/(inn |hotel |free )*(shuttle|pick-?up|taxi|car)\b/gi, "taxi");
  const [from, to] = back ? [b, a] : [a, b]; if (from && to && t.includes(`${to}→`) && !t.includes(`${from}→`)) back = !back;   // a record written from its far end
  const hit = []; KINDS.forEach(([k, re]) => { for (const m of t.matchAll(re)) hit.push([m.index, k]); });
  const list = hit.sort((x, y) => x[0] - y[0]).map((x) => x[1]).filter((k, i, all) => k !== all[i - 1] && (k !== "taxi" || i === 0 || i === all.length - 1));
  const main = /ferry|bus/.test(mode) ? mode : /shinkansen/.test(mode) ? "shinkansen" : "train", rest = list.filter((k) => k !== "taxi");
  if (!rest.length && list.length) list.splice(0, list.length, ...(hit[0][0] < 30 ? ["taxi"] : []), main, ...(hit[hit.length - 1][0] >= 30 ? ["taxi"] : []));
  else if (main === "shinkansen" && rest.length === 1) list.splice(list.indexOf("train"), list.includes("train") ? 1 : 0, "shinkansen");
  if (back) list.reverse();
  return list.length > 1 && (list.includes(main) || list.includes("train")) ? list : [mode];
}
function kindsOf(P, l) {
  if (l.estimated) return [];
  const home = l.kind === "in" ? P.stops[0].loc : P.stops[P.stops.length - 1].loc; let list = null;
  if (l.halves) list = l.halves.flatMap((h) => modeOnly(h.mode));
  else if (l.kind === "leg" && l.source !== "table") {
    const hub = (() => { try { return R.resolveLoc(l.source.replace(/^composed via /, "")); } catch (e) { return null; } })();
    const two = hub && [[l.from, hub], [hub, l.to]].map(([a, b]) => [R.leg(a, b), a, b]);
    if (two && two.every(([x]) => x && !x.estimated && x.source === "table")) list = two.flatMap(([x, a, b]) => kindsIn(x.text, x.mode, R.short(a), R.short(b)));
  } else if (l.kind === "leg") list = kindsIn(l.text, l.mode, R.short(l.from), R.short(l.to));
  else if (!/flight/.test(l.mode)) list = String(l.text || "").split(/ Then (?=[A-Z'~])/).flatMap((x, i) => kindsIn(x, i ? "train" : l.mode, i ? "" : R.short(home), ""));
  if (!list || !list.length) list = modeOnly(l.mode);
  if (l.kind === "in") list = list.slice().reverse();
  const others = list.filter((k) => k !== "taxi");
  if (new Set(others.map((k) => (k === "shinkansen" || k === "scenic" ? "train" : k))).size < 2) { const one = others.every((k) => k === others[0]) ? others[0] : l.mode;
    return [list[0] === "taxi" && "taxi", one, list[list.length - 1] === "taxi" && "taxi"].filter(Boolean); }
  return list.filter((k, i) => k !== "taxi" || i === 0 || i === list.length - 1).map((k) => (k === "shinkansen" || k === "scenic" ? "train" : k)).filter((k, i, all) => k !== all[i - 1]);
}
const modeOnly = (m) => String(m).split(" + ");
const joinWay = (k) => (k.length > 1 && k[k.length - 1] === "taxi" && k[0] !== "taxi" ? `${listWords(k.slice(0, -1), k.length > 2 ? ", then " : "")} and ${k[k.length - 1]}` : listWords(k, ", then "));
const listWords = (a, join) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")}${join}${a[a.length - 1]}`);
const wayWords = (kinds) => capital(joinWay(kinds.map(modeText)));
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const bits = (list, cls) => `<span class="bits${cls ? ` ${cls}` : ""}">${list.filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join("")}</span>`;
const isFly = (l) => !!l.flightH || /flight/.test(l.mode || "");
/* ───────────── 4. the map ───────────── */
/* a stop's point: the kit's own list first; for a place the list lacks, the same projection, measured off the list */
function pointFinder() {
  const raw = readJson(path.join(GUIDES, "trip-visual-stops.json")), by = {};
  Object.entries(raw).forEach(([k, v]) => { if (Array.isArray(v)) by[norm(k)] = v; });
  const listed = (loc) => { const s = norm(R.short(loc)); return by[s] || by[s.replace(/ onsen$/, "")] || by[norm(loc)] || (loc === "izu" ? by.shuzenji : null) || null; };
  const rows = Object.keys(R.PLACES).map((l) => ({ p: listed(l), c: R.coord(l) })).filter((x) => x.p && x.c);
  const solve = (ax) => { const A = [0, 1, 2].map(() => [0, 0, 0, 0]);   // least squares: x or y = a + b·lng + c·lat
    rows.forEach(({ p, c }) => { const v = [1, c[1], c[0], p[ax]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) A[i][j] += v[i] * v[j]; });
    for (let i = 0; i < 3; i++) { const d = A[i][i]; for (let j = 0; j < 4; j++) A[i][j] /= d; for (let k = 0; k < 3; k++) if (k !== i) { const f = A[k][i]; for (let j = 0; j < 4; j++) A[k][j] -= f * A[i][j]; } }
    return A.map((r) => r[3]); };
  const fit = rows.length > 10 ? [solve(0), solve(1)] : null;
  return (loc) => { const p = listed(loc); if (p) return { x: p[0], y: p[1], side: p[2] || "e" };
    const c = R.coord(loc); if (!c || !fit) return null; const [x, y] = fit.map((f) => r1(f[0] + f[1] * c[1] + f[2] * c[0])); return { x, y, side: "e" }; };
}
/* the short everyday name, for a map label or a band block */
const mapName = (loc) => R.short(loc).split(" / ")[0].replace(/ (Onsen|peninsula|island|valley)$/, "");
/* how wide a name sets in the bold sans, in ems; a little generous, since the reader's font may differ */
const ems = (s) => [...s].reduce((w, c) => w + (/[ijlI.,'’ ]/.test(c) ? 0.3 : /[ftr\-]/.test(c) ? 0.4 : /[mwMW]/.test(c) ? 0.9 : /[A-Z]/.test(c) ? 0.72 : 0.6), 0);
/* A label is a white pill in units of --k, its text 24 units high; for each side class, the box it covers relative to its
 * point. The same box is what gets drawn. */
const SIDES = ["e", "w", "n", "s", "ne", "nw", "se", "sw"], TALL = 31;
function labelBox(name, side) {
  const w = ems(name) * 24 + 18, x = side === "n" || side === "s" ? -w / 2 : side.includes("w") ? -(side === "w" ? 14 : 5) - w : side === "e" ? 14 : 5;
  const y = side === "e" || side === "w" ? -TALL / 2 : side.includes("n") ? -13 - TALL : 13;
  return [x, y, x + w, y + TALL];
}
const hits = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
function segHits(b, p, q) {   // does the segment p→q cross box b?
  let t0 = 0, t1 = 1; const d = [q[0] - p[0], q[1] - p[1]];
  for (const i of [0, 1]) { if (Math.abs(d[i]) < 1e-9) { if (p[i] < b[i] || p[i] > b[i + 2]) return false; continue; }
    let a = (b[i] - p[i]) / d[i], c = (b[i + 2] - p[i]) / d[i]; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false; }
  return true;
}
function fitBox(pts) {   // the template's rule A
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const W = Math.max((x1 - x0) / 0.82, (y1 - y0) / 0.82, 270), H = Math.max((y1 - y0) / 0.82, W / 1.5);
  /* centred on the stops, then slid so that it shows Japan and not open sea */
  const slide = (lo, hi, a, b, size) => { const c = (lo + hi) / 2 - size / 2; return size >= b - a ? (a + b) / 2 - size / 2 : Math.min(Math.max(c, a), b - size); };
  const X = slide(x0, x1, 8, 560, W), Y = slide(y0, y1, 10, 632, H);
  return [X, Y, X + W, Y + H];
}
/* where a label may sit: touching its dot on one of eight sides, or further off on a thin line */
const spots = (name) => { const w = ems(name) * 24 + 18, out = SIDES.map((s) => ({ s, b: labelBox(name, s), far: 0 }));
  [30, 50, 74, 102, 136, 175].forEach((r) => { for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, dx = Math.cos(a), dy = Math.sin(a), at = r + Math.min(Math.abs(dx) < 1e-6 ? 1e9 : w / 2 / Math.abs(dx), Math.abs(dy) < 1e-6 ? 1e9 : TALL / 2 / Math.abs(dy));
    out.push({ s: "", far: r, tip: [dx * r, dy * r], b: [dx * at - w / 2, dy * at - TALL / 2, dx * at + w / 2, dy * at + TALL / 2] }); } });
  return out; };
/* Choose a place for every label on one map: inside the frame, off the dots, off the route and off each other. Labels scale
 * with the frame, so where one cannot fit inside, the frame grows and all are placed again. */
function layout(pts, lines, frame) {
  let vb = frame, best = null;
  for (let round = 0; round < 8; round++) {
    const W = vb[2] - vb[0], k = W / 560, grow = (p, b) => [p.x + b[0] * k, p.y + b[1] * k, p.x + b[2] * k, p.y + b[3] * k];
    const own = pts.map((p) => spots(p.name).map((o) => { const b = grow(p, o.b), tip = o.far && [p.x + o.tip[0] * k, p.y + o.tip[1] * k], me = [p.x, p.y];
      let c = o.far ? 5 + o.far / 14 : o.s === p.side ? 0 : 1;
      pts.forEach((d) => { if (d === p) return; const gap = Math.hypot(d.x - p.x, d.y - p.y) / k, near = (r) => [d.x - r * k, d.y - r * k, d.x + r * k, d.y + r * k];
        if (hits(b, near(9))) c += 100; else if (hits(b, near(20))) c += 7;
        if (tip && segHits(near(Math.min(10, 0.5 * gap)), me, tip)) c += 60; });
      lines.forEach(([q, r]) => { if (segHits(b, q, r)) c += 45; else if (tip && !(q[0] === p.x && q[1] === p.y) && !(r[0] === p.x && r[1] === p.y) && cross(me, tip, q, r)) c += 6; });
      const m = 0.012 * W, out = Math.max(0, vb[0] + m - b[0], b[2] - vb[2] + m, vb[1] + m - b[1], b[3] - vb[3] + m); if (out > 0) c += 12 + 60 * out / W;
      return { b, c, tip, me, o }; }));
    const pair = (p, q) => (hits(p.b, q.b) ? 100 : 0) + (p.tip && segHits(q.b, p.me, p.tip) ? 80 : 0) + (q.tip && segHits(p.b, q.me, q.tip) ? 80 : 0) + (p.tip && q.tip && cross(p.me, p.tip, q.me, q.tip) ? 40 : 0);
    const total = (pick) => pick.reduce((s, j, i) => s + own[i][j].c + pick.reduce((n, h, g) => n + (g > i ? pair(own[i][j], own[g][h]) : 0), 0), 0);
    let top = null;
    for (let start = 0; start < 10; start++) {
      const pick = own.map((opts, i) => (start ? (start * 7 + i * 5) % opts.length : opts.reduce((b, x, j) => (x.c < opts[b].c ? j : b), 0)));
      for (let pass = 0; pass < 8; pass++) { let moved = false;
        own.forEach((opts, i) => { let b = pick[i], bc = Infinity; opts.forEach((x, j) => { if (x.c >= bc) return; let c = x.c; for (let g = 0; g < own.length && c < bc; g++) if (g !== i) c += pair(x, own[g][pick[g]]); if (c < bc - 1e-9) { bc = c; b = j; } }); if (b !== pick[i]) { pick[i] = b; moved = true; } });
        if (!moved) break; }
      const c = total(pick); if (!top || c < top.c - 1e-9) top = { c, pick };
    }
    const placed = top.pick.map((j, i) => own[i][j]), m = 0.012 * W;
    best = { vb, k, at: placed.map((p) => p.o), bad: placed.some((p, i) => p.c >= 45 || placed.some((q, j) => j > i && pair(p, q) >= 80)) };
    const need = placed.reduce((v, p) => [Math.min(v[0], p.b[0] - m), Math.min(v[1], p.b[1] - m), Math.max(v[2], p.b[2] + m), Math.max(v[3], p.b[3] + m)], vb), low = (need[2] - need[0]) / 1.5 - (need[3] - need[1]);
    if (low > 0) { need[1] -= low / 2; need[3] += low / 2; }
    if (need.every((v, i) => Math.abs(v - vb[i]) < 0.05 * k)) break;
    vb = need;
  }
  return best;
}
const cross = (a, b, c, d) => { const s = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
function mapPoints(P, find, notes) {
  const pts = [], seq = [], lines = [];
  P.stops.forEach((st) => { let p = pts.find((q) => q.loc === st.loc);
    if (!p) { const c = find(st.loc); if (!c) { notes.push(`${R.label(st.loc)} has no point on the map; it is left off it.`); seq.push(null); return; }
      p = Object.assign({ loc: st.loc, name: mapName(st.loc) }, c); pts.push(p); }
    seq.push(p); });
  for (let i = 1; i < seq.length; i++) if (seq[i - 1] && seq[i]) lines.push([[seq[i - 1].x, seq[i - 1].y], [seq[i].x, seq[i].y]]);
  return { pts, seq, lines };
}
/* every version is drawn in one and the same frame, so that two maps can be compared: the frame that holds them all */
function layMaps(plans, find, notes) {
  const M = plans.map((P) => mapPoints(P, find, notes)), all = M.flatMap((m) => m.pts); if (!all.length) return;
  let frame = fitBox(all);
  for (let i = 0; i < 6; i++) { M.forEach((m) => { m.fit = m.pts.length ? layout(m.pts, m.lines, frame) : null; });
    const u = M.reduce((v, m) => (m.fit ? [Math.min(v[0], m.fit.vb[0]), Math.min(v[1], m.fit.vb[1]), Math.max(v[2], m.fit.vb[2]), Math.max(v[3], m.fit.vb[3])] : v), frame);
    if (M.every((m) => !m.fit || m.fit.vb.every((x, j) => x === u[j]))) break; frame = u; }
  M.forEach((m, i) => { plans[i].map = m; });
  if (M.some((m) => m.fit && m.fit.bad)) notes.push("the map is crowded and a label may touch a line or another label; look at it before sending.");
}
function drawMap(P) {
  if (!P.map || !P.map.fit) return "";
  const { pts, seq, fit } = P.map, n = (v) => +v.toFixed(1);
  /* one polyline per run of legs drawn alike, sharing the stop they meet at: solid on the ground, dashed in the air */
  const legs = P.legs.filter((l) => l.kind === "leg"), runs = [];
  for (let i = 1; i < seq.length; i++) { const cls = isFly(legs[i - 1]) ? "rline fly" : "rline", a = seq[i - 1], b = seq[i]; if (!a || !b) continue;
    const last = runs[runs.length - 1]; if (last && last.cls === cls && last.end === a) { last.pts.push(b); last.end = b; } else runs.push({ cls, pts: [a, b], end: b }); }
  const poly = runs.map((r) => `<polyline class="${r.cls}" points="${r.pts.map((p) => `${p.x},${p.y}`).join(" ")}"/>`);
  const label = (p, o) => `<g transform="translate(${+p.x.toFixed(2)} ${+p.y.toFixed(2)})"><g class="pill">${o.tip ? `<path class="lead" d="M0 0L${n(o.tip[0])} ${n(o.tip[1])}"/>` : ""}<rect x="${n(o.b[0])}" y="${n(o.b[1])}" width="${n(o.b[2] - o.b[0])}" height="${TALL}" rx="5"/><text x="${n((o.b[0] + o.b[2]) / 2)}" y="${n(o.b[1] + 24)}">${esc(p.name)}</text></g></g>`;
  const v = fit.vb, vb = [v[0], v[1], v[2] - v[0], v[3] - v[1]].map((x) => +x.toFixed(2)).join(" ");
  return `<figure class="mapbox">
      <svg class="jm" viewBox="${vb}" style="--k:${+fit.k.toFixed(4)}" role="img" aria-label="${esc(`Route map: ${seq.filter(Boolean).map((p) => p.name).join(", then ")}.`)}">
        <use class="land" href="#jp-land"/>
        ${poly.concat(pts.map((p) => `<g class="dot"><circle cx="${p.x}" cy="${p.y}" r="7"/></g>`), pts.map((p, i) => label(p, fit.at[i]))).join("\n        ")}
      </svg>
    </figure>`;
}

/* ───────────── 5. the rest of the plan ───────────── */
/* Names under the strip of nights, written out in full. Each is centred under its own block, or lined up with one end of it
 * where the middle would run into a neighbour or off the edge; one that still has no room drops to a lower row and hangs from
 * the block by a line. The fewest rows in which no name meets another name or its line. W = the strip's width in pixels. */
function packNames(stops, d, W) {
  const items = stops.map((s) => { const x0 = (s.from - 1) / d * W, x1 = s.to / d * W, w = ems(mapName(s.loc)) * 14, m = (x0 + x1) / 2;
    return [{ at: "c", a: m - w / 2, line: m }, { at: "l", a: x0, line: m }, { at: "r", a: x1 - w, line: m }].map((o) => Object.assign(o, { b: o.a + w })).filter((o) => o.a >= 0 && o.b <= W); });
  const under = (hi, lo) => lo.line > hi.a - 3 && lo.line < hi.b + 3;   // the lower name's line passes the higher name
  const clash = (p, q) => (p.row === q.row ? p.a < q.b + 7 && q.a < p.b + 7 : p.row < q.row ? under(p, q) : under(q, p));
  for (let rows = 1; rows <= 8; rows++) { let steps = 0;
    const place = (i, got) => { if (i === items.length) return got; if (++steps > 40000) return null;
      for (let row = 1; row <= rows; row++) for (const o of items[i]) { const c = Object.assign({ row }, o); if (got.some((g) => clash(g, c))) continue; const r = place(i + 1, got.concat(c)); if (r) return r; }
      return null; };
    const got = place(0, []); if (got) return { rows, at: got }; }
  return { rows: items.length, at: items.map((it, i) => Object.assign({ row: items.length - i, at: "l" }, it[0])) };
}
const ROW = 16;   // nights in one row of the strip: more would crowd the dates on a phone
function drawNights(P, ctx) {
  const total = P.totals.nights, size = Math.ceil(total / Math.ceil(total / ROW)), rows = [];
  for (let at = 0; at < total; at += size) {
    const d = Math.min(size, total - at), months = [], cells = [];
    const stops = P.stops.filter((s) => s.to > at && s.from <= at + d).map((s) => ({ loc: s.loc, look: s.look + (s.stay || ctx.none ? "" : " open"), from: Math.max(1, s.from - at), to: Math.min(d, s.to - at) }));
    const wide = packNames(stops, d, 415), phone = packNames(stops, d, 328);
    stops.forEach((s) => { for (let n = s.from; n <= s.to; n++) { const on = ctx.start && addDays(ctx.start, at + n - 1);
      if (on && (n === 1 || on.getUTCDate() === 1)) months.push({ n, name: MONTHS[on.getUTCMonth()] });
      cells.push(`<span class="${s.look}${n === s.to ? " last" : ""}">${on ? on.getUTCDate() : at + n}</span>`); } });
    months.forEach((m, i) => { if ((months[i + 1] ? months[i + 1].n : d + 1) - m.n < 4) m.name = m.name.slice(0, 3); });   // a month with little room is shortened
    rows.push(`<div class="nights" style="--d:${d}">
        <div class="months">${ctx.start ? months.map((m) => `<span style="grid-column:${m.n}">${m.name}</span>`).join("") : `<span style="grid-column:1">Night${total > 1 ? "s" : ""}</span>`}</div>
        <div class="cells">${cells.join("")}</div>
        <div class="names" style="--rows:${wide.rows};--rows-s:${phone.rows}">${stops.map((s, i) => { const w = wide.at[i], p = phone.at[i];
    return `<span class="${w.at} ${p.at}s" style="--a:${s.from - 1};--b:${s.to};--w:${w.row};--s:${p.row}">${esc(mapName(s.loc))}</span>`; }).join("")}</div>
      </div>`);
  }
  const looks = new Set(P.stops.map((s) => s.look)), bare = (k) => P.stops.some((s) => s.look === k && !s.stay);
  const KEY = { city: bare("city") ? "City" : "City hotel", inn: "Ryokan, a traditional inn", town: bare("town") ? "Smaller town" : "Hotel in a smaller town" };
  return `<div role="img" aria-label="${esc(`Where you sleep each night: ${P.stops.map((s) => `${mapName(s.loc)} ${s.nights}`).join(", ")}.`)}">
      ${rows.join("\n      ")}</div>
      <p class="key">${["city", "inn", "town"].filter((k) => looks.has(k)).map((k) => `<span class="${k}">${KEY[k]}</span>`).join("")}${ctx.none || P.stops.every((s) => s.stay) ? "" : `<span class="${P.stops.find((s) => !s.stay).look} open">Not chosen yet</span>`}</p>`;
}
const endsOf = (P, l) => { const first = P.stops[0].loc, last = P.stops[P.stops.length - 1].loc, ap = (k) => `${R.AIRPORT[l.code].label}${P.opt[`${k}Default`] ? ", assumed" : ""}`;
  return l.kind === "in" ? [ap("in"), R.short(first), l.code, first] : l.kind === "out" ? [R.short(last), ap("out"), last, l.code] : [R.short(l.from), R.short(l.to), l.from, l.to]; };
const wayText = (P, l) => endsOf(P, l).slice(0, 2).join(" → ");
/* the totals, in words; a time nobody has researched is named, and never counted */
const openLegs = (P) => P.legs.filter((l) => l.estimated).map((l) => wayText(P, l));
const five = (h) => Math.max(h > 0 ? 5 : 0, Math.round((h * 60) / 5) * 5) / 60;   // as every journey is printed
const travelText = (P) => `${P.totals.unsourced ? "at least " : ""}${words(P.legs.filter((l) => !l.estimated).reduce((s, l) => s + five(l.h), 0))}`;
/* "4 train changes", or "5 changes of train, bus or plane": the noun is what they change between */
function changeWord(plans) {
  const k = new Set(plans.flatMap((P) => P.legs.filter((l) => l.x).flatMap((l) => kindsOf(P, l))).map((x) => (/shinkansen|train|scenic/.test(x) ? "train" : x === "flight" ? "plane" : x)).filter((x) => /^(train|bus|ferry|plane)$/.test(x)));
  const list = ["train", "bus", "ferry", "plane"].filter((x) => k.has(x));
  return list.length < 2 && list[0] ? { one: `${list[0]} change`, many: `${list[0]} changes` } : { one: `change${list.length ? ` of ${listWords(list, " or ")}` : ""}`, many: `changes${list.length ? ` of ${listWords(list, " or ")}` : ""}` };
}
const changesText = (P) => { const n = P.totals.changes, w = changeWord([P]); return n ? `${n} ${n === 1 ? w.one : w.many}` : ""; };
const movesOf = (P) => P.totals.checkins - 1;
const carText = (P) => (P.carPlaces.length ? `rental car for ${P.carPlaces.join(" and ")}` : "");
function drawNumbers(P) {
  const t = P.totals, open = openLegs(P);
  return `<p class="nums">${bits([plural(t.nights, "night"), `${travelText(P)} of travel`, t.connecting && `plus ${words(t.connecting)} connecting ${t.connectingFlights > 1 ? "flights" : "flight"} by way of Tokyo`, changesText(P),
    movesOf(P) && plural(movesOf(P), "hotel move"), carText(P)])}${open.length ? `
        <span class="unknown">Travel time not known yet, so not counted: ${open.map((x) => `<span class="nw">${esc(x)}</span>`).join("; ")}</span>` : ""}</p>`;
}
/* An airport journey is timed from a station, not from the hotel door: say which one, and what the record says to add. */
function airportNote(P, l) {
  const none = { at: "", more: "" }; if (l.kind === "leg" || l.estimated || l.source !== "table" || /^(car|drive)/.test(l.mode)) return none;
  const into = l.kind === "in", loc = P.stops[into ? 0 : P.stops.length - 1].loc, place = R.short(loc), t = String(l.text || ""), first = t.split(/\.\s/)[0];
  const m = /(?:^|[ '])([A-ZŌ][\wā-ū]+(?:[- ][A-ZŌ][\wā-ū]+)?) (?:Stn|Station)\b/.exec(first) || (/train|shinkansen|subway/.test(l.mode) && /([A-ZŌ][\wā-ū]+(?:-[A-ZŌ][\wā-ū]+)?)→(?!.*Airport→)/.exec(first));
  const st = m && norm(R.label(loc)).split(" ").some((w) => !GENERIC.has(w) && norm(m[1]).split(" ").includes(w)) ? m[1].replace(/^(From|JR) /, "") : "", add = (/hotel door add ~?(\d+(?:–\d+)? min)/i.exec(t) || [])[1];
  if (!st && !add) return none;
  return { at: st ? ` ${into ? "to" : "from"} ${st} Station` : "", more: add ? `Allow ${add} more ${into ? "to" : "from"} a hotel in ${place}.` : "" };
}
function drawLeg(P, l, watches, start, notes, carBack) {
  const [from, to, a, b] = endsOf(P, l), kinds = kindsOf(P, l), changes = l.x ? plural(l.x, "change") : kinds.some((k) => k === "drive" || k === "car" || k === "taxi") ? (kinds.some((k) => /train|shinkansen/.test(k)) ? "no train changes" : "") : "direct", note = airportNote(P, l);
  const via = !l.estimated && l.source !== "table" ? l.source.replace(/^composed /, "") : "";
  const facts = l.estimated ? ["Travel time not known yet"] : [wayWords(kinds), words(l.h) + note.at, changes, via];
  const halves = l.halves ? (l.kind === "in" ? l.halves.slice().reverse() : l.halves).map((h) => `${l.kind === "in" ? h.what.split(" → ").reverse().join(" → ") : h.what}, ${modeText(h.mode)}, ${words(h.h)}`)
    .concat(l.checkin ? [`check-in, ${words(l.checkin)}`] : []) : [];
  const w = watches.filter((x) => x.from === a && x.to === b); w.forEach((x) => { x.used = true; coldWords(x, P, l, start, notes); });
  return `<p class="leg"><span class="way">${esc(`${from} → ${to}`)}</span> ${bits(facts)}${halves.length ? `
      ${bits(halves, "more")}` : ""}${note.more ? `
      <span class="more">${esc(note.more)}</span>` : ""}${carBack ? `
      <span class="more">The rental car goes back before this journey. Ask the rental company if it can be left near ${esc(from)}.</span>` : ""}${w.map((x) => `
      <span class="watch"><b>Take care:</b> ${esc(x.text)}</span>`).join("")}</p>`;
}
/* snow and ice belong to winter: between mid-April and mid-November a line about them is questioned */
function coldWords(w, P, l, start, notes) {
  if (!start || !/\b(snow\w*|ice|icy|ices|frozen|freez\w*|blizzards?)\b/i.test(w.text)) return;
  const i = P.legs.filter((x) => x.kind === "leg").indexOf(l), n = l.kind === "in" ? 0 : l.kind === "out" ? P.totals.nights : P.stops[i].to, d = addDays(start, n), md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  if (md >= 415 && md <= 1115) notes.push(`CAUTION: the --watch line for ${wayText(P, l)} speaks of snow or ice, but they travel on ${day(start, n)}. Reword it to what is true on that date (keep the useful half, such as how often the train runs) and run this again.`);
}
const linksOf = (s) => [["map", "Map"], ["about", `About the ${placeWord(s)}`]].filter(([k]) => /^https:\/\//.test(s[k] || "")).map(([k, w]) => `<a href="${esc(s[k])}" target="_blank" rel="noopener">${w}</a>`);
function drawStop(st, ctx) {
  const s = st.stay, pics = (s && s.slug && ctx.photos[s.slug]) || [], even = !pics.sharp, links = s ? linksOf(s) : ctx.none ? [] : linksOf({ map: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${R.short(st.loc)}, Japan`)}` }), place = R.short(st.loc);
  const nights = plural(st.nights, "night"), when = st.dates || (st.nights === 1 ? `Night ${st.from}` : `Nights ${st.from}–${st.to}`);
  const facts = [s && whereText(s, place), when, st.dates && nights, st.meal];
  const alts = st.alts.map((x, i) => `
        <p class="alt">${i ? "Or" : "If full:"} ${esc([x.name, x.elsewhere && `in ${x.elsewhere}`, x.known && mealText(x), x.known ? band(x) || "price not known yet" : "meals and price not known yet"].filter(Boolean).join(", "))}${linksOf(x).length ? ` <span>${linksOf(x).join(" ")}</span>` : ""}</p>`).join("");
  return `<article class="stop ${st.look}${s || ctx.none ? "" : " open"}">
      <div class="sbody">
        <h3>${esc(s ? s.name : place)}</h3>
        <p class="facts">${bits(facts)}</p>
        <p class="price">${s ? esc(priceText(s)) : ctx.none ? "" : "No place to stay chosen yet"}</p>${links.length ? `
        <p class="links">${links.join(" ")}</p>` : ""}${alts}
      </div>${pics.length ? `
      <div class="pics n${pics.length}${even ? " even" : ""}">${pics.map((p, i) => `<img src="${p}" alt="${i ? "" : esc(s.name)}">`).join("")}</div>` : ""}
    </article>`.replace(/\n\s*<p class="price"><\/p>/, "");
}
/* In the second and third version, a stay or a journey that an earlier one already shows in full takes one line. */
const stayKey = (st) => JSON.stringify([st.loc, st.look, st.meal, st.stay && st.stay.name, st.alts.map((x) => x.name)]);
function drawSame(st) {
  const s = st.stay, place = R.short(st.loc);
  return `<p class="same ${st.look}"><b>${esc(s ? `${s.name}, ${s.elsewhere || place}` : place)}</b> ${bits([st.dates || (st.nights === 1 ? `Night ${st.from}` : `Nights ${st.from}–${st.to}`), st.dates && plural(st.nights, "night"), "as above"])}</p>`;
}
function drawPlan(P, name, ctx) {
  const legs = P.legs.slice(), out = [], none = P.stops.every((s) => !s.stay), map = drawMap(P), before = new Set(ctx.seen); let car = false;
  const leg = () => { const l = legs.shift(); if (!l) return; const k = kindsOf(P, l), html = drawLeg(P, l, ctx.watches, ctx.start, ctx.notes, car && k.length && k[0] !== "drive");
    if (k.length) car = k[k.length - 1] === "drive"; ctx.seen.add(html);
    const e = endsOf(P, l); out.push(before.has(html) && !/class="watch"/.test(html) ? `<p class="leg brief"><span class="way">${esc(`${e[0]} → ${e[1]}`)}</span> ${bits([l.estimated ? "travel time not known yet" : words(l.h), "as above"])}</p>` : html); };
  if (P.opt.in) leg();
  P.stops.forEach((st) => { const key = stayKey(st); out.push(before.has(key) ? drawSame(st) : drawStop(st, Object.assign({ none }, ctx))); ctx.seen.add(key); leg(); });
  return `<section class="plan">${ctx.many ? `
  <h2 class="pname">${esc(name)}</h2>` : ""}
  <div class="over${map ? "" : " nomap"}">
    <div>
      ${ctx.many ? "" : `${drawNumbers(P)}
      `}${drawNights(P, ctx)}${none ? `
      <p class="none">No places to stay chosen yet.</p>` : ""}
    </div>
    ${map}
  </div>
  <div class="itin">
    ${out.join("\n    ")}
  </div>
</section>`;
}
/* the kit's bands added up over the nights: a range when every stay has one, "at least" when some do not */
function priceSum(P) {
  let lo = 0, hi = 0; const open = [];
  P.stops.forEach((st) => { const b = st.stay && st.stay.known && band(st.stay), n = b ? [...b.matchAll(/\$([\d,]+)(?:\u2060–\u2060([\d,]+))?/g)].flatMap((m) => [m[1], m[2] || m[1]]).map((x) => +x.replace(/,/g, "")) : [];
    if (!n.length) { open.push(st.stay ? st.stay.name : R.short(st.loc)); return; } lo += Math.min(...n) * st.nights; hi += Math.max(...n) * st.nights; });
  if (!lo) return null;
  const f = (x) => String(x).replace(/\B(?=(\d{3})+$)/g, ",");
  return open.length ? [`At least $${f(lo)}`, `not counting ${listWords([...new Set(open)], " and ")}, price not known yet`] : [`$${f(lo)}${hi > lo ? `–${f(hi)}` : ""}`];
}
/* nights per place, for the places where the versions disagree */
function whereDiffers(plans) {
  const n = plans.map((P) => P.stops.reduce((m, s) => m.set(s.loc, (m.get(s.loc) || 0) + s.nights), new Map()));
  return (P) => { const mine = n[plans.indexOf(P)]; return [listWords([...mine].filter(([l, x]) => n.some((m) => m.get(l) !== x)).map(([l, x]) => `${mapName(l)}\u00a0${x}`), ", ")]; };
}
function drawTable(plans, names) {
  const cw = changeWord(plans), row = (label, f) => { const v = plans.map(f); return v.some((x) => x[0] && x[0] !== "0") ? `<tr><th scope="row">${label}</th>${v.map((x) => `<td>${esc(!x[0] || x[0] === "0" ? "None" : x[0])}${x[1] ? `<small>${esc(x[1])}</small>` : ""}</td>`).join("")}</tr>` : ""; };
  return `<table class="mx">
  <thead><tr><td></td>${names.map((n) => `<th scope="col">${esc(n)}</th>`).join("")}</tr></thead>
  <tbody>
    ${[row("Nights", (P) => [String(P.totals.nights)]), row("What differs, in nights", whereDiffers(plans)),
    row("Travel time", (P) => [travelText(P), openLegs(P).length ? `not counting ${openLegs(P).join("; ")}, not known yet` : P.totals.connecting ? `plus ${words(P.totals.connecting)} connecting by way of Tokyo` : ""]),
    row(capital(cw.many), (P) => [P.totals.changes ? String(P.totals.changes) : ""]), row("Hotel moves", (P) => [movesOf(P) ? String(movesOf(P)) : ""]),
    row("Inn nights", (P) => [String(P.stops.reduce((n, s) => n + (s.look === "inn" ? s.nights : 0), 0))]),
    row("Rental car", (P) => [P.carPlaces.length ? `For ${P.carPlaces.join(" and ")}` : ""]),
    plans.some(priceSum) ? row(`Places to stay, for two${plans.some((P) => P.stops.some((s) => s.look === "inn")) ? "<small>Inn nights include dinner and breakfast</small>" : ""}`, (P) => priceSum(P) || ["Not known yet"]) : ""].filter(Boolean).join("\n    ")}
  </tbody>
</table>`;
}
function drawFoot(plans, hasPhotos) {
  const priced = plans.some((P) => P.stops.some((s) => [s.stay].concat(s.alts).some((x) => x && x.known && band(x))));
  return `<p class="foot">${["Travel times are from door to door, unless the line names a station.", priced && "Prices are a guide, in US dollars.", hasPhotos && "Photos: ryokancatalog.com."].filter(Boolean).join(" ")}</p>`;
}

/* ───────────── 6. photos: fetched now and stored in the page, so the page itself asks the network for nothing ───────────── */
async function getUrl(url, most) {
  let buf = null;
  try { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (r.ok) buf = Buffer.from(await r.arrayBuffer()); } catch (e) { /* tried again below */ }
  /* curl reads the proxy settings of a cloud sandbox, which Node's fetch does not */
  if (!buf) buf = await new Promise((ok) => execFile("curl", ["-sfL", "--max-time", "8", url], { encoding: "buffer", maxBuffer: 4e6 }, (e, so) => ok(e ? null : so)));
  return buf && buf.length >= 500 && buf.length <= most ? buf : null;
}
async function getImage(url) {
  const buf = await getUrl(url, 400000); if (!buf) return null;
  const type = buf[0] === 0xff && buf[1] === 0xd8 ? "jpeg" : buf.toString("latin1", 1, 4) === "PNG" ? "png" : buf.toString("latin1", 8, 12) === "WEBP" ? "webp" : null;
  return type && `data:image/${type};base64,${buf.toString("base64")}`;
}
const SITE = "https://ryokancatalog.com";
/* The inn's own page on the catalogue lists its photos 1,000 pixels wide, each with its subject. The lead is the first bath or
 * room among those large enough to be shown large, then a view or the building (which is often only the gate), never food. */
async function largePhotos(slug) {
  const page = await getUrl(`${SITE}/inn/${encodeURIComponent(slug)}`, 2e6); if (!page) return null;
  const all = [...page.toString("utf8").matchAll(/<img src="(\/photo\/[\w-]+-(\d+)-[0-9a-f]+-)(?:1000|1800)\.webp" alt="[^"]*: (\w+)" width="(\d+)" height="(\d+)"/g)].map((m) => ({ url: `${SITE}${m[1]}1000.webp`, i: +m[2], tag: m[3], w: Math.min(1000, +m[4]), h: +m[5] * Math.min(1, 1000 / +m[4]) })).filter((p) => p.tag !== "food").sort((a, b) => a.i - b.i);
  const lead = [/bath|room/, /setting/, /./].map((re) => all.find((p) => re.test(p.tag) && p.w >= 760 && p.h >= 420)).find(Boolean); if (!lead) return null;
  const got = await Promise.all([lead].concat(all.filter((p) => p !== lead).slice(0, 2)).map((p) => getImage(p.url)));
  return got[0] && Object.assign(got.filter(Boolean), { sharp: true });
}
/* Where the large ones cannot be had, the list in the kit: three photos 400 pixels wide, shown small and side by side. */
async function loadPhotos(plans, notes) {
  const inns = [...new Map(plans.flatMap((P) => P.stops).filter((s) => s.stay && s.stay.slug).map((s) => [s.stay.slug, s.stay.name]))]; if (!inns.length) return {};
  const file = path.join(GUIDES, "trip-visual-photos.json"), list = fs.existsSync(file) ? readJson(file).photos || {} : {}, out = {}, miss = [];
  await Promise.all(inns.map(async ([slug, name]) => { const got = (await largePhotos(slug)) || (await Promise.all((list[slug] || []).filter((u) => u.startsWith(`${SITE}/`)).slice(0, 3).map(getImage))).filter(Boolean);
    if (got.length) out[slug] = got; else miss.push(name); }));
  if (miss.length) notes.push(`no photos could be fetched for ${miss.join(", ")}; the page is complete without them.`);
  return out;
}

/* ───────────── 7. the page ───────────── */
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function templateParts() {
  const t = read(path.join(GUIDES, "trip-visual-template.html")).replace(/<!--[\s\S]*?-->/g, "");   // its notes mention <style> too
  const css = /<style>([\s\S]*?)<\/style>/.exec(t), land = /<svg[^>]*>\s*<defs>\s*<path id="jp-land"[\s\S]*?<\/defs>\s*<\/svg>/.exec(t);
  if (!css || !land) fail("guides/trip-visual-template.html is not the template this command knows");
  return { css: css[1].replace(/\/\*[\s\S]*?\*\//g, "").replace(/\n\s*\n+/g, "\n"), land: land[0] };
}
async function main(argv) {
  const o = parseArgs(argv); if (o.help) return USAGE;
  ["route.js", "route-data.js", "route-builder-logic.js", "places.json", "shortlist.json"].forEach((f) => { if (!fs.existsSync(path.join(DIR, f)) && !(f === "route.js" && fs.existsSync(path.join(__dirname, f)))) fail(`missing file builder/${f} — this command needs the whole kit folder`); });
  R = require("./route.js");
  ["in", "out"].forEach((k) => { if (o[k] && !R.AIRPORT[o[k]]) fail(`unknown airport ${o[k]} (${R.AP_CODES.join(", ")})`); });
  const T = templateParts(), find = pointFinder(), notes = [], stays = o.stays.map(parseStay), watches = o.watches.map(parseWatch);
  stays.forEach((s, i) => { if (stays.findIndex((x) => x.loc === s.loc && x.visit === s.visit) !== i) fail(`--stay is given twice for ${s.key}; write the chosen stay and the alternate together: "${s.key}=Chosen|Alternate"`); });
  const plans = o.plans.map((spec) => makePlan(spec, o, stays, notes));
  stays.filter((s) => !s.used).forEach((s) => fail(`--stay ${s.key}: ${s.visit > 1 ? `the route has no visit ${s.visit} to ${R.label(s.loc)}` : `${R.label(s.loc)} is not a stop on this route`}`));
  const photos = o.photos ? await loadPhotos(plans, notes) : {};
  let names = plans.map((P) => P.names);
  if (new Set(names).size < names.length) names = plans.map((P) => P.stops.map((s) => `${R.short(s.loc)} ${s.nights}`).join(", "));
  const lengths = [...new Set(plans.map((P) => P.totals.nights))], many = plans.length > 1;
  const title = o.title || (o.start ? `Japan in ${MONTHS[o.start.getUTCMonth()]}` : "Trip to Japan");
  const end = o.start && addDays(o.start, lengths[0]), y0 = o.start && o.start.getUTCFullYear(), y1 = end && end.getUTCFullYear();
  const dates = !o.start ? "" : lengths.length > 1 ? `From ${day(o.start, 0)} ${y0}` : `${day(o.start, 0)}${y1 === y0 ? "" : ` ${y0}`} – ${day(o.start, lengths[0])} ${y1}`;
  const when = [dates, many && `${plans.length === 2 ? "Two" : "Three"} versions to choose from`].filter(Boolean);
  layMaps(plans, find, notes);
  const ctx = { notes, watches, photos, many, start: o.start, seen: new Set() }, body = plans.map((P, i) => drawPlan(P, names[i], ctx)).join("\n\n").replace(/>([^<>]*?)Shinkansen/, ">$1Shinkansen (bullet train)");
  watches.filter((w) => !w.used).forEach((w) => fail(`--watch "${w.raw}": the route has no journey between those two in that order`));
  const count = Object.values(photos).reduce((s, a) => s + a.length, 0);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<style>${T.css}</style></head>
<body>
${T.land}
<header class="hero"><div class="in">
  <div>
    <h1>${esc(title)}</h1>${when.length ? `
    <p class="when">${bits(when)}</p>` : ""}
  </div>
</div></header>

<main class="wrap">
${many ? `
${drawTable(plans, names)}
` : ""}
${body}

${drawFoot(plans, count > 0)}

</main>
</body></html>
`;
  fs.writeFileSync(o.file, html);
  const L = [`Page: ${path.resolve(o.file)} (${Math.round(Buffer.byteLength(html) / 1024)} KB, ${count ? `${plural(count, "photo")} inside` : "no photos"}; nothing loads from the network)`,
    "Show it as an artifact, or send them the file. Do not read it back into the chat: the figures are the ones below."];
  plans.forEach((P, i) => { L.push("", `${plans.length > 1 ? `${names[i]}: ` : ""}${P.totalsLine}`); P.checks.forEach((c) => L.push(`- ${c.level === "note" ? "" : `${c.level}: `}${c.msg}`)); });
  const open = [...new Set(plans.flatMap((P) => P.stops.filter((s) => !s.stay).map((s) => R.short(s.loc) + (s.visit > 1 ? ` (visit ${s.visit})` : ""))))];
  if (open.length) notes.push(`no stay given for ${open.join(", ")}; the page says none is chosen yet.`);
  if (notes.length) L.push("", "About the page:", ...[...new Set(notes)].map((x) => `- ${x}`));
  return L.join("\n");
}
if (require.main === module) main(process.argv.slice(2)).then((t) => console.log(t)).catch((e) => { console.error("trip-page.js: " + e.message + (e.name === "Error" ? "" : ` (a fault in the program: ${String(e.stack).split("\n")[1].trim()})`)); process.exitCode = 1; });
module.exports = { main };
