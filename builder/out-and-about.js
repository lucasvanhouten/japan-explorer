#!/usr/bin/env node
/* out-and-about.js — the page and the iPhone widget for walking around with: what is open near you now, on your own trip.
 * Plain Node, nothing to install.
 *
 *   node builder/places.js save --example > my-trip.json      the file to fill in: stays, trains, bookings, places you like
 *   node builder/out-and-about.js my-trip.json --out phone
 *
 * Writes  phone/out-and-about.html          one file: list, street map and days. Publish it, or send it
 *         phone/near-me-now/widget.js, widget.json   the Home Screen widget; guides/out-and-about.md says how to put it on a phone
 *
 * The places come from builder/eat-and-shop.json, the streets from builder/streets/, the page from guides/out-and-about-template.html and
 * the widget from builder/near-me-now.js. Change the look there and run this again; never edit what it writes.
 */
"use strict";
const fs = require("fs"), path = require("path"), K = require("./places.js"), S = require("./streets.js");
const HELP = `usage: node builder/out-and-about.js <trip file> [--out folder] [--hotel 2] [--no-fetch]
  <trip file>   the same file that "node builder/places.js save" takes; "node builder/places.js save --example" prints one to copy
  --out         where to write (default: phone)
  --hotel 2     also writes near-me-now-hotel-2, a copy of the widget that opens at the second hotel: to look at, not to publish
  --no-fetch    don't ask OpenStreetMap for the streets of towns the kit has no map of`;
class Stop extends Error {}
const fail = (m) => { throw new Stop(m); };
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 91.3);
const DAYMS = 86400000, WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const KIND = { ramen: "Ramen", "conveyor-sushi": "Conveyor sushi", sushi: "Sushi", izakaya: "Izakaya", "natural-wine": "Natural wine", yakitori: "Yakitori", yakiniku: "Yakiniku", teppanyaki: "Teppanyaki", "hot-pot": "Hot pot", tempura: "Tempura", tonkatsu: "Tonkatsu", eel: "Eel", soba: "Soba", udon: "Udon",
  "set-meals": "Set meals", asian: "Asian", curry: "Curry", gyoza: "Gyoza", chinese: "Chinese", kaiseki: "Kaiseki", "modern-japanese": "Modern Japanese", seafood: "Seafood", yatai: "Street stall", pizza: "Pizza", italian: "Italian", french: "French", spanish: "Spanish", bistro: "Bistro", "local-dishes": "Local dishes", burger: "Burgers", western: "Western",
  vegetarian: "Vegetarian", breakfast: "Breakfast", sweets: "Sweets", coffee: "Coffee", tea: "Tea", "listening-bar": "Listening bar", club: "Club", cocktails: "Cocktails", whisky: "Whisky", "craft-beer": "Craft beer", sake: "Sake", "wine-bar": "Wine bar", standing: "Standing bar", bar: "Bar", other: "Food",
  arcade: "Arcade", toys: "Toys", manga: "Manga", clothing: "Clothing", craft: "Craft", knives: "Knives", homeware: "Homeware", books: "Books", records: "Records", cameras: "Cameras", galleries: "Gallery", "food-gifts": "Food to take home", vintage: "Vintage", "hi-fi": "Hi-fi", perfume: "Perfume" };
const CAFE = ["coffee", "tea", "sweets"], BAR = ["bar", "wine-bar", "standing", "listening-bar", "club", "cocktails", "whisky", "craft-beer", "sake"];
/* what they wrote as "kind", in their own words, put under the page's four */
const ownKind = (k) => /caf[eé]|coffee|\btea|bakery|sweets|dessert|patisserie|kissa/.test(k) ? "c" : /\bbar\b|\bpub\b|brewery|taproom|cocktail|club|whisky/.test(k) ? "b" : /shop|store|arcade|market|boutique|gallery|vintage|records/.test(k) ? "s" : /restaurant|food|ramen|soba|udon|noodle|sushi|izakaya|diner|bistro|grill|tempura|curry|pizza|yaki/.test(k) ? "f" : "o";
const kindLetter = (p) => p.near || (p.shop ? "s" : CAFE.includes((p.kinds || [])[0]) ? "c" : BAR.includes((p.kinds || [])[0]) ? "b" : p.kinds ? "f" : ownKind(String(p.kind || "").toLowerCase()));
const clip = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t; const c = t.slice(0, n + 1); return c.slice(0, Math.max(c.lastIndexOf(" "), 1)).replace(/[\s,;:.–-]+$/, ""); };

