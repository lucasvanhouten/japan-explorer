#!/usr/bin/env node
/* places.js — finds places to eat, drink and shop, and packs the chosen ones for a phone. Plain Node, nothing to install.
 *
 *   node builder/places.js find --city kyoto --near gion --kind ramen,natural-wine --open "Sun 20:00" --max 6000
 *   node builder/places.js show "Ahiru Store"
 *   node builder/places.js save my-trip.json --out my-trip
 *
 * Reads builder/eat-and-shop.json (every place in the dining and shops guides) and builder/stay-places.json (where the
 * kit's own hotels and inns are). It invents nothing: an hour, a price or an address that isn't in the data prints as —.
 */
"use strict";
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const USAGE = `usage: node builder/places.js <command>
  find --city <city> [filters]     a table ready to paste, then a line on each place
     --kind ramen,natural-wine     one or more kinds, a table each
     --near shibuya                a district, a sight, a hotel, a place in the guide (English or Japanese), or "35.6591,139.7006"
     --within 1.5                  how far from it, in km in a straight line (default 1.5)
     --open "Sun 20:00"            open then. Also "sun 8.30pm", "Sunday", "Sun lunch", "2027-10-10 20:00"
     --max 6000                    yen a head, at most: the dinner price, or lunch when --open is before 15:00 (12k works)
     --book walk-in|online|easy    walk-in: no booking needed · online: a page to press · easy: walk in, or book without a rush
     --text "words"                words in the name or the description
     --limit 8                     places per kind
  show "<name>"                    everything the guide knows about one place, with its address in Japanese
  kinds | districts [--city x]     what --kind and --near take, with how many of each a city has
  save <file.json> [--out folder]  a map file, a calendar file and an offline page from the places you list
  save --example                   prints a file to copy`;

class Stop extends Error {}
const fail = (m) => { throw new Stop(m); };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const title = (s) => s.replace(/(^|[ -])(\w)/g, (m, a, b) => a + b.toUpperCase());
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 91.3);
const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function load(file, need) {
  const f = path.join(__dirname, file);
  if (!fs.existsSync(f)) { if (!need) return null; fail(`missing builder/${file}: this command needs the whole kit. Without it, open guides/dining/index.md.`); }
  try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return fail(`builder/${file} is not valid JSON; put the released file back (guides/if-something-breaks.md)`); }
}
let DB, STAYS;
const db = () => DB || (DB = load("eat-and-shop.json", true));
const stays = () => STAYS || (STAYS = (load("stay-places.json") || { stays: [] }).stays);

/* ───────────── the command line ───────────── */
const OPTS = { find: ["city", "kind", "near", "within", "open", "max", "book", "text", "limit"], show: ["city"], kinds: ["city"], districts: ["city"], save: ["out", "example"] };
function parse(argv, cmd) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { o._.push(a); continue; }
    const [k, eq] = [a.slice(2).split("=")[0], a.includes("=") ? a.slice(a.indexOf("=") + 1) : null];
    if (!OPTS[cmd].includes(k)) fail(`unknown option --${k} for ${cmd}. It takes ${OPTS[cmd].map((x) => "--" + x).join(", ") || "none"}.`);
    if (k === "example") { o.example = true; continue; }
    const v = eq != null ? eq : argv[++i];
    if (v == null || !String(v).trim() || (eq == null && v.startsWith("--"))) fail(`--${k} is empty. Give it a value, or leave it out.`);
    o[k] = v;
  }
  return o;
}
/* one spelling for the many ways a name is written: Nihombashi, Nihonbashi, Nihon-bashi; Ōmichō, Omicho, Oumichou */
const flat = (s) => { const a = norm(s).normalize("NFC").replace(/ /g, "").replace(/m(?=[bp])/g, "n").replace(/o[ou](?!\p{L}*\p{Script=Han})/gu, "o").replace(/uu/g, "u"); return a; };
/* how many letters apart two spellings are */
function apart(a, b) { let d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(d[j] + 1, n[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); d = n; } return d[b.length]; }
/* the closest names: near enough to act on (sure), or only worth offering */
function closest(q, names) {
  const f = flat(q), all = [...new Map(names.map((n) => [flat(n), n]).reverse()).entries()].map(([k, n]) => [apart(f, k), n]).sort((a, b) => a[0] - b[0]), room = f.length >= 8 ? 2 : f.length >= 5 ? 1 : 0;
  return { sure: all.length && all[0][0] <= room && !(all[1] && all[1][0] === all[0][0]) ? all[0][1] : null, maybe: all.filter(([d]) => d <= Math.max(1, Math.floor(f.length / 3))).slice(0, 3).map(([, n]) => n) };
}
const JA_CITY = { 東京: "tokyo", 京都: "kyoto", 大阪: "osaka", 金沢: "kanazawa", 福岡: "fukuoka", 博多: "fukuoka", 鹿児島: "kagoshima", 熊本: "kumamoto", 由布院: "yufuin", 湯布院: "yufuin", 神戸: "kobe", 広島: "hiroshima", 奈良: "nara", 仙台: "sendai", 高山: "takayama", 別府: "beppu", 柳川: "yanagawa", 埼玉: "saitama", hakata: "fukuoka" };
function cityOf(t) {
  const names = Object.keys(db().cities), q = norm(String(t).normalize("NFC")).normalize("NFC").replace(/日本|\bjapan\b|\bcity\b/g, "").trim().replace(/(?<=\p{Script=Han}{2})[都府市県]$/u, "").replace(/ /g, "-");
  if (names.includes(q)) return q;
  const c = JA_CITY[q] || closest(q, names).sure; if (c) return c;
  return fail(`no places held for "${t}". The guide covers ${names.map(title).join(", ")}. For anywhere else, search live.`);
}
/* 6000 · ¥6,000 · 12k · 1.2万 · 6000 yen; for distances, 1.5 · 1.5km · 800m */
function number(o, k, d) {
  if (o[k] == null) return d;
  const m = String(o[k]).normalize("NFKC").toLowerCase().replace(/[¥,\s]/g, "").match(/^(\d+(?:\.\d+)?|\.\d+)(k|万|m|km)?(?:yen|円|jpy)?$/), by = { k: 1000, 万: 10000, m: 0.001, km: 1 };
  if (!m || !(+m[1] > 0) || (m[2] && (k === "within") !== /m$/.test(m[2])) || (m[2] && k === "limit")) return fail(`--${k} needs a number${k === "max" ? ", such as 6000 or 12k" : k === "within" ? " of kilometres, such as 1.5" : ""}, not "${o[k]}"`);
  return +m[1] * (m[2] ? by[m[2]] : 1);
}

/* ───────────── when ───────────── */
const mins = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
const clock = (n) => `${Math.floor(n / 60) % 24}:${String(n % 60).padStart(2, "0")}`;
function dateOf(t) { const m = String(t || "").match(/^(\d{4})-(\d\d)-(\d\d)$/); if (!m) return null; const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])); return d.toISOString().slice(0, 10) === t ? d : null; }
const dayIndex = (d) => (d.getUTCDay() + 6) % 7;
const DAYWORD = /^(?:mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)s?$/;
const MEAL = { breakfast: 510, morning: 600, brunch: 660, lunch: 750, noon: 720, afternoon: 900, dinner: 1140, evening: 1140, tonight: 1140, night: 1260, late: 1350, midnight: 1440 };
/* → { day, at (minutes, or null for any time that day), date }. "Sat 25:30" is how Japan writes 1:30 on Sunday morning */
function when(t) {
  const bad = () => fail(`--open takes a day and a time, such as "Sun 20:00", "sun 8.30pm", "Sunday", "Sun lunch" or "2027-10-10 20:00", not "${t}"`);
  const words = String(t).normalize("NFKC").toLowerCase().replace(/(\d{4}-\d\d?-\d\d?)t(?=\d)/, "$1 ").replace(/(\d)\s+(?=[ap]\.?m\b)/g, "$1").replace(/[,@]|\b(?:at|on)\b/g, " ").trim().split(/\s+/);
  let day = -1, date = null, at = null;
  for (const w of words) {
    const m = w.match(/^(\d{1,2})(?:[:.](\d\d))?(?:([ap])\.?m\.?)?$/) || w.match(/^(\d\d)(\d\d)$/);
    if (/^\d{4}-/.test(w)) { const iso = w.replace(/-(\d)(?=-|$)/g, "-0$1"), d = dateOf(iso); if (!d || date) return bad(); date = iso; }
    else if (DAYWORD.test(w)) { if (day >= 0) return bad(); day = DAY.findIndex((d) => w.startsWith(d.toLowerCase())); }
    else if (MEAL[w] != null) { if (at == null) at = MEAL[w]; else if (w !== "night") return bad(); }
    else if (m && at == null) { let h = +m[1]; if (m[3]) { if (!h || h > 12) return bad(); h = (h % 12) + (m[3] === "p" ? 12 : 0); } if (h > 29 || +(m[2] || 0) > 59) return bad(); at = h * 60 + +(m[2] || 0); }
    else return bad();
  }
  if (date) { const d = dayIndex(dateOf(date)); if (day >= 0 && day !== d) fail(`${date} is a ${DAY[d]}, not a ${DAY[day]}`); day = d; }
  if (day < 0) return bad();
  if (at >= 1440) { at -= 1440; day = (day + 1) % 7; if (date) date = next(date); }
  return { day, at, date };
}
const slots = (text) => (text ? text.split(" ").map((s) => s.split("-").map(mins)) : []);
/* days off beyond the weekly ones, as the hours column words them: "also closed the 1st and 3rd Tue", "the 6th of each month
 * (except December)", "on public holidays". True when this date is one of them */