/* ───────────── what the trip needs ───────────── */
function gather(T, warn) {
  const D = K.db(), blind = T.stays.filter((s) => s.lat == null);
  if (!T.stays.length) fail("the trip file has no stays. Out and about starts from where you sleep: add each hotel with its dates.");
  if (blind.length) fail(`no position for ${blind.map((s) => s.name).join(", ")}. Add "position": "35.6591,139.7006" to ${blind.length > 1 ? "each" : "it"}: latitude, then longitude, from the hotel's Google Maps page.`);
  const all = D.places.filter((p) => !p.closed && p.lat != null), hub = {};
  for (const c of Object.keys(D.cities)) { const P = all.filter((p) => p.city === c); if (P.length) hub[c] = ["lat", "lng"].reduce((o, k) => ({ ...o, [k]: P.map((p) => p[k]).sort((a, b) => a - b)[P.length >> 1] }), {}); }
  /* a stay belongs to the guide's city it stands in, else to its own town */
  const townOf = (s) => { const c = Object.keys(hub).sort((a, b) => km(hub[a], s) - km(hub[b], s))[0]; return c && km(hub[c], s) < 14 ? K.title(c) : s.city ? K.title(String(s.city).replace(/-/g, " ")) : s.name; };
  const stays = T.stays.slice().sort((a, b) => (a.from < b.from ? -1 : 1)).map((s) => ({ ...s, town: townOf(s) }));
  const mine = T.places.filter((p) => { if (p.lat == null) warn(`${p.name}: no position, so it is on the Days page and not on the map. Add "position".`); return p.lat != null; });
  const near = (p, list, d) => list.some((s) => km(p, s) < d), cities = new Set(stays.map((s) => s.town.toLowerCase())); mine.forEach((p) => p.city && cities.add(p.city));
  const from = [...stays, ...mine], rows = new Map();
  all.filter((p) => p.near && (cities.has(p.city) ? near(p, from, 25) : near(p, stays, 6))).forEach((p) => rows.set(p.id, { ...p }));
  /* where the guide has few places to walk into, its places to book are worth knowing too */
  const thin = (s) => [...rows.values()].filter((p) => km(p, s) < 14).length < 20; stays.filter(thin).forEach((s) => all.filter((p) => !p.near && km(p, s) < 14).forEach((p) => rows.has(p.id) || rows.set(p.id, { ...p })));
  mine.forEach((p, i) => { const id = p.id || `own-${i}`, old = rows.get(id); rows.set(id, { ...(old || {}), ...p, id, saved: p.saved !== false, seats: [...((old || {}).seats || []), ...(p.date ? [{ date: p.date, time: p.time, booked: p.booked }] : [])] }); });
  const places = [...rows.values()], towns = [...new Set(stays.map((s) => s.town))];
  const townName = (p) => { const s = stays.slice().sort((a, b) => km(a, p) - km(b, p))[0], c = p.city ? K.title(String(p.city).replace(/-/g, " ")) : ""; if (km(s, p) < 14) return s.town; return c || s.town; };
  places.forEach((p) => { p.town = townName(p); if (!towns.includes(p.town)) towns.push(p.town); p.k = kindLetter(p); p.what = KIND[(p.kinds || [])[0]] || (p.kind ? K.title(String(p.kind)) : "");
    if (!p.short) p.short = clip(p.name, 22); if (!p.hook) p.hook = p.note && p.note !== (p.listed || {}).note && p.note.length <= 38 ? [p.note, ""] : p.what ? [p.kinds && !p.shop && !p.walk ? `${p.what}, book ahead` : p.what, ""] : ["On your list", ""]; });
  for (const t of new Set(stays.map((s) => s.town))) { const n = places.filter((p) => p.town === t).length, dark = places.filter((p) => p.town === t && !p.week).length; if (n < 8) warn(`${t} has ${n === 1 ? "1 place" : `${n} places`}${n ? "" : ", so its list is empty"}. Add good ones near the hotel to "places", with hours.`); else if (dark > n / 2) warn(`${t}: ${dark} of ${n} places have no hours, so they never show as open. Add "hours" to your own.`); }
  stays.slice(1).forEach((s, i) => { const a = stays[i]; if (a.town !== s.town && km(a, s) > 14 && ![...T_(T.trains), ...T_(T.flights)].some((x) => [x.date, x.arrive_date].includes(s.from))) warn(`no journey from ${a.town} to ${s.town} on ${s.from}, so Days doesn't show one. Add it to "trains" (a bus or a drive can go there too).`); });
  /* a table on a day the place is shut, and a train or flight that says no time */
  mine.concat(T.places.filter((p) => p.lat == null)).forEach((p) => { if (!p.date || !p.week) return; const day = (K.dateOf(p.date).getUTCDay() + 6) % 7, [h, m] = (p.time || "").split(":").map(Number), at = p.time ? h * 60 + m : null; if (K.openAt(p, { day, at, date: p.date }) === false) warn(`${p.name} looks shut on ${K.pretty(p.date)}${p.time ? ` at ${p.time}` : ""} (that day: ${K.dayOff(p, p.date) ? "closed" : K.dayHours(p, day).replace("~", "")}). Check the booking with them.`); });
  [...T_(T.trains), ...T_(T.flights)].filter((x) => !x.depart && !x.arrive).forEach((x) => warn(`${x.from} to ${x.to} on ${x.date} has no time, so Days shows it without one. Add "depart" and "arrive".`));
  /* the days when a usual week proves little: New Year, Obon and public holidays */
  const first = K.next(T.start, -1), last = K.next(T.end, 1), odd = {}, days = []; for (let d = first; d <= last; d = K.next(d)) { days.push(d); const h = K.holiday(d), md = d.slice(5); if (h || md >= "12-29" || md <= "01-04") odd[d] = md >= "12-29" || md <= "01-04" ? "New Year" : h; else if (md >= "08-13" && md <= "08-16") odd[d] = "Obon"; }
  places.forEach((p) => { p.off = days.filter((d) => K.dayOff(p, d)); });
  return { ...T, stays, places, towns, odd, days };
}