const NTH = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5 };
function dayOff(p, iso) {
  const t = ((p.hours || "").match(/also closed ([^;]*)/) || [])[1]; if (!t || !iso) return false;
  const d = dateOf(iso), n = d.getUTCDate(), month = d.getUTCMonth();
  return t.split(/, (?=the |on )/).some((x) => {
    if (/public holidays/.test(x)) return !!holiday(iso);
    if (/even-numbered months/.test(x) && month % 2 === 0) return false;
    const but = x.match(/except (\w{3})/); if (but && ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month] === but[1]) return false;
    const which = [...x.matchAll(/(\d+)(?:st|nd|rd|th)|\b(first|second|third|fourth|fifth)\b/g)].map((m) => +m[1] || NTH[m[2]]), w = DAY.findIndex((a) => new RegExp(`\\b${a}`).test(x));
    return w < 0 ? /of each month/.test(x) && which.includes(n) : dayIndex(d) === w && which.includes(Math.ceil(n / 7));
  });
}
/* the slot that covers the asked time, counting last night's when it runs past midnight; null: no hours held */
function openAt(p, w) {
  if (!p.week) return null;
  const today = w.date && dayOff(p, w.date) ? [] : slots(p.week[w.day]);
  if (w.at == null) return today.length ? { day: w.day } : false;
  const now = today.find(([a, b]) => w.at >= a && w.at < b);
  if (now) return { day: w.day, from: now[0], to: now[1], left: now[1] - w.at };
  const eve = (w.day + 6) % 7, late = w.date && dayOff(p, next(w.date, -1)) ? null : slots(p.week[eve]).find(([, b]) => b > 1440 && w.at + 1440 < b);
  return late ? { day: eve, from: late[0], to: late[1], left: late[1] - 1440 - w.at, late: true } : false;
}
/* the hours column. Asked for 1:30 on Sunday, a bar open since Saturday night shows Saturday's hours */
const openCell = (p, w) => { const o = openAt(p, w); return o && o.late ? `${p.unsure ? "~" : ""}${DAY[o.day]} ${clock(o.from)}–${clock(o.to)}` : dayHours(p, w.day); };
function dayHours(p, day) {
  if (!p.week) return "—";
  const s = slots(p.week[day]);
  if (!s.length) return `${p.unsure ? "~" : ""}closed`;
  return `${p.unsure ? "~" : ""}${s.map(([a, b]) => (a === 0 && b === 1440 ? "open 24 hours" : `${clock(a)}–${clock(b)}`)).join(", ")}${(p.maybe || []).includes(DAY[day]) ? "; sources disagree, check" : ""}`;
}
/* days off the weekly hours don't show. With a real date the fixed ones are already allowed for */
function oddDays(p, dated) {
  const t = p.hours || "", fixed = (t.match(/also closed ([^;]*)/) || [])[1], odd = /irregular days off/.test(t);
  return [fixed && !dated ? `It also closes ${fixed}.` : "", odd ? "It takes some irregular days off, so check the day." : ""].filter(Boolean).join(" ");
}
/* the guide writes ~ for hours only one source gives; on a phone page that needs words */
const sure = (t, p) => t.replace(/~/g, "") + (!/~/.test(t) || (p && p.booked) ? "" : p && p.phone ? " (not confirmed, call first)" : " (not confirmed, check the map listing)");
/* a number the inn list writes without breaks, broken so it can be read out */
const tel = (n) => (/^\d{10}$/.test(n) ? n.replace(/^(0[36])(\d{4})|^(0\d{3})(\d{2})/, (m, a, b, c, d) => (a ? `${a}-${b}-` : `${c}-${d}-`)) : n);
let ROUTE; function holiday(iso) { if (!iso) return null; try { ROUTE = ROUTE || require("./route.js"); return (ROUTE.holidays && ROUTE.holidays(+iso.slice(0, 4)).get(dateOf(iso).getTime())) || null; } catch (e) { return null; } }

/* ───────────── where ───────────── */
function byName(text, city, list, loose = true) {
  const q = norm(text); if (!q) return [];
  const all = (list || db().places).filter((p) => !city || p.city === city), names = (p) => [p.name, p.ja, p.id].filter(Boolean).map(norm);
  const exact = all.filter((p) => names(p).includes(q)); if (exact.length) return exact;
  const starts = all.filter((p) => names(p).some((n) => n.startsWith(q + " ") || q.startsWith(n + " "))); if (starts.length) return starts;
  return loose ? all.filter((p) => names(p).some((n) => n.includes(q))) : [];
}
const STATION = /(?:^the |\b(?:station|sta|eki|area|district|neighbou?rhood|ward|ku)$|[駅区]$|周辺$|エリア$)/g;
/* → { lat, lng, label, note }: a neighbourhood or sight first, then a hotel, then a place in the guide, then the nearest spelling */
function centre(text, city) {
  const m = text.normalize("NFKC").match(/^\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)\s*$/);
  if (m) { const at = { lat: +m[1], lng: +m[2], label: "that position" }; if (at.lat < 24 || at.lat > 46 || at.lng < 122 || at.lng > 146) fail(`${text} is not in Japan; give latitude, then longitude`); return at; }
  const D = db().districts[city] || [], L = (db().landmarks || {})[city] || [], spots = [...D, ...L], names = (d) => [d[0], ...d[3]], q = norm(text).normalize("NFC"), bare = q.replace(STATION, "").trim() || q, f = flat(q), fb = flat(bare);
  const spot = (d, as) => ({ lat: d[1], lng: d[2], label: d[0], note: as ? `Read "${text}" as ${d[0]}.` : "" }), at = (p, as) => ({ lat: p.lat, lng: p.lng, label: p.name, note: as ? `Read "${text}" as ${p.name}.` : "" });
  const one = (list, ok) => { const l = list.filter(ok); return l.length === 1 ? l[0] : null; };
  const exact = spots.find((d) => names(d).some((n) => flat(n) === f)) || spots.find((d) => names(d).some((n) => flat(n) === fb)); if (exact) return spot(exact);
  const beds = stays().filter((p) => p.lat != null && (p.city === city || !Object.keys(db().cities).includes(p.city))), here = db().places.filter((p) => p.city === city && p.lat != null && !p.closed);
  const same = (p) => [p.name, p.ja].filter(Boolean).some((n) => flat(n) === f || flat(norm(n).replace(/^the /, "")) === fb);
  const hotel = /^the /i.test(text) ? bedFor(text, beds) : [], named = beds.find(same) || (hotel.length === 1 ? hotel[0] : null) || here.find((p) => [p.name, p.ja].filter(Boolean).some((n) => flat(n) === f)); if (named) return at(named);
  const away = Object.keys(db().districts).filter((c) => c !== city && [...db().districts[c], ...((db().landmarks || {})[c] || [])].some((d) => names(d).some((n) => flat(n) === f || flat(n) === fb)));
  if (away.length) return fail(`"${text}" is in ${away.map(title).join(" and ")}, not ${title(city)}: use --city ${away.join(" or --city ")}.`);
  const start = f.length >= 4 && one(spots, (d) => names(d).some((n) => flat(n).startsWith(f))); if (start) return spot(start, true);
  const beds2 = bedFor(text, beds); if (beds2.length === 1) return at(beds2[0], true);
  if (beds2.length) return fail(`"${text}" could be ${beds2.slice(0, 6).map((p) => `"${p.name}"`).join(", ")}: use the full name`);
  const near = closest(bare, spots.flatMap(names)), typo = near.sure && spots.find((d) => names(d).includes(near.sure)); if (typo) return spot(typo, true);
  const found = byName(text, city, here), first = found[0]; if (found.length === 1) return at(first, true);
  const within = spots.filter((d) => names(d).some((n) => q.startsWith(norm(n) + " "))).sort((a, b) => b[0].length - a[0].length)[0]; if (within) return spot(within, true);
  if (found.length) return fail(`"${text}" could be ${found.slice(0, 6).map((p) => `"${p.name}"`).join(", ")}: use the full name`);
  const like = [...new Set(near.maybe.map((n) => (spots.find((d) => names(d).includes(n)) || [n])[0]))];
  return fail(`"${text}" is not a district, sight, hotel or place held in ${title(city)}.${like.length ? ` Did you mean ${like.join(", or ")}?` : ""} Districts: ${D.map((d) => d[0]).join(", ") || "none"}. For anywhere else, give its position from Google Maps: --near "35.6591,139.7006".`);
}
/* a hotel or inn by the name people use: "The Okura" is The Okura Tokyo, "Hakone Ginyu" is Ginyu in Hakone. Words that only
 * say what it is or where it is don't count against a match */
const PLAIN = new Set("the a hotel hotels ryokan inn onsen resort resorts spa and by in at of japan honkan bekkan villa tokyo kyoto osaka kanazawa fukuoka hakata kagoshima kobe hakone izu karuizawa kinosaki kirishima yufuin beppu nikko hokkaido okinawa kyushu".split(" "));
function bedFor(text, list) {
  const all = list || stays(), f = flat(text), words = (t) => norm(t).normalize("NFC").split(" ").filter(Boolean), exact = all.filter((p) => [p.name, p.ja].filter(Boolean).some((n) => flat(n) === f)); if (exact.length) return exact;
  const w = words(text), core = w.filter((x) => !PLAIN.has(x)); if (!core.length) return [];
  const fits = all.filter((p) => { const n = words(p.name), where = new Set(String(p.city || "").split("-")), idle = (x) => PLAIN.has(x) || where.has(x); return n.some((x) => !idle(x)) && w.every((x) => n.includes(x) || idle(x)) && n.every((x) => w.includes(x) || idle(x)); });
  if (fits.length) return fits;
  return core.join("").length < 4 ? [] : all.filter((p) => flat(p.name).startsWith(flat(core.join(" "))) || flat(p.name).startsWith(f) || (p.ja && flat(p.ja).includes(f)));
}

/* ───────────── find ───────────── */
const AWARD = { "Michelin ★★★": 14, "Michelin ★★": 12, "Tabelog Gold": 12, "Tabelog Silver": 11, "Tabelog Bronze": 10, "Tabelog Award": 10, "Michelin ★": 10, "Michelin-starred": 10, "50 Best": 9, "Bib Gourmand": 8, "Tabelog Top 100": 8 };
/* what a place mainly is comes before what it also does; then the guide's own marks */
const tier = (p, k) => (!k || p.kinds[0] === k ? 0 : (p.side || []).includes(k) ? 2 : 1);
/* the guide's own marks first: top picks, then places its author ate at, then value, then awards and scores */
const rank = (p) => (p.marks || "").split("").reduce((a, c) => a + ({ "⭐": 100, "✓": 30, "🌱": 2 }[c] || 0), 0) + (/💰/u.test(p.marks || "") ? 8 : 0)
  + Math.max(0, ...(p.awards || []).map((a) => AWARD[a] || 0)) + (p.tabelog ? (p.tabelog - 3) * 20 : p.google ? (p.google - 3.4) * 10 : 0);
/* what a head costs at the asked time: [low, high], or null when the guide doesn't know. A lunch price says nothing about dinner */
const lunchtime = (w) => w && w.at != null && w.at >= 300 && w.at < 900;
const top = (x) => (x ? (x[1] != null ? x[1] : x[0] != null ? x[0] * 1.3 : null) : null);
function fits(p, max, w) {                                                             // true, false, or null: not known
  const L = top(p.lunch), D = top(p.dinner), B = top(p.breakfast);
  if (lunchtime(w)) { const c = w.at < 630 && B != null ? B : L != null ? L : B; return c != null ? c <= max : D != null && D <= max ? true : null; }
  if (D != null) return D <= max;
  const day = L != null ? L : B; if (day == null) return null;
  return day > max ? false : w && w.at != null ? null : true;                         // no time asked: a place priced for lunch only counts, and its price says "lunch"
}
const CHEAP = ["coffee", "tea", "sweets", "bar", "ramen", "udon", "curry"];           // kinds whose price is often not listed and rarely matters
const cheap = (p) => CHEAP.includes(p.kinds[0]), green = (p) => /^🟢/u.test(p.book || "");
const FILTER = {
  near: (o) => (p) => (p.lat != null ? km(p, o.at) <= o.within : p.district === o.at.label),
  open: (o) => (p) => !!openAt(p, o.when),
  max: (o) => (p) => { if (p.shop) return true; const c = fits(p, o.max, o.when); return c == null ? cheap(p) : c; },
  book: (o) => (p) => !!(o.book === "walk-in" ? p.walk : o.book === "online" ? p.online : p.walk || green(p) || (p.online && !/^🔴/u.test(p.book || ""))),
  text: (o) => (p) => { const t = norm([p.name, p.ja, p.line, p.note, p.district].join(" ")); return norm(o.text).split(" ").every((w) => t.includes(w)); },
};
const label = (k) => (k === "hi-fi" ? k : k.replace(/-/g, " "));
const typeOf = (p, k) => [...new Set([p.kinds[0], k, ...p.kinds])].filter((x) => x && x !== "other" && !(x === "western" && p.kinds.length > 1)).slice(0, 2).map(label).join(", ") || "restaurant";
const cellText = (t) => String(t == null || t === "" ? "—" : t).replace(/\|/g, "/");
const mapLink = (p) => `[${/maps\/search/.test(p.map) ? "map (search)" : "map"}](${p.map})`;