/* the maps under it all: the kit's own, and one from OpenStreetMap for each stay outside them */
function streets(G, out, fetch, warn) {
  const inside = (m, p, pad = 0) => p.lat > m.core[0] - pad && p.lat < m.core[2] + pad && p.lng > m.core[1] - pad && p.lng < m.core[3] + pad, have = [];
  for (const n of S.names()) { const m = S.read(n); if (G.stays.some((s) => inside(m, s, 0.02)) || G.places.some((p) => p.saved && inside(m, p))) have.push([n, m]); }
  const cache = path.join(out, "streets"), bare = [];
  for (const s of G.stays) { if (have.some(([, m]) => inside(m, s))) continue; const n = `at-${s.lat.toFixed(3)}-${s.lng.toFixed(3)}`, f = path.join(cache, `${n}.json`);
    if (fs.existsSync(f)) { have.push([n, JSON.parse(fs.readFileSync(f, "utf8"))]); continue; }
    if (!fetch) { bare.push(s.town); continue; }
    try { const m = S.around(s.lat, s.lng, 1.8); fs.mkdirSync(cache, { recursive: true }); fs.writeFileSync(f, JSON.stringify(m)); have.push([n, m]); } catch (e) { bare.push(s.town); warn(`${s.town}: ${e.message}. Its map shows the places without streets; run this again later.`); } }
  if (!fetch && bare.length) warn(`no streets for ${[...new Set(bare)].join(", ")}: run again without --no-fetch.`);
  return have.map(([, m]) => m);
}