function find(o) {
  if (!o.city) fail(`--city is needed. The guide covers ${Object.keys(db().cities).map(title).join(", ")}.`);
  if (o._.length) fail(`"${o._[0]}" needs an option in front of it, such as --kind or --near`);
  const city = cityOf(o.city), K = db().kinds, all = [...K.eat, ...K.shop], q = { ...o, city }, found = db().places.filter((p) => !p.closed);
  const ALIAS = { cafe: "coffee", kissaten: "coffee", wine: "wine-bar", arcades: "arcade", record: "records", hifi: "hi-fi", audio: "hi-fi", headphones: "hi-fi", perfumes: "perfume", fragrance: "perfume", tableware: "craft", kitchenware: "knives", onigiri: "set-meals", vinyl: "records", "record-shops": "records", wagyu: "yakiniku", bbq: "yakiniku", steak: "yakiniku", unagi: "eel", noodles: "ramen", tsukemen: "ramen", vegan: "vegetarian", veggie: "vegetarian", shojin: "vegetarian", clothes: "clothing", fashion: "clothing", "vintage-clothes": "vintage", dessert: "sweets", bakery: "sweets", kappo: "modern-japanese", japanese: "modern-japanese", omakase: "sushi", jazz: "listening-bar",
    ceramics: "craft", ceramic: "craft", pottery: "craft", crafts: "craft", porcelain: "craft", knife: "knives", fish: "seafood", okonomiyaki: "teppanyaki", shabu: "hot-pot", "shabu-shabu": "hot-pot", sukiyaki: "hot-pot", motsunabe: "hot-pot", nabe: "hot-pot", kushikatsu: "yakitori", kushiage: "yakitori", dumplings: "gyoza", matcha: "tea", wagashi: "sweets", pub: "izakaya", cocktail: "cocktails", whiskey: "whisky", beer: "craft-beer", katsu: "tonkatsu", thai: "asian", indian: "asian", korean: "asian", "street-food": "yatai", "food-stalls": "yatai", nightclub: "club" };
  const one = (k) => (all.includes(k) ? k : ALIAS[k]), read = (k) => one(k) || one(k.replace(/e?s$/, "")) || one(k.replace(/s$/, ""));
  const kinds = [...new Set((o.kind || "").split(",").map((k) => norm(k).replace(/ /g, "-")).filter(Boolean).map((k) => read(k) || fail(`no kind called "${k}".${closest(k, all).maybe.length ? ` Did you mean ${closest(k, all).maybe.join(", or ")}?` : ""} To eat and drink: ${K.eat.join(", ")}. To shop: ${K.shop.join(", ")}. For anything else use --text.`)))];
  if (o.kind && !kinds.length) fail("--kind is empty. Give it a value, or leave it out.");
  if (o.near) { q.within = number(o, "within", 1.5); q.at = centre(o.near.trim(), city); } else if (o.within) fail("--within needs --near");
  if (o.open) q.when = when(o.open);
  if (o.max) q.max = number(o, "max");
  if (o.book && !["walk-in", "online", "easy"].includes(o.book)) fail(`--book takes walk-in, online or easy, not "${o.book}"`);
  const limit = Math.floor(number(o, "limit", 8)), used = Object.keys(FILTER).filter((k) => o[k]), tests = Object.fromEntries(used.map((k) => [k, FILTER[k](q)]));
  const inCity = found.filter((p) => p.city === city), seen = new Set(), out = [];
  const hol = q.when && holiday(q.when.date);
  if (q.at && q.at.note) out.push(q.at.note, "");
  if (hol) out.push(`**${q.when.date} is a public holiday (${hol}).** Some places keep other hours that day, so check each one.`, "");
  for (const k of kinds.length ? kinds : [null]) {
    const base = inCity.filter((p) => (k ? p.kinds.includes(k) : true) && !seen.has(p.id)), hits = base.filter((p) => used.every((f) => tests[f](p))).sort((a, b) => tier(a, k) - tier(b, k) || rank(b) - rank(a) || a.name.localeCompare(b.name));
    const noHours = q.when ? base.filter((p) => !p.week && used.filter((f) => f !== "open").every((f) => tests[f](p))).length : 0;
    const noPrice = q.max ? base.filter((p) => !p.shop && !cheap(p) && fits(p, q.max, q.when) == null && used.filter((f) => f !== "max").every((f) => tests[f](p))).length : 0, meal = q.when && q.when.at != null ? (lunchtime(q.when) ? "lunch " : "dinner ") : "";
    const unknown = [noHours ? `${plural(noHours, "more place")} would fit, but the guide has no hours for ${noHours === 1 ? "it" : "them"}: run it again without --open, then check.` : "", noPrice ? `${plural(noPrice, "more place")} would fit, but the guide has no ${meal}price for ${noPrice === 1 ? "it" : "them"}: run it again without --max, then check.` : ""].filter(Boolean);
    const thin = k && base.length < 4 && !used.length && k !== "vegetarian" ? `The guide has only ${base.length} here, so search live too.` : "";
    const head = `### ${k ? title(label(k)) : "Places"}${q.at ? ` near ${q.at.label}` : ` in ${title(city)}`}`;
    out.push(head, "");
    if (!hits.length) { out.push([nothing(base, used, tests, q, k, city, found), ...unknown].join(" "), ""); continue; }
    const show = hits.slice(0, limit); show.forEach((p) => seen.add(p.id));
    const shops = show.filter((p) => p.shop), food = show.filter((p) => !p.shop), hrs = q.when ? ` Open ${DAY[q.when.day]} |` : "", hd = q.when ? "---|" : "";
    const h = (p) => (q.when ? ` ${cellText(openCell(p, q.when))} |` : ""), nm = (p) => `**${cellText(p.name)}**${p.ja && p.ja !== p.name ? ` ${cellText(p.ja)}` : ""}${p.marks ? " " + p.marks : ""}`, dist = (p) => (q.at && p.lat != null ? `${p.district || "—"}, ${km(p, q.at) < 0.95 ? `${Math.max(1, Math.round(km(p, q.at) * 10)) * 100} m` : `${km(p, q.at).toFixed(1)} km`}` : p.district || "—");
    if (food.length) out.push(`| Place | Type | Price | Neighbourhood | Booking |${hrs} Map |`, `|---|---|---|---|---|${hd}---|`, ...food.map((p) => `| ${nm(p)} | ${typeOf(p, k)} | ${cellText(p.price)} | ${cellText(dist(p))} | ${cellText(p.book)} |${h(p)} ${mapLink(p)} |`), "");
    if (shops.length) out.push(`| Place | Type | Neighbourhood |${q.when ? hrs : " Hours |"} Map |`, `|---|---|---|---|---|`, ...shops.map((p) => `| ${nm(p)} | ${typeOf(p, k)} | ${cellText(dist(p))} |${q.when ? h(p) : ` ${cellText(p.hours)} |`} ${mapLink(p)} |`), "");
    out.push(...show.map((p) => { const w = q.when && openAt(p, q.when), warn = [w && w.left <= 75 ? (p.shop || p.walk ? `Closes at ${clock(w.to)}, so go early.` : `Service ends at ${clock(w.to)}: ask for the last seating before you count on it.`) : "", q.when ? oddDays(p, q.when.date) : "",
        k === "vegetarian" && p.vegetarian ? p.vegetarian : "", o.book && o.book !== "walk-in" && !p.shop && !p.walk && !p.online ? `The guide has no booking link for it${p.phone ? `; its number is ${p.phone}` : ""}.` : ""].filter(Boolean).join(" ");
      return `- **${p.name}**: ${p.line}${p.note ? ` *${p.shop ? "" : "Author's note: "}${p.note}*` : ""}${warn ? ` ${warn}` : ""}`; }), "");
    const rest = hits.length - show.length, bits = [rest > 0 ? `${plural(rest, "more place")} fit${rest === 1 ? "s" : ""}: add --limit ${Math.min(hits.length, limit + 12)}.` : "", ...unknown, thin].filter(Boolean);
    if (bits.length) out.push(bits.join(" "), "");
  }
  if (kinds.includes("vegetarian") && out.some((l) => l.startsWith("|"))) out.push(VEG, "");
  if (out.some((l) => l.startsWith("|"))) out.push(`*⭐ top pick · 💰 cheap for its quality · 🌱 new · ✓ the author ate here · 🟢 easy to get in · 🟡 plan ahead · 🔴 sells out in minutes · a booking site with no link: search for the place there · ~ one source only. Open the map link before you name a place: hours change and places close${db().read ? `; these were read in ${db().read}` : ""}.*`);
  return out.join("\n");
}
/* which filter to loosen: the ones whose removal alone brings places back */
const VEG = "**The guide checks no menus for this.** It tags only the few places whose own page, or the guide's own write-up, says there is a vegetarian menu or version. For a full list search happycow.net, and ask each place about fish stock (dashi), which is in most broths.";
function nothing(base, used, tests, q, k, city, found) {
  const other = k ? Object.keys(db().cities).filter((c) => found.some((p) => p.city === c && p.kinds.includes(k))) : [];
  if (!base.length) { const has = Object.entries(found.filter((p) => p.city === city).reduce((a, p) => { p.kinds.filter((x) => !(p.side || []).includes(x)).forEach((x) => (a[x] = (a[x] || 0) + 1)); return a; }, {})).filter(([x]) => x !== "other").sort((a, b) => b[1] - a[1]).slice(0, 12).map(([x, n]) => `${label(x)} (${n})`).join(", ");
    return `The guide has none here; search live. That is a gap in the guide, not in ${title(city)}.${k === "vegetarian" ? ` ${VEG}` : ""}${has ? ` What it has most of there: ${has}.` : ""}${other.length ? ` For ${label(k)} it covers ${other.map(title).join(", ")}.` : ""}`; }
  const back = used.map((f) => [f, base.filter((p) => used.filter((x) => x !== f).every((x) => tests[x](p))).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const how = { near: q.at ? `--near (within ${q.within} km of ${q.at.label}; try --within ${q.within * 2})` : "", open: "--open", max: "--max", book: "--book", text: "--text" };
  if (back.length) return `Nothing fits. Loosen one: ${back.map(([f, n]) => `without ${how[f]}, ${plural(n, "place")}`).join("; ")}.`;
  const alone = used.map((f) => [f, base.filter(tests[f]).length]);
  return `Nothing fits, and no single change is enough. Of ${plural(base.length, "place")}, ${alone.map(([f, n]) => `${n} pass --${f}`).join(", ")}. Drop two of them.`;
}

/* ───────────── show ───────────── */
function show(o) {
  const t = o._.join(" "); if (!t) fail('show needs a name: show "Ahiru Store"');
  const hits = byName(t, o.city && cityOf(o.city));
  if (!hits.length) fail(`"${t}" is not in the guide. Try part of the name, or find --text "${t}".`);
  if (hits.length > 6) fail(`${hits.length} places match "${t}": ${hits.slice(0, 8).map((p) => `"${p.name}"`).join(", ")}…`);
  return hits.map((p) => [`### ${p.name}${p.ja && p.ja !== p.name ? ` · ${p.ja}` : ""}${p.marks && !p.closed ? " " + p.marks : ""}`, "", ...(p.closed ? [`**Closed, or may be:** ${p.closed} It is left out of every list.`, ""] : []), p.line + (p.note ? ` *${p.note}*` : ""), "",
    ...[["City", title(p.city) + (p.district ? `, ${p.district}` : "")], ["Kind", p.kinds.map(label).join(", ")], ["Price", p.price], ["Booking", p.book], ["Hours", p.hours], ["Vegetarian", p.vegetarian], ["Awards", (p.awards || []).join(", ")],
      ["Scores", [p.tabelog ? `Tabelog ${p.tabelog}` : "", p.google ? `Google ${p.google}` : ""].filter(Boolean).join(" · ")], ["Address", p.address], ["Phone", p.phone], ["Map", `${mapLink(p)}`], ["Position", p.lat != null ? `${p.lat}, ${p.lng}` : ""], ["Name to use in save", p.id]].filter(([, v]) => v).map(([a, b]) => `- **${a}:** ${b}`)].join("\n")).join("\n\n");
}
function kindsText(o) {
  if (!o.city) return `To eat and drink: ${db().kinds.eat.join(", ")}\nTo shop: ${db().kinds.shop.join(", ")}`;
  const c = cityOf(o.city), here = db().places.filter((p) => p.city === c && !p.closed), row = (list) => { const n = list.map((k) => [k, here.filter((p) => p.kinds.includes(k)).length]); return [n.filter(([, x]) => x).map(([k, x]) => `${k} ${x}`).join(", ") || "none", n.filter(([, x]) => !x).map(([k]) => k)]; };
  const [eat, noEat] = row(db().kinds.eat), [shop, noShop] = row(db().kinds.shop), none = [...noEat, ...noShop];
  return `${title(c)}, to eat and drink: ${eat}\nTo shop: ${shop}${none.length ? `\nNone in the guide here, so search live: ${none.join(", ")}` : ""}\nA place can count under more than one kind.`;
}
function districtsText(o) { const cs = o.city ? [cityOf(o.city)] : Object.keys(db().cities);
  return cs.map((c) => `${title(c)} (${db().cities[c]} places): ${(db().districts[c] || []).map((d) => `${d[0]} ${db().places.filter((p) => p.city === c && p.district === d[0] && !p.closed).length}`).join(", ") || "not divided"}`).join("\n"); }

/* ───────────── save: what the traveller carries ───────────── */
const EXAMPLE = {
  trip: "Kansai in October", start: "2027-10-02", end: "2027-10-13",
  stays: [{ name: "Ace Hotel Kyoto", from: "2027-10-02", to: "2027-10-07", check_in: "15:00" },
    { name: "Nishimuraya Honkan", from: "2027-10-07", to: "2027-10-08", check_in: "15:00", note: "Dinner and breakfast included" },
    { name: "Zentis Osaka", from: "2027-10-08", to: "2027-10-13", check_in: "15:00" }],
  flights: [{ date: "2027-10-02", arrive: "11:20", from: "San Francisco", to: "Kansai Airport", name: "Flight number", note: "Coming to Japan, give the day and time it lands" }],
  trains: [{ date: "2027-10-07", depart: "10:25", arrive: "12:50", from: "Kyoto", to: "Kinosaki Onsen", name: "Kinosaki limited express", note: "Example times: put in the ones on the ticket" }],
  places: [{ place: "monk", city: "kyoto", date: "2027-10-05", time: "17:30", booked: true },
    { place: "Jumelles 29", city: "kyoto", note: "Walk in. Go early" },
    { place: "Byakuan", city: "osaka" },
    { name: "Fushimi Inari Shrine", ja: "伏見稲荷大社", city: "kyoto", date: "2027-10-04", time: "08:00", note: "Thousands of red gates up a hill", position: "34.9671,135.7727", address: "京都市伏見区深草藪之内町68" }],
  deadlines: [{ date: "2027-09-07", time: "10:00", what: "Seats open for the Kyoto to Kinosaki train", link: "https://www.westjr.co.jp/global/en/" }],
};
const HELP = `One list per kind of thing; every list may be left out. Dates are YYYY-MM-DD and times are Japan time.
places: "place" is a whole name in the guide. For anywhere else give "name", and "ja", "address" (in Japanese), "position" and "hours" if you have them. "saved": false marks a suggestion of yours, not a wish of theirs.\n"hours": "Thu-Mon 10:00-17:00, Sat 10:00-15:00" names the days it is open; a day left out is closed.
A place with no date is kept in a list by city. "booked": true marks a reservation; without it the calendar says "Plan".
stays: a hotel or inn the kit knows needs only its name and dates.
trains: leave out "depart" or "arrive" when you don't have it yet, and the page says "time to come".
flights: the same as trains. All times are Japan time, so from abroad give the day it lands and "arrive" only; going home, "depart" only.`;

const KEYS = { stays: ["name", "from", "to", "check_in", "check_out", "note", "ja", "address", "position", "map", "phone", "city", "link"], trains: ["date", "depart", "arrive", "from", "to", "name", "seat", "note", "link", "arrive_date"],
  places: ["place", "name", "city", "date", "time", "minutes", "booked", "note", "ja", "address", "position", "map", "phone", "link", "kind", "hours", "saved"], deadlines: ["date", "time", "what", "link", "note"] };
KEYS.flights = KEYS.trains;
function readTrip(file) {
  if (!fs.existsSync(file)) fail(`no file called ${file}. "save --example" prints one to copy.`);
  let t; try { t = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { return fail(`${file} is not valid JSON: ${e.message}`); }
  if (!t || typeof t !== "object" || Array.isArray(t)) fail(`${file} should be one object, as "save --example" prints`);
  const bad = Object.keys(t).filter((k) => !["trip", "start", "end", ...Object.keys(KEYS)].includes(k)); if (bad.length) fail(`${file}: "${bad[0]}" is not one of trip, start, end, ${Object.keys(KEYS).join(", ")}`);
  const errs = [], S = { trip: String(t.trip || "Japan trip"), start: t.start || null, end: t.end || null, stays: [], trains: [], flights: [], places: [], deadlines: [], guesses: [] };
  const say = (where, m) => errs.push(`${where}: ${m}`), day = (where, x, k, need) => { if (x[k] == null) { if (need) say(where, `needs "${k}"`); return; } if (!dateOf(x[k])) say(where, `"${k}" is ${JSON.stringify(x[k])}; write it as 2027-10-02`); };
  const hour = (where, x, k, need) => { if (x[k] == null) { if (need) say(where, `needs "${k}"`); return; } if (!/^([01]?\d|2[0-4]):[0-5]\d$/.test(x[k])) say(where, `"${k}" is ${JSON.stringify(x[k])}; write it as 09:30`); };
  ["start", "end"].forEach((k) => day("trip", t, k));
  Object.keys(KEYS).forEach((list) => { if (t[list] != null && !Array.isArray(t[list])) return say(list, "should be a list, in [ ]");
    (t[list] || []).forEach((x, i) => { const w = `${list} ${i + 1}${x && (x.name || x.place || x.what) ? ` (${x.name || x.place || x.what})` : ""}`; if (!x || typeof x !== "object") return say(w, "should be an object, in { }");
      Object.keys(x).filter((k) => !KEYS[list].includes(k)).forEach((k) => say(w, `"${k}" is not one of ${KEYS[list].join(", ")}`));
      ["link", "map"].forEach((k) => { if (x[k] && !/^https?:\/\/\S+$/.test(x[k])) say(w, `"${k}" should be a web address`); });
      const y = { ...x };
      if (x.position != null) { const m = String(x.position).match(/^\s*(\d+\.\d+)\s*,\s*(\d+\.\d+)\s*$/); if (!m || +m[1] < 24 || +m[1] > 46 || +m[2] < 122 || +m[2] > 146) say(w, `"position" should be latitude,longitude in Japan, like "35.6591,139.7006"`); else { y.lat = +m[1]; y.lng = +m[2]; } }
      if (x.hours != null) { const h = weekOf(x.hours); if (typeof h === "string") say(w, `"hours" ${h}; write it as "Mon-Fri 10:00-17:00, Sat 10:00-15:00", and leave out the days it is closed`); else { y.week = h; delete y.hours; y.own_hours = x.hours; } }
      if (list === "stays") { if (!x.name) say(w, 'needs "name"'); day(w, x, "from", true); day(w, x, "to", true); hour(w, x, "check_in"); hour(w, x, "check_out"); if (x.from && x.to && x.to <= x.from) say(w, '"to" must be after "from"');
        const hit = x.name ? bedFor(x.name) : []; if (hit.length === 1) S.stays.push({ ...strip(hit[0]), ...y }); else { S.stays.push(y);
          if (x.name && !y.map && y.lat == null) { const like = hit.length ? hit.map((p) => p.name) : closest(x.name, stays().map((p) => p.name)).maybe; if (like.length) S.guesses.push(`"${x.name}" is not a hotel name the kit knows. If it is ${like.slice(0, 3).map((n) => `"${n}"`).join(" or ")}, use that name and the link, pin and address fill in.`); } } }
      if (list === "trains" || list === "flights") { day(w, x, "date", true); day(w, x, "arrive_date"); hour(w, x, "depart"); hour(w, x, "arrive"); ["from", "to"].forEach((k) => { if (!x[k]) say(w, `needs "${k}"`); }); S[list].push(y); }
      if (list === "deadlines") { day(w, x, "date", true); hour(w, x, "time"); if (!x.what) say(w, 'needs "what"'); S.deadlines.push(y); }
      if (list === "places") { day(w, x, "date"); hour(w, x, "time"); if (x.time && !x.date) say(w, 'has a "time" but no "date"'); if (x.city && !x.place) { try { y.city = cityOf(x.city); } catch (e) { /* a town the guide has nothing in keeps the name they gave */ } }
        if (x.place) { let c = null; try { c = x.city ? cityOf(x.city) : null; } catch (e) { say(w, e.message); }
          const hits = byName(x.place, c, null, false), like = hits.length ? [] : byName(x.place, c); const whole = hits.length === 1 && ([hits[0].name, hits[0].ja, hits[0].id].filter(Boolean).some((n) => flat(n) === flat(x.place)) || flat(x.place).length >= 6 && [hits[0].name, hits[0].ja].filter(Boolean).some((n) => flat(n).startsWith(flat(x.place))));
          if (hits.length === 1 && !whole) say(w, `the guide has "${hits[0].name}"${hits[0].ja && hits[0].ja !== hits[0].name ? ` (${hits[0].ja})` : ""} in ${title(hits[0].city)}, not "${x.place}". If that is the one, write its whole name; if not, give "name" instead of "place" with a "position"`);
          else if (hits.length === 1) S.places.push({ ...hits[0], ...y, name: hits[0].name, city: hits[0].city, listed: hits[0] });
          else say(w, hits.length ? `could be ${hits.slice(0, 6).map((p) => `"${p.name}" in ${title(p.city)}${p.district ? `, ${p.district}` : ""} (${p.id})`).join("; ")}. Use the id in brackets` : `"${x.place}" is not in the guide${c ? ` for ${title(c)}` : ""}. ${like.length ? `Did you mean ${like.slice(0, 4).map((p) => `"${p.name}"`).join(" or ")}? If not, give` : "Check the spelling with show, or give"} "name" instead of "place" with a "position"`); }
        else if (x.name) { const spot = y.lat == null && !y.map ? Object.values(db().landmarks || {}).flat().find((d) => [d[0], ...d[3]].some((n) => flat(n) === flat(x.name))) : null; if (spot) { y.lat = spot[1]; y.lng = spot[2]; if (!y.ja) y.ja = spot[3].find((n) => /[\u3040-\u9fff]/.test(n)); } S.places.push(y); } else say(w, 'needs "place" (in the guide) or "name" (anywhere else)'); } }); });
  if (errs.length) fail(`${file} has ${plural(errs.length, "thing")} to fix:\n  ${errs.join("\n  ")}`);
  const dates = [...S.stays.flatMap((x) => [x.from, x.to]), ...S.trains.map((x) => x.date), ...S.places.map((x) => x.date)].filter(Boolean).sort(), air = S.flights.map((x) => x.arrive_date && !x.depart ? x.arrive_date : x.date).filter(Boolean).sort();
  if (!dates.length && !air.length && !S.places.length && !S.deadlines.length) fail(`${file} lists nothing to save`);
  S.start = S.start || dates[0] || null; S.end = S.end || dates[dates.length - 1] || null;
  const out = dates.filter((d) => (S.start && d < S.start) || (S.end && d > S.end)); if (out.length) fail(`${file}: ${out[0]} is outside the trip (${S.start} to ${S.end})`);
  if (air.length) { if (!S.start || air[0] < S.start) S.start = air[0]; if (!S.end || air[air.length - 1] > S.end) S.end = air[air.length - 1]; }   // a flight can leave the day before
  return S;
}
/* "Thu-Mon 10:00-17:00, Sat 10:00-15:00" → a time or two for each day, Monday first; a day not named is closed. Else: what is wrong */
function weekOf(text) {
  const week = Array(7).fill(""), S_ = String(text).normalize("NFKC").replace(/[–—~〜]/g, "-").replace(/\s*-\s*/g, "-").trim(); if (!S_) return "is empty";
  let days = null, some = false;
  for (const w of S_.split(/[\s,;]+/)) {
    const time = /^([01]?\d|2[0-9]):([0-5]\d)-([01]?\d|2[0-9]):([0-5]\d)$/.exec(w), word = w.toLowerCase();
    if (time) { const at = `${time[1].padStart(2, "0")}:${time[2]}-${time[3].padStart(2, "0")}:${time[4]}`; (days || [0, 1, 2, 3, 4, 5, 6]).forEach((d) => { week[d] = [week[d], at].filter(Boolean).join(" "); }); some = true; if (days) days.used = true; continue; }
    if (word === "closed") { if (!days) return `has "closed" with no day before it`; days.used = true; continue; }
    let set; if (word === "daily") set = [0, 1, 2, 3, 4, 5, 6]; else { const [a, b, more] = word.split("-"); if (more || !DAYWORD.test(a) || (b && !DAYWORD.test(b))) return `has "${w}", which is not a day or a time`; const i = DAY.findIndex((d) => a.startsWith(d.toLowerCase())), j = b ? DAY.findIndex((d) => b.startsWith(d.toLowerCase())) : i; set = []; for (let k = i; ; k = (k + 1) % 7) { set.push(k); if (k === j) break; } }
    if (days && !days.used) days.push(...set); else days = set;
  }
  return some && (!days || days.used) ? week : "has a day with no time";
}
const strip = ({ id, ...x }) => x;
const linkOf = (p) => p.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.ja || p.name, p.ja ? "" : p.city ? title(p.city) : "Japan"].filter(Boolean).join(" "))}`;

/* a KML file: one folder per kind of thing, which Google My Maps imports as layers */
function kml(S) {
  const pin = (p, style, text) => (p.lat == null ? "" : `<Placemark><name>${esc(p.name)}</name><description>${esc(text.filter(Boolean).join("\n"))}</description><styleUrl>#${style}</styleUrl><Point><coordinates>${p.lng},${p.lat},0</coordinates></Point></Placemark>\n`);
  const about = (p, first) => [first, p.ja && p.ja !== p.name ? p.ja : "", p.line, p.hours ? `Hours: ${sure(p.hours, p)}` : "", p.address, p.phone ? `Phone: ${p.phone}` : "", p.note && p.note !== (p.listed || {}).note ? p.note : "", linkOf(p)];
  const S1 = (id, colour) => `<Style id="${id}"><IconStyle><color>${colour}</color><Icon><href>https://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon></IconStyle></Style>\n`;
  const when = (p) => (p.date ? `${pretty(p.date)}${p.time ? `, ${p.time}` : ""}${p.booked ? ", booked" : ""}` : "");
  const once = (list) => { const seen = new Set(); return list.filter((p) => { const k = p.id || p.name; if (seen.has(k)) return false; seen.add(k); return true; }); };
  const food = once(S.places.filter((p) => !p.shop && p.listed)), shop = once(S.places.filter((p) => p.shop)), other = once(S.places.filter((p) => !p.listed)), st = once(S.stays);
  const folder = (name, body) => (body ? `<Folder><name>${name}</name>\n${body}</Folder>\n` : "");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(S.trip)}</name>\n${S1("stay", "ff2b1a5b")}${S1("food", "ff1e26b3")}${S1("shop", "ff9b9089")}${S1("see", "ff1f1814")}`
    + folder("Where you sleep", st.map((p) => pin(p, "stay", about(p, `${pretty(p.from)} to ${pretty(p.to)}`))).join("")) + folder("Eat and drink", food.map((p) => pin(p, "food", about(p, when(p)))).join(""))
    + folder("Shops and arcades", shop.map((p) => pin(p, "shop", about(p, when(p)))).join("")) + folder("Everything else", other.map((p) => pin(p, "see", about(p, when(p)))).join("")) + "</Document></kml>\n";
}

/* an iCalendar file (RFC 5545): Japan time throughout, lines folded at 75 bytes, and the same id each time it is made,
 * so importing a newer copy updates an entry instead of adding a second one */
const pretty = (iso) => { const d = dateOf(iso); return `${DAY[dayIndex(d)]} ${d.getUTCDate()} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()]}`; };
const next = (iso, n = 1) => new Date(dateOf(iso).getTime() + n * 86400000).toISOString().slice(0, 10);
function ics(S, now = new Date()) {
  const T = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const fold = (l) => { const out = []; let cur = "", n = 0; for (const c of l) { const b = Buffer.byteLength(c); if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; n = 0; } cur += c; n += b; } out.push(cur); return out.join("\r\n "); };
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, ""), count = {}, L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Japan Trip Kit//places.js//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${T(S.trip)}`, "X-WR-TIMEZONE:Asia/Tokyo",
    "BEGIN:VTIMEZONE", "TZID:Asia/Tokyo", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0900", "TZOFFSETTO:+0900", "TZNAME:JST", "END:STANDARD", "END:VTIMEZONE"];
  const local = (iso, m) => { const d = next(iso, Math.floor(m / 1440)); return `${d.replace(/-/g, "")}T${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}${String(m % 60).padStart(2, "0")}00`; };
  /* e: {key, title, date, time, end (minutes), days, text, place, link, alarm} */
  const add = (e) => {
    const k = `${S.trip}|${e.key}`, n = (count[k] = (count[k] || 0) + 1), id = crypto.createHash("sha256").update(`${k}|${n}`).digest("hex").slice(0, 24);
    L.push("BEGIN:VEVENT", `UID:${id}@japan-trip-kit`, `DTSTAMP:${stamp}`);
    if (e.time) { const a = mins(e.time); L.push(`DTSTART;TZID=Asia/Tokyo:${local(e.date, a)}`, `DTEND;TZID=Asia/Tokyo:${local(e.date, e.end != null && e.end > a ? e.end : a + 60)}`); }
    else L.push(`DTSTART;VALUE=DATE:${e.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${next(e.date).replace(/-/g, "")}`, "TRANSP:TRANSPARENT");
    L.push(`SUMMARY:${T(e.title)}`); if (e.place) L.push(`LOCATION:${T(e.place)}`); const text = (e.text || []).filter(Boolean).join("\n"); if (text) L.push(`DESCRIPTION:${T(text)}`); if (e.link) L.push(`URL:${e.link}`);
    if (e.alarm) L.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${T(e.title)}`, `TRIGGER:${e.alarm}`, "END:VALARM");
    L.push("END:VEVENT");
  };
  const where = (p) => [p.ja || p.name, p.address].filter(Boolean).join(" ");
  S.deadlines.forEach((x) => add({ key: `deadline|${x.what}`, title: x.what, date: x.date, time: x.time, end: x.time ? mins(x.time) + 15 : null, text: [x.note, x.link], link: x.link, alarm: x.time ? "-PT15M" : "PT9H" }));
  S.stays.forEach((x) => { add({ key: `in|${x.name}`, title: `Check in: ${x.name}`, date: x.from, time: x.check_in, text: [`Until ${pretty(x.to)}`, x.note, x.phone && `Phone: ${x.phone}`, linkOf(x)], place: where(x), link: linkOf(x) }); add({ key: `out|${x.name}`, title: `Check out: ${x.name}`, date: x.to, time: x.check_out, end: x.check_out ? mins(x.check_out) + 15 : null, text: [x.note] }); });
  [["train", S.trains], ["flight", S.flights]].forEach(([kind, list]) => list.forEach((x) => { const at = x.depart || x.arrive, a = at ? mins(at) : null, nights = x.arrive_date ? Math.round((dateOf(x.arrive_date) - dateOf(x.date)) / 86400000) : 0, b = x.depart && x.arrive ? mins(x.arrive) + nights * 1440 : null;
    add({ key: `${kind}|${x.from}|${x.to}|${x.name || ""}`, title: `${x.from} to ${x.to}${x.name ? ` (${x.name})` : ""}${at ? (x.depart ? "" : ": arrives") : ": time to come"}`, date: x.depart ? x.date : x.arrive_date || x.date, time: at, end: a == null ? null : b == null ? a + (x.depart ? 60 : 30) : b > a ? b : b + 1440,
      text: [x.seat && `Seat: ${x.seat}`, !x.depart && "Departure: time to come", x.arrive && `Arrives ${x.arrive}${nights ? ` on ${pretty(x.arrive_date)}` : ""}`, x.note, x.link].filter((t) => t && !(kind === "flight" && x.arrive && /^Departure: /.test(t))), place: x.depart || !at ? x.from : x.to, link: x.link, alarm: x.depart ? (kind === "flight" ? "-PT3H" : "-PT45M") : null }); }));
  S.places.filter((x) => x.date).forEach((x) => add({ key: `place|${x.id || x.name}`, title: `${x.booked ? "Booked" : "Plan"}: ${x.name}`, date: x.date, time: x.time, end: x.time ? mins(x.time) + (Number(x.minutes) || 90) : null, text: [x.note, x.line, x.hours && `Hours: ${sure(x.hours, x)}`, x.phone && `Phone: ${x.phone}`, linkOf(x)], place: where(x), link: linkOf(x), alarm: x.booked && x.time ? "-PT60M" : null }));
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}

/* one page by day that opens with no signal, in the look of guides/design-language.md: white, azuki red, ink. One file:
 * everything typed in, nothing fetched. The day buttons scroll with a script, not # links, because a # link blanks the
 * page when a chat shows it inside a frame. Without the script the page still reads from top to bottom. */
const CSS = `:root{--page:#ffffff;--band:#5b1a2b;--panel:#f3f4f6;--rule:#e1e4e8;--edge:#c4c9d0;--ink:#14181f;--body:#2c323b;--soft:#4d535e;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--page:#15161a;--band:#3d101c;--panel:#24262c;--rule:#2f323a;--edge:#4b505a;--ink:#f0f0f2;--body:#d6d8dd;--soft:#b3b7c0}}
*{box-sizing:border-box}body{margin:0;background:var(--page);color:var(--body);font:16px/1.5 "Helvetica Neue",Helvetica,Arial,"Hiragino Kaku Gothic ProN","Yu Gothic",sans-serif;-webkit-text-size-adjust:100%;overflow-wrap:anywhere}
header{background:var(--band);color:#fff}.w{max-width:48rem;margin:0 auto;padding:0 1rem}header .w{padding-top:1.5rem;padding-bottom:1.35rem}
h1{font-size:1.75rem;line-height:1.15;letter-spacing:-.01em;margin:0 0 .4rem}header p{margin:0}
nav{padding:1rem 0 0}nav div{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:.35rem}nav div+div{grid-template-columns:repeat(auto-fit,minmax(8.6rem,1fr));margin-top:.5rem}nav div:first-child button{padding:.15rem 0;line-height:1.35}nav small{display:block;font-size:.875rem;color:var(--soft)}
button,.a a{font:inherit;font-size:.9375rem;color:var(--ink);background:none;border:1px solid var(--edge);border-radius:2px;min-height:44px;padding:0 .75rem;cursor:pointer}
button:focus-visible,a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
h2{scroll-margin-top:.75rem;font-size:1.3rem;line-height:1.25;color:var(--ink);margin:2.5rem 0 0;padding-bottom:.5rem;border-bottom:2px solid var(--ink)}h2 span{color:var(--soft);font-weight:400;font-size:1rem;margin-left:.35rem}h2 b{font-size:1rem;margin-left:.6rem}
.i{padding:1rem 0 1.15rem;border-bottom:1px solid var(--rule)}.t{font-variant-numeric:tabular-nums;color:var(--ink);font-weight:700;margin:0 0 .1rem}.i:has(+h2),.i:last-child{border-bottom:0}
h3{font-size:1.125rem;line-height:1.3;color:var(--ink);margin:0 0 .25rem}.i p{margin:.3rem 0 0}.n{font-size:.9375rem}.stay{margin:.75rem 0 0;color:var(--soft)}.bed summary{display:flex;flex-wrap:wrap;align-items:center;gap:.25rem .9rem;min-height:44px;margin-top:.5rem;color:var(--soft);cursor:pointer;list-style:none}.bed summary::-webkit-details-marker{display:none}.bed summary span{color:var(--ink);font-size:.9375rem;border:1px solid var(--edge);border-radius:2px;padding:.55rem .75rem}.bed[open] summary span{background:var(--panel)}.bed:has(+.i){margin-bottom:.35rem}
.ja{background:var(--panel);color:var(--ink);padding:.7rem .85rem .75rem;margin-top:.75rem}.ja b{display:block;font-size:1.3rem;line-height:1.35}.ja span{display:block;font-size:1.0625rem;line-height:1.5}
.a{display:flex;flex-wrap:wrap;gap:.5rem;margin:.75rem 0 0!important}.a a{display:inline-flex;align-items:center;text-decoration:none}
@media(min-width:40rem){.i{display:grid;grid-template-columns:8.5rem 1fr;column-gap:1.25rem}.i>div{grid-column:2;min-width:0}.i>.t{grid-column:1;margin-top:.05rem}}
.up{position:fixed;right:1rem;bottom:1rem;background:var(--band);color:#fff;border-color:#fff;padding:0 1.1rem;font-weight:700}nav [aria-current]{border:2px solid var(--ink);background:var(--panel)}
@media print{nav,.a,.up{display:none}.i{break-inside:avoid}header{color:#000;background:none}}`;
const JUMP = `document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("button[data-to]"),h=b&&document.getElementById(b.getAttribute("data-to"));if(h){h.scrollIntoView();h.focus({preventScroll:true})}});(function(){var n=document.querySelector("nav"),u=document.querySelector(".up"),t=new Date(),z=function(x){return(x<10?"0":"")+x},i="d"+t.getFullYear()+"-"+z(t.getMonth()+1)+"-"+z(t.getDate()),b=n.querySelector("button[data-to='"+i+"']"),h=document.getElementById(i);if(b&&h){b.setAttribute("aria-current","date");h.insertAdjacentHTML("beforeend"," <b>Today</b>");h.scrollIntoView()}if(window.IntersectionObserver)new IntersectionObserver(function(e){u.hidden=e[0].isIntersecting}).observe(n)})()`;
const TBC = "time to come";
function page(S) {
  const ja = (p) => { const n = p.ja && p.ja !== p.name ? p.ja : p.address ? p.name : /[\u3040-\u9fff]/.test(p.name) ? p.name : ""; return n || p.address ? `<div class="ja" lang="ja">${n ? `<b>${esc(n)}</b>` : ""}${p.address ? `<span>${esc(p.address)}</span>` : ""}</div>` : ""; };
  const siteOf = (u) => { try { return `Open ${new URL(u).hostname.replace(/^www\./, "")}`; } catch { return "Open the page"; } };
  const out_ = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`;
  const act = (p) => `<p class="a">${out_(linkOf(p), "Open in Google Maps")}${p.phone ? `<a href="tel:${esc(p.phone.replace(/[^+\d]/g, ""))}">Call ${esc(tel(p.phone))}</a>` : ""}${p.link ? out_(p.link, "Website") : ""}</p>`;
  const item = (time, head, body, more) => `<section class="i">${time ? `<p class="t">${esc(time)}</p>` : ""}<div><h3>${esc(head)}</h3>${body.filter(Boolean).map((b) => `<p class="n">${esc(b)}</p>`).join("")}${more || ""}</div></section>`;
  const card = (time, head, body, p) => item(time, head, body, p ? ja(p) + act(p) : "");
  const placeCard = (p, d) => card([p.time, p.booked ? "booked" : ""].filter(Boolean).join(", "), p.name, [p.note && p.note !== (p.listed || {}).note ? p.note : "", p.booked ? noBooking(p.line) : p.line,
    p.week && d ? [`${DAY[dayIndex(dateOf(d))]} hours: ${dayOff(p, d) ? "closed that day" : sure(p.time ? openCell(p, { day: dayIndex(dateOf(d)), at: mins(p.time), date: d }) : dayHours(p, dayIndex(dateOf(d))), p)}.`, oddDays(p, d)].filter(Boolean).join(" ") : p.hours ? `Hours: ${sure(p.hours, p)}` : "", p.price ? `Price: ${inFull(p.price)} a head` : ""], p);
  /* how to get a table is no use once the table is booked */
  const noBooking = (t) => String(t || "").split(/(?<=[.!?])\s+/).filter((x) => !/\b(book|books|booked|booking|bookings|reserve|reservations?|sells? out|seats (?:open|are said))\b/i.test(x)).join(" ");
  /* "¥15.4–16.9k" is the guide's shorthand; on the page the yen are written out */
  const inFull = (t) => t.replace(/¥([\d.]+)(?:–([\d.]+))?k/g, (_, a, b) => { const y = (v) => Math.round(+v * 1000).toLocaleString("en-US"); return `¥${y(a)}${b ? `–${y(b)}` : ""}`; });
  /* a journey nobody has entered is said, so a gap never looks like a plan: between two stays, to and from the airport, home */
  const missing = (d) => { const a = S.stays.find((x) => x.to === d), b = S.stays.find((x) => x.from === d), on = (x) => x.date === d || x.arrive_date === d;
    if ((!a && !b) || rides.some(([x, f]) => !f && on(x))) return "";
    const at = (x) => mins(x.depart || x.arrive || "00:00"), fl = rides.filter(([x, f]) => f && on(x)).map(([x]) => x).sort((x, y) => at(x) - at(y)), gap = (x, y) => `Getting from ${x} to ${y}: not added yet.`;
    const near = a && b && (a.name === b.name || (a.lat != null && b.lat != null && Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 91) < 15));
    if (near) return "";
    if (!fl.length) return a && b ? gap(a.name, b.name) : a ? (d === S.end ? "Getting home: not added yet." : "") : d === S.start ? `Getting to ${b.name}: not added yet.` : "";
    const up = fl.find((x) => x.date === d), down = fl.filter((x) => (x.arrive_date || x.date) === d).pop();
    return [a && up ? gap(a.name, up.from) : "", b && down ? gap(down.to, b.name) : ""].filter(Boolean).join(" "); };
  const ride = (x, flight) => item(x.depart ? `${x.depart}${x.arrive ? ` to ${x.arrive}` : ""}` : x.arrive ? `Arrives ${x.arrive}` : cap(TBC), `${x.from} to ${x.to}`, [x.name, x.seat && `Seat ${x.seat}`, !x.depart && x.arrive && !flight ? `Departure ${TBC}` : "", x.arrive_date && x.arrive_date !== x.date && x.depart ? `Arrives ${pretty(x.arrive_date)}` : "", x.note], x.link ? `<p class="a">${out_(x.link, siteOf(x.link))}</p>` : "");
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), out = [], days = [], rides = [...S.trains.map((x) => [x, false]), ...(S.flights || []).map((x) => [x, true])];
  if (S.start) for (let d = S.start; d <= S.end; d = next(d)) days.push(d);
  const go = (to, t) => `<button type="button" data-to="${esc(to)}">${esc(t)}</button>`;
  const h2 = (id, text, small) => `<h2 id="${id}" tabindex="-1">${esc(text)}${small ? ` <span>${esc(small)}</span>` : ""}</h2>`;
  const town = (x) => (x.city ? title(norm(x.city)) : "Anywhere"), key = (c) => norm(c).replace(/ /g, "-"), loose = S.places.filter((x) => !x.date), cities = [...new Set(loose.map(town))];
  /* the undated places round the hotel, for a day with nothing on it */
  const nearBy = (b, d) => (b && b.lat != null ? cities.filter((c) => loose.some((x) => town(x) === c && x.lat != null && (!d || (!dayOff(x, d) && !(x.week && /^~?closed/i.test(dayHours(x, dayIndex(dateOf(d))))))) && Math.hypot((x.lat - b.lat) * 111, (x.lng - b.lng) * 91) < 25)) : []);
  /* why a day has no such link: everything saved near the bed is closed that day */
  const shutAll = (b, d) => { const open = nearBy(b, d); return nearBy(b, "").filter((c) => !open.includes(c)).map((c) => ` Everything you saved in ${c} is closed that day.`).join(""); };
  days.forEach((d) => {
    const items = [...rides.filter(([x]) => (x.depart ? x.date : x.arrive_date || x.date) === d).map(([x, f]) => [x.depart || x.arrive ? mins(x.depart || x.arrive) : 1, ride(x, f)]),
      ...S.stays.filter((x) => x.to === d).map((x) => [x.check_out ? mins(x.check_out) : 0, card(x.check_out || "", `Check out: ${x.name}`, [x.check_out ? "" : "Check-out time not added yet"])]), ...S.stays.filter((x) => x.from === d).map((x) => [x.check_in ? mins(x.check_in) : 900, card(x.check_in || "", `Check in: ${x.name}`, [`Until ${pretty(x.to)}`, x.note], x)]),
      ...S.places.filter((x) => x.date === d).map((x) => [x.time ? mins(x.time) : 1500, placeCard(x, d)])].sort((a, b) => a[0] - b[0]);
    const bed = S.stays.find((x) => x.from < d && x.to > d), hol = holiday(d);
    out.push(h2(`d${d}`, pretty(d), `Day ${days.indexOf(d) + 1}`), hol ? `<p class="stay">Public holiday: ${esc(hol)}. Some places keep other hours.</p>` : "", bed ? `<details class="bed"><summary>Sleeping at ${esc(bed.name)} <span>Address</span></summary>${ja(bed)}${act(bed)}</details>` : "", missing(d) ? `<p class="stay">${esc(missing(d))}</p>` : "", items.map((x) => x[1]).join("\n").replace('<div class="ja"', '<p class="n">Show a taxi driver:</p><div class="ja"'), items.length ? "" : `<p class="stay">Nothing fixed.${nearBy(bed, d).map((c) => ` ${go(`c${key(c)}`, `Any day: ${c}`)}`).join("")}${shutAll(bed, d)}</p>`);
  });
  cities.forEach((c) => out.push(h2(`c${esc(key(c))}`, `Any day in ${c}`), ...loose.filter((x) => town(x) === c).map((x) => placeCard(x))));
  if (S.stays.length) out.push(h2("stays", "Where you sleep"), ...S.stays.map((x) => card(`${pretty(x.from)} to ${pretty(x.to)}`, x.name, [x.note], x)));
  if (S.deadlines.length) out.push(h2("book", "To book"), ...S.deadlines.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map((x) => item(`${pretty(x.date)}${x.time ? `, ${x.time} in Japan` : ""}`, x.what, [x.note], x.link ? `<p class="a">${out_(x.link, siteOf(x.link))}</p>` : "")));
  const cell = (d) => { const [w, n] = pretty(d).split(" "); return go(`d${d}`, w).replace(/>([^<]*)<\/button>$/, ` aria-label="${esc(pretty(d))}"><small>${w}</small><b>${n}</b></button>`); };
  const nav = `<div>${days.map(cell).join("")}</div><div>` + [...cities.map((c) => go(`c${key(c)}`, `Any day: ${c}`)), S.stays.length ? go("stays", "Hotels") : "", S.deadlines.length ? go("book", "To book") : ""].join("") + "</div>";
  return `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(S.trip)}</title><style>${CSS}</style></head><body>\n<header><div class="w"><h1>${esc(S.trip)}</h1><p>${S.start ? `${esc(pretty(S.start))} to ${esc(pretty(S.end))}. ` : ""}This page works with no signal. Show the grey boxes to a taxi driver.</p></div></header>\n<main class="w" style="padding-bottom:4rem"><nav aria-label="Days" id="days" tabindex="-1">${nav}</nav>\n${out.filter(Boolean).join("\n")}\n</main><button type="button" class="up" data-to="days" hidden>Days</button><script>${JUMP}</script></body></html>\n`;
}
/* nights with nowhere to sleep, and nights with two hotels. A night spent on a plane or an overnight train needs no bed */
function nights(S) {
  if (!S.stays.length || !S.start) return [];
  const gap = [], twice = {}, moving = (d) => [...S.trains, ...S.flights].some((x) => (x.arrive_date && x.date <= d && x.arrive_date > d));
  const lands = S.flights.map((x) => (x.depart ? null : x.arrive_date || x.date)).filter(Boolean).sort()[0], leaves = S.flights.filter((x) => x.depart && !x.arrive).map((x) => x.date).sort().pop();
  for (let d = S.start; d < S.end; d = next(d)) { if ((lands && d < lands && !S.stays.some((x) => x.from <= d)) || (leaves && d >= leaves && !S.stays.some((x) => x.to > d))) continue;
    const beds = S.stays.filter((x) => x.from <= d && x.to > d); if (!beds.length && !moving(d)) gap.push(d); if (beds.length > 1) (twice[beds.map((x) => x.name).join(" and ")] = twice[beds.map((x) => x.name).join(" and ")] || []).push(d); }
  const runs = (list) => { const out = []; list.forEach((d) => { const l = out[out.length - 1]; if (l && next(l[1]) === d) l[1] = d; else out.push([d, d]); }); return out.map(([a, b]) => (a === b ? `the night of ${pretty(a)}` : `the nights of ${pretty(a)} to ${pretty(b)}`)).join(", and "); };
  return [...(gap.length ? [`- No bed for ${runs(gap)}. Add the hotel, or give the overnight train or flight an "arrive_date".`] : []), ...Object.entries(twice).map(([n, d]) => `- Two hotels for ${runs(d)}: ${n}. Check the dates.`)];
}
function save(o) {
  if (o.example) return JSON.stringify(EXAMPLE, null, 2) + "\n";
  if (!o._[0]) fail(`save needs a file. "save --example" prints one to copy.\n${HELP}`);
  const S = readTrip(o._[0]), dir = path.resolve(o.out || "my-trip"), slug = norm(S.trip).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "trip";
  fs.mkdirSync(dir, { recursive: true });
  const put = (ext, t) => { const f = path.join(dir, `${slug}.${ext}`); fs.writeFileSync(f, t); return f; };
  const every = [...S.stays, ...S.places], names = (list) => [...new Set(list.map((p) => p.name))], files = [put("kml", kml(S)), put("ics", ics(S)), put("html", page(S))], pins = names(every), lost = names(every.filter((p) => p.lat == null)), noja = names(every.filter((p) => !p.address));
  const shut = every.filter((p) => p.closed), off = S.places.filter((p) => p.date && p.week && openAt(p, { day: dayIndex(dateOf(p.date)), at: p.time ? mins(p.time) : null, date: p.date }) === false), late = [...S.trains, ...S.flights].filter((x) => !x.depart && !x.arrive).concat(S.trains.filter((x) => !x.depart && x.arrive));
  const check = [...nights(S), ...S.guesses.map((g) => `- ${g}`), ...shut.map((p) => `- ${p.name}: ${p.closed}`),
    ...off.map((p) => { const w = dayIndex(dateOf(p.date)); return `- ${p.name} looks shut on ${pretty(p.date)}${p.time ? ` at ${p.time}` : ""}: ${dayOff(p, p.date) ? `it closes ${((p.hours || "").match(/also closed ([^;]*)/) || [])[1]}` : dayHours(p, w)}`; }),
    ...(late.length ? [`- Times to come: ${late.map((x) => `${x.from} to ${x.to} on ${pretty(x.date)}`).join("; ")}. Add them when you have the ticket and run this again.`] : []),
    ...(lost.length ? [`- Not on the map, because their position isn't known: ${lost.join(", ")}. Add "position" (right-click the place in Google Maps to copy it) and run this again.`] : []), ...(noja.length ? [`- No Japanese address: ${noja.join(", ")}. Add "address".`] : [])];
  return ["Made:", `- Map, ${plural(pins.length - lost.length, "pin")}: ${files[0]}`, "  On a computer, open google.com/mymaps, choose Create a new map, then Import, and pick this file. On the phone it is in Google Maps under You, then Maps.",
    `- Calendar: ${files[1]}`, "  iPhone: send it to yourself and open it. Google Calendar: on a computer, Settings, then Import. Put it in a calendar of its own, so it can be deleted in one go.",
    `- Page by day, which works offline: ${files[2]}`, "  One file with nothing to fetch. Send it to the phone and save it there (Files on iPhone, Downloads on Android), or publish it as it is.",
    ...(check.length ? ["", "Check:", ...check] : [])].join("\n");
}

function main(argv) {
  const cmd = argv[0];
  if (!cmd || cmd === "help" || cmd === "--help") return USAGE;
  if (!OPTS[cmd]) fail(`unknown command "${cmd}"\n${USAGE}`);
  if (argv.includes("--help")) return cmd === "save" ? `${USAGE}\n\n${HELP}` : USAGE;
  const o = parse(argv.slice(1), cmd);
  return { find, show, save, kinds: kindsText, districts: districtsText }[cmd](o);
}
if (require.main === module) {
  try { process.stdout.write(main(process.argv.slice(2)).replace(/\n*$/, "\n")); }
  catch (e) { if (!(e instanceof Stop)) throw e; console.error(`places.js: ${e.message}`); process.exit(1); }
}
module.exports = { main, ics, kml, page, readTrip, EXAMPLE, db, dayOff, holiday, next, dateOf, title, linkOf, pretty, openAt, dayHours };