/* ───────────── the page ───────────── */
/* "🟢 [Tabelog](https://…) · phone 092-409-5001 · walk in" → words and links */
const channels = (t) => String(t || "").replace(/^[^\w[]+/u, "").split(" · ").map((x) => { const m = /^\[([^\]]+)\]\((.+)\)$/.exec(x); return m ? [m[1], m[2]] : [x]; }).filter((x) => x[0] && !/^phone/.test(x[0]) && x[0] !== "walk in");
const first = (t) => { const m = /^.{25,}?[.!?](?= [A-Z])/.exec(t || ""); return m ? m[0] : t; };
function pageData(G, maps) {
  const D = K.db(), row = (p) => { const o = { i: p.id, n: p.name, j: p.ja && p.ja !== p.name ? p.ja : undefined, k: p.k, w: p.what, h: p.near ? p.hook.join("") : first(p.line) || (!p.kinds && p.note) || p.what || p.hook.join(""), l: p.line && p.line !== first(p.line) || p.near && p.line ? p.line : undefined, t: p.town, d: p.district, y: p.lat, x: p.lng, m: K.linkOf(p),
      o: p.week, u: p.unsure || p.own_hours || (p.maybe || []).length ? 1 : undefined, off: p.off.length ? p.off : undefined, hr: p.hours ? p.hours.replace(/~/g, "") : undefined, p: p.price, b: channels(p.book).length ? channels(p.book) : undefined, g: p.kinds ? (p.shop ? undefined : p.walk ? 1 : 0) : undefined, a: p.address, c: p.phone, s: p.saved ? 1 : undefined, q: p.seats && p.seats.length ? p.seats : undefined, r: p.note && p.saved ? p.note : undefined, z: p.link };
    return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== "")); };
  const spots = [], seen = new Set(), add = (n, y, x, alt, t) => { const k = `${n}|${y.toFixed(2)}|${x.toFixed(2)}`; if (!seen.has(k)) { seen.add(k); spots.push([n, +y.toFixed(5), +x.toFixed(5), alt || "", t]); } };
  G.towns.map((t) => t.toLowerCase()).forEach((c) => [...(D.districts[c] || []), ...((D.landmarks || {})[c] || [])].forEach((d) => add(d[0], d[1], d[2], d[3].join(" "), 0)));
  maps.forEach((m) => { m.stations.forEach(([n, y, x, ja]) => add(`${n} Station`, y, x, ja === n ? "" : ja, 1)); (m.sights || []).forEach(([n, y, x, ja]) => add(n, y, x, ja === n ? "" : ja, 1)); });
  const ride = (x, kind) => ({ kind, date: x.depart ? x.date : x.arrive_date || x.date, at: x.depart || x.arrive, to: x.depart && x.arrive ? x.arrive : undefined, title: !x.depart && x.arrive ? `Arrive: ${x.to}` : `${x.from} to ${x.to}`, text: [!x.depart && x.arrive ? `From ${x.from}` : "", x.name, x.seat && `Seat ${x.seat}`, x.note].filter(Boolean).join(". "), link: x.link });
  /* a hotel's usual hours can't come before you land, or after your train has left: then the day's order says it, with no time */
  const rides = [...T_(G.trains), ...T_(G.flights)], land = (d) => rides.filter((x) => x.arrive && (x.arrive_date || x.date) === d).map((x) => x.arrive).sort().pop(), leave = (d) => rides.filter((x) => x.depart && x.date === d).map((x) => x.depart).sort()[0], m = (t) => +t.split(":")[0] * 60 + +t.split(":")[1];
  const inAt = (s) => { const l = land(s.from); return l && (!s.check_in || m(l) > m(s.check_in)) ? { z: m(l) + 1 } : { at: s.check_in }; }, outAt = (s) => { const l = leave(s.to); return l && (!s.check_out || m(l) < m(s.check_out)) ? { z: m(l) - 1 } : { at: s.check_out }; };
  const steps = [...T_(G.trains).map((x) => ride(x, "train")), ...T_(G.flights).map((x) => ride(x, "flight")), ...G.stays.flatMap((s, i) => [{ kind: "in", date: s.from, ...inAt(s), title: `Check in: ${s.name}`, text: s.note, stay: i }, { kind: "out", date: s.to, ...outAt(s), title: `Check out: ${s.name}`, stay: i }]),
    ...G.places0.filter((p) => p.date).map((p) => { const hit = G.places.find((q) => (p.id ? q.id === p.id : q.name === p.name)); return { kind: p.booked ? "booked" : "plan", date: p.date, at: p.time, title: p.name, text: p.note && p.note !== (p.listed || {}).note ? p.note : hit && hit.near ? hit.hook.join("") : "", place: hit ? hit.id : undefined, link: hit ? undefined : p.link }; }),
    ...T_(G.deadlines).filter((d) => d.date >= G.start && d.date <= G.end).map((d) => ({ kind: "todo", date: d.date, at: d.time, title: d.what, text: d.note, link: d.link }))].map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== "" && v !== null)));
  return { trip: G.trip, start: G.start, end: G.end, odd: G.odd, towns: G.towns, stays: G.stays.map((s) => ({ n: s.name, j: s.ja, y: s.lat, x: s.lng, from: s.from, to: s.to, t: s.town, m: K.linkOf(s), a: s.address, c: s.phone })), steps, spots, places: G.places.map(row), maps: maps.map(({ about, stations, sights, ...m }) => ({ ...m, stations: stations.map((s) => s.slice(0, 3)) })) };
}
const T_ = (x) => x || [];

/* ───────────── the widget ───────────── */
/* the packer is the widget's own unpacker run backwards, so the two can never disagree */
function packer(src) {
  const body = src.split(/\/\/ decoder: begins.*\n/)[1].split("\n// decoder: ends")[0], K_ = JSON.parse(/const K = (\[[^\]]*\])/.exec(src)[1]);
  const back = [["(src, n) =>", "(data) =>"], ["const raw = new Uint8Array(n)", "const n = data.length, res = [], raw = new Uint8Array(n)"], ["for (let i = 0; i < 4; i++) x = (x << 8 | src[i]) >>> 0;", ""], ["y = x <= mid ? 1 : 0", "y = data[pos] >> b & 1"], ["x = (x << 8 | src[at++]) >>> 0;", "res.push(hi >>> 24);"], ["return raw;", "res.push(hi >>> 24, hi >>> 16 & 255, hi >>> 8 & 255, hi & 255); return res;"]];
  let e = body; for (const [a, b] of back) { if (!e.includes(a)) fail(`builder/near-me-now.js: its decoder changed ("${a.slice(0, 40)}" is gone), so nothing can be packed for it. Put the released file back.`); e = e.replace(a, () => b); }
  return new Function("K", e + "\nreturn unpack")(K_);
}
const ABC = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((c) => !'"\\`'.includes(c)).join("");
function text91(bytes) { let o = "", v = 0, b = 0; for (const c of bytes) { v |= c << b; b += 8; while (b >= 13) { const k = v & 8191; v >>>= 13; b -= 13; o += ABC[k % 91] + ABC[Math.floor(k / 91)]; } } if (b) o += ABC[v % 91] + ABC[Math.floor(v / 91)]; return o; }
function weekText(p) {
  if (!p.week) return "~?";
  const t = (x) => { const [h, m] = x.split(":"); return `${+h}${m === "00" ? "" : ":" + m}`; }, span = (s) => { let [a, b] = s.split("-"); const [ah, bh] = [+a.split(":")[0], +b.split(":")[0]]; if (bh < ah || (bh === ah && b <= a)) b = `${bh + 24}:${b.split(":")[1]}`; return `${t(a)}-${t(b)}`; };
  const d = [6, 0, 1, 2, 3, 4, 5].map((i) => (p.week[i] || "").split(" ").filter(Boolean).map(span).join("+"));
  return (p.unsure || p.own_hours || (p.maybe || []).length ? "~" : "") + (new Set(d).size === 1 ? d[0] : d.join(","));
}
const grid = (p) => [Math.round((p.lat - 30) * 12000), Math.round((p.lng - 128) * 12000)];
/* the best of each block: while there are too many, the one with the most of its kind around it goes, the weaker first */
function thinOut(list, n, stays) {
  const worth = (p) => (p.saved || !p.kinds && !p.near ? 1e6 : 0) + ((p.marks || "").includes("⭐") ? 30 : 0) + ((p.marks || "").includes("✓") ? 12 : 0) + (p.awards ? 10 : 0) + (p.week ? 6 : 0) + (p.unsure ? 0 : 3) + (p.tabelog ? (p.tabelog - 3.3) * 20 : p.google ? (p.google - 4) * 10 : 0);
  const L = list.map((p) => ({ p, v: worth(p), far: Math.min(...stays.map((s) => km(s, p))), crowd: 0, on: true }));
  const by = L.map((a) => L.filter((b) => a !== b && a.p.k[0] === b.p.k[0]).map((b) => [b, km(a.p, b.p)]).filter(([, d]) => d < 0.7).map(([b, d]) => [b, 1 - d / 0.7])); L.forEach((a, i) => { a.by = by[i]; a.crowd = a.by.reduce((s, [, w]) => s + w, 0); });
  for (let left = L.length; left > n; left--) { let worst = null, top = -Infinity; for (const a of L) if (a.on) { const c = a.crowd * 2 + Math.min(12, a.far) * 0.8 - a.v / 4; if (c > top) { top = c; worst = a; } } worst.on = false; worst.by.forEach(([b, w]) => { b.crowd -= w; }); }
  return L.filter((a) => a.on).map((a) => a.p);
}
/* the streets round the places, for a map a few hundred metres wide: 6,000 steps to a degree, the emptiest blocks first */
function streetLines(maps, pts, room) {
  const at = (p) => [p[1] * 0.06, p[0] * 0.06], cell = (x, y) => `${Math.floor(x / 14)},${Math.floor(y / 14)}`, want = new Map(); pts.forEach((p) => { const X = p.lng * 6000, Y = p.lat * 6000; for (let a = -14; a <= 14; a += 14) for (let b = -14; b <= 14; b += 14) { const k = cell(X + a, Y + b); want.set(k, (want.get(k) || 0) + (a || b ? 0.5 : 1) * (p.saved || !p.kinds ? 4 : 1)); } });
  const hits = (l) => { const s = new Map(); for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 5)); for (let j = 0; j < n; j++) { const k = cell(a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n); if (want.has(k)) s.set(k, (s.get(k) || 0) + Math.hypot(a[0] - b[0], a[1] - b[1]) / n); } } return s; };
  const round = (l, tol) => S.thin(l, tol).map(([x, y]) => [Math.round(x), Math.round(y)]).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]), road = [], pool = [], water = [], park = [];
  for (const m of maps) { for (const k of ["major", "minor", "coast"]) for (const l of S.unpack(m[k], m.mid)) { /* cut to the pieces near a place */
        const p = l.map(at); let run = []; const flush = () => { if (run.length > 1) { const r = round(run, 1.2); if (r.length > 1 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) + r.length > 7) pool.push({ l: r, big: k !== "minor" ? 2.2 : 1 }); } run = []; };
        p.forEach((q, i) => { const on = (z) => z && want.has(cell(z[0], z[1])); if (on(q) || on(p[i - 1]) || on(p[i + 1])) run.push(q); else flush(); }); flush(); }
    for (const [k, to] of [["water", water], ["park", park]]) for (const l of S.unpack(m[k], m.mid)) { const r = round(l.map(at), 2), n = r.filter(([x, y]) => want.has(cell(x, y))).length; if (r.length > 3 && S.areaOf(r) > 40 && (n || S.areaOf(r) > 900)) to.push(r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r); } }
  const have = new Map(); let left = room, areas = 0; pool.forEach((c) => { c.hit = hits(c.l); });
  const gain = (c) => { let g = 0; for (const [k, len] of c.hit) g += Math.min(3, want.get(k)) * len * Math.max(0, 1 - (have.get(k) || 0) / 45); return (g * c.big) / (c.l.length + 1.5); };
  pool.forEach((c) => { c.g = gain(c); }); pool.sort((a, b) => a.g - b.g);
  while (left > 0 && pool.length) { const c = pool.pop(), g = gain(c); if (g <= 0.3) continue; if (pool.length && g < pool[pool.length - 1].g * 0.98) { c.g = g; let a = 0, b = pool.length; while (a < b) { const m = (a + b) >> 1; if (pool[m].g < g) a = m + 1; else b = m; } pool.splice(a, 0, c); continue; } road.push(c.l); left -= c.l.length + 1; for (const [k, len] of c.hit) have.set(k, (have.get(k) || 0) + len); }
  const biggest = (a, n) => { const o = []; for (const l of a.sort((x, y) => S.areaOf(y) - S.areaOf(x))) { if (areas + l.length > n) continue; areas += l.length; o.push(l); } return o; };
  return { road, water: biggest(water, room * 0.12), park: biggest(park, room * 0.2) };
}
/* reads the finished widget with its own code, draws it for every day, and compares every place with the guide: name, words, kind, hours, pin and link */
function readBack({ code, rows }, days) {
  const parts = "VStack HStack ZStack Group Spacer Text Icon Rectangle Circle Path Button Link List Header".split(" "), put = parts.map(() => (...kids) => kids);
  let W; try { W = new Function(...parts, `let widget;${code}\nreturn { all, mapOf, widget }`)(...put);
    /* drawn in every size, on every day of the trip, as the iPhone will ask for it */
    for (const d of days) for (const h of [3, 10, 14]) for (const [family, width, height] of [["small", 162, 162], ["medium", 342, 162], ["large", 342, 358], ["extraLarge", 342, 554]]) { const ctx = { state: JSON.parse(JSON.stringify(W.widget.initialState)), family, width, height, now: K.dateOf(d).getTime() + h * 3600000, units: { hours: 12 } }; W.widget.render(ctx); W.widget.timeline(ctx); W.widget.lockScreen.rectangular(ctx); } } catch (e) { fail(`the finished widget does not run: ${e.message}. If builder/near-me-now.js was changed, look there, or put the released file back.`); }
  const got = W.all().p, wrong = (p, what) => fail(`the finished widget has the wrong ${what} for ${p.name}. If builder/near-me-now.js was changed, put the released file back.`); if (got.length !== rows.length) fail(`the finished widget holds ${got.length} places, not ${rows.length}`);
  rows.forEach((p, i) => { const [n, name, lat, lng, , kind, week, , a, b] = got[i], [gy, gx] = grid(p); if (n !== i || name !== p.short) wrong(p, "name"); if (a + b !== p.hook.join("")) wrong(p, "words"); if (kind.replace("B", "") !== (p.k === "o" ? "" : p.k)) wrong(p, "kind"); if (week !== weekText(p)) wrong(p, "hours");
    if (Math.abs(lat - 30 - gy / 12000) + Math.abs(lng - 128 - gx / 12000) > 1e-9) wrong(p, "pin"); const link = W.mapOf({ i, name, town: 0 }), cid = /cid=(\d+)/.exec(p.map || ""); if (cid ? !link.endsWith(`=${cid[1]}`) : !link.includes("search")) wrong(p, "link"); });
}
function widget(G, maps) {
  const src = fs.readFileSync(path.join(__dirname, "near-me-now.js"), "utf8"), pack = packer(src), eve = K.dateOf(G.days[0]).getTime() / DAYMS, no = (d) => K.dateOf(d).getTime() / DAYMS - eve;
  const lean = src.split("\n").filter((l) => !/^\s*\/\//.test(l)).map((l) => l.trimStart().replace(/ {3}\/\/ .*$/, "")).join("\n");
  const head = "// Near me now: the nearest open places on a walking line. Made by builder/out-and-about.js of the Japan Trip Kit; change builder/near-me-now.js, not this. Map data (c) OpenStreetMap contributors.\n";
  const LIMIT = 65536 - 300, pool = G.places.filter((p) => p.near || p.saved || !p.kinds || p.k !== "o"), cidOf = (p) => (/[?&]cid=(\d+)/.exec(p.map || "") || [0, "0"])[1];
  const build = (n, room) => {
    const rows = thinOut(pool, n, G.stays), morton = ([x, y]) => { let m = 0; for (let k = 0; k < 20; k++) m += ((x >> k) & 1) * 2 ** (2 * k) + ((y >> k) & 1) * 2 ** (2 * k + 1); return m; };
    rows.sort((a, b) => G.towns.indexOf(a.town) - G.towns.indexOf(b.town) || morton(grid(a)) - morton(grid(b)));
    const nums = [], v = (n) => { let k = n >= 0 ? n * 2 : -n * 2 - 1; while (k > 127) { nums.push((k & 127) | 128); k >>>= 7; } nums.push(k); }; let x = 0, y = 0;
    rows.forEach((p) => { const [a, b] = grid(p); v(a - x); v(b - y); x = a; y = b; });
    const L = streetLines(maps, [...rows, ...G.stays], room);
    for (const k of ["road", "water", "park"]) { const rest = L[k].slice(), out = []; let cur = [0, 0]; const d = (p) => (p[0] - cur[0]) ** 2 + (p[1] - cur[1]) ** 2;
      while (rest.length) { let j = 0, best = Infinity; rest.forEach((l, i) => { const e = Math.min(d(l[0]), k === "road" ? d(l[l.length - 1]) : Infinity); if (e < best) { best = e; j = i; } }); let l = rest.splice(j, 1)[0]; if (k === "road" && d(l[l.length - 1]) < d(l[0])) l = l.reverse(); out.push(l); cur = l[l.length - 1]; }
      v(out.length); x = y = 0; out.forEach((l) => { v(l.length); l.forEach(([a, b]) => { v(a - x); v(b - y); x = a; y = b; }); }); }
    const off = (p) => p.off.length ? `${p.off.map(no).join(".")}c` : "", U = (t) => Buffer.from(t), clean = (t) => String(t).replace(/[\t\n]/g, " ");
    const text = U([rows.map((p) => clean(p.short)), rows.map((p) => `${G.towns.indexOf(p.town)}.${p.k === "o" ? "" : p.k}${p.near ? "" : p.walk === false ? "B" : ""}`), rows.map(weekText), rows.map(off)].map((c) => c.join("\n")).join("\t")), say = U([0, 1].map((i) => rows.map((p) => clean(p.hook[i])).join("\n")).join("\t")), numbers = Buffer.from(nums);
    const cids = Buffer.alloc(rows.length * 8); rows.forEach((p, i) => cids.writeBigUInt64BE(BigInt(cidOf(p)), i * 8));
    const J = JSON.stringify, data = text91(pack(Buffer.concat([text, numbers, say]))), fill = { DATA: J(data), CIDS: J(text91(cids)), TOTAL: J([text.length, numbers.length, text.length + numbers.length + say.length]), TOWNS: J(G.towns), STARS: J([...new Set(rows.filter((p) => p.saved).map((p) => clean(p.short)))]),
      NIGHTS: J(G.stays.map((s) => [no(s.from), G.towns.indexOf(s.town), +s.lat.toFixed(4), +s.lng.toFixed(4)])), EVE: String(eve), UNSURE: J(Object.keys(G.odd).map(no)), TAG: require("crypto").createHash("sha1").update(data).digest("hex").slice(0, 8) };
    const code = head + lean.replace(/__([A-Z]+)__/g, (m, k) => (fill[k] == null ? fail(`builder/near-me-now.js asks for an unknown ${m}`) : fill[k])); return { code, size: Buffer.byteLength(code), rows, room };
  };
  /* as many places as fit, with fewer streets before fewer places */
  let n = Math.min(pool.length, 420), room = 2600, w = build(n, room), tries = 1;
  while (w.size > LIMIT && tries++ < 14) { if (room > 1500) room = Math.max(1500, Math.round(room * 0.75)); else n = Math.max(40, Math.floor(n * Math.max(0.8, Math.min(0.97, (LIMIT - 30000) / (w.size - 30000))))); w = build(n, room); }
  if (w.size > LIMIT) fail("the widget does not fit an iPhone's limit even with 40 places. Shorten the notes in the trip file.");
  readBack(w, G.days);
  return { ...w, pool: pool.length };
}
const widgetJson = (G) => ({ name: "Near me now",
  prompt: "Home Screen widget with the nearest places from my Japan trip: food, coffee and tea, bars, shops. It finds me by itself and opens on All, a mix that suits the hour. Outside Japan, or with no location, it shows the places around tonight's hotel, or the first hotel of the trip. A dark street map with a letter on each pin, then the places on a walking line, each with the same letter and its minutes on foot. The nearest open place is lit like a sign with what it serves, its hours and a link to Google Maps; a tap on another lights that one. Icons under the list choose the kind, and a star shows the places I saved.",
  look: { level: 3, style: "Lit signs on a dark street", idea: "What to walk into now, and how far", hero: "The lit sign of the nearest place, on the walking line", archetype: "color-coded list", palette: "near-black street; orange food, cream coffee, blue bars, teal shops; green, yellow, red for hours", type: "default" },
  hosts: ["www.google.com"], location: true, settings: [], connector: null, updates: [{ kind: "poll", origin: "inferred", minutes: 15 }, { kind: "clock", origin: "inferred", every: 30 }] });

function make(file, out, fetch, hotel) {
  const warns = [], warn = (t) => warns.push(t), T = K.readTrip(file); if (!T.start || !T.end) fail("the trip file needs dates: stays with from and to.");
  T.guesses.forEach(warn); const said = new Set(Object.values(K.EXAMPLE).flat().flatMap((x) => (x && typeof x === "object" ? [x.note, /number$/.test(x.name || "") ? x.name : null] : [])).filter(Boolean));
  [...T.stays, ...T.trains, ...T.flights, ...T.places].forEach((x) => ["note", "name"].forEach((k) => { if (said.has(x[k]) && !(k === "note" && /included|Go early/.test(x[k]))) warn(`"${x[k]}" is still the example's own ${k}: put theirs, or take it out.`); })); const G = gather(T, warn); G.places0 = T.places; const maps = streets(G, out, fetch, warn);
  const tpl = path.join(__dirname, "..", "guides", "out-and-about-template.html"); if (!fs.existsSync(tpl)) fail("guides/out-and-about-template.html is missing: put the released file back.");
  const data = JSON.stringify(pageData(G, maps)).replace(/</g, "\\u003c"), html = fs.readFileSync(tpl, "utf8").replace("__TITLE__", () => `Out and about: ${G.trip}`.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)).replace("/*DATA*/null", () => data).replace("__ALPHABET__", () => S.AB);
  const w = widget(G, maps), dir = path.join(out, "near-me-now"); fs.mkdirSync(dir, { recursive: true });
  const put = (f, t) => { fs.writeFileSync(f, t); return `${path.relative(process.cwd(), f) || f}  ${Math.round(Buffer.byteLength(t) / 1024)} KB`; };
  const count = G.places.reduce((o, p) => { o[p.town] = (o[p.town] || 0) + 1; return o; }, {});
  const lines = [put(path.join(out, "out-and-about.html"), html), `  ${G.places.length} places: ${Object.entries(count).map(([t, c]) => { const none = [["f", "food"], ["c", "coffee"], ["b", "bars"], ["s", "shops"]].filter(([k]) => !G.places.some((p) => p.town === t && p.k.includes(k))).map(([, n]) => n); return `${t} ${c}${none.length ? ` (no ${none.join(", no ")})` : ""}`; }).join(", ")}`, put(path.join(dir, "widget.js"), w.code), `  ${w.rows.length === w.pool ? `all ${w.pool} places` : `${w.rows.length} of the ${w.pool} places, the best of each block; the page has them all`}`, put(path.join(dir, "widget.json"), JSON.stringify(widgetJson(G), null, 1) + "\n")];
  if (hotel) { const s = G.stays[hotel - 1]; if (!s) fail(`--hotel ${hotel}: the trip has ${G.stays.length} stays`); const to = path.join(out, `near-me-now-hotel-${hotel}`); fs.mkdirSync(to, { recursive: true });
    lines.push(put(path.join(to, "widget.js"), w.code.replace(/const NIGHTS = (\[\[.*?\]\]);/, (m, j) => { const a = JSON.parse(j); return `const NIGHTS = ${JSON.stringify([...a.slice(hotel - 1), ...a.slice(0, hotel - 1)])};`; })), put(path.join(to, "widget.json"), JSON.stringify(widgetJson(G), null, 1) + "\n"), `  a copy that opens at ${s.name}: run the check on it and look, but publish near-me-now`); }
  return lines.join("\n") + (warns.length ? `\n\nCheck:\n${warns.map((x) => `- ${x}`).join("\n")}` : "") + "\n\nNext: guides/out-and-about.md, from \"Look at it\".\n";
}
function main(argv) {
  const a = argv.slice(), o = { out: "phone", fetch: true }, rest = [];
  while (a.length) { const x = a.shift(); if (x === "--no-fetch") o.fetch = false; else if (x === "--hotel") { o.hotel = +a.shift(); if (!(o.hotel >= 1)) fail("--hotel needs a number: 2 for the second hotel"); } else if (x === "--out") o.out = a.shift() || fail("--out needs a folder"); else if (/^--?h(elp)?$/.test(x)) return HELP + "\n"; else if (x.startsWith("--")) fail(`unknown option ${x}\n${HELP}`); else rest.push(x); }
  if (rest.length !== 1) fail(HELP); return make(rest[0], o.out, o.fetch, o.hotel);
}
module.exports = { main, gather, widget, pageData };
if (require.main === module) { try { process.stdout.write(main(process.argv.slice(2))); } catch (e) { const known = e instanceof Stop || e.constructor.name === "Stop"; console.error(known ? e.message : `a fault in the program: ${e.stack}`); process.exit(1); } }
