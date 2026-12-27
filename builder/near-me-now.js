// Near me now: the nearest places that are open, on a walking line. builder/out-and-about.js fills in the names in __CAPITALS__ from a trip
// file and leaves the comments out; change the look or the order here, then run it again. Map data (c) OpenStreetMap contributors.
const DATA = __DATA__, CIDS = __CIDS__, TOTAL = __TOTAL__;   // places, hours and streets, packed; the Google Maps numbers of the places; their lengths
const TOWNS = __TOWNS__, STARS = __STARS__, WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const NIGHTS = __NIGHTS__;   // from which day of the trip, in which town, latitude, longitude
const DAY = 86400000, MIN = 60000, JST = 540 * MIN, EVE = __EVE__, UNSURE = __UNSURE__;   // EVE: the day before the trip, since 1970. UNSURE: days counted from it when places often keep other hours

// ---- unpack: base 91 (13 bits in 2 characters), then a small context-mixing decoder
const CODE = {}; for (let c = 33, i = 0; c < 127; c++) if (c !== 34 && c !== 92 && c !== 96) CODE[String.fromCharCode(c)] = i++;
const bytesOf = s => { const out = new Uint8Array(s.length * 13 >> 4); let v = 0, bits = 0, n = 0; for (let i = 0; i < s.length; i += 2) { v |= CODE[s[i]] + CODE[s[i + 1]] * 91 << bits; bits += 13; while (bits > 7) { out[n++] = v & 255; v >>>= 8; bits -= 8; } } return out; };
const K = [1, 2, 3, 6, 10, 16, 27, 45, 73, 120, 194, 310, 488, 747, 1101, 1546, 2047, 2549, 2994, 3348, 3607, 3785, 3901, 3975, 4022, 4050, 4068, 4079, 4085, 4089, 4092, 4093, 4094, 4094];
// decoder: begins (builder/out-and-about.js reads this function and runs it backwards to pack)
const unpack = (src, n) => {
  const raw = new Uint8Array(n), sq = [], st = [], F = 8, Z = 17, B = 18, tab = new Uint16Array(F << B).fill(32768), cnt = new Uint8Array(F << B), W = new Float64Array(24 * Z).fill(0.15), ix = [], inp = [], h = new Int32Array(F), seen = new Int32Array(65536), mul = Math.imul;
  for (let i = 0; i < 4096; i++) { const v = i & 127, j = i >> 7; sq[i] = K[j] * (128 - v) + K[j + 1] * v + 64 >> 7; while (st.length <= sq[i]) st.push(i - 2048); }
  let lo = 0, hi = 0xffffffff, x = 0, at = 4, word = 0, line = 0, mp = 0, ml = 0; for (let i = 0; i < 4; i++) x = (x << 8 | src[i]) >>> 0;
  for (let pos = 0; pos < n; pos++) { let c = 1; const guess = ml ? raw[mp] | 256 : 0;
    for (let b = 7; b >= 0; b--) {
      const hit = guess >> b + 1 === c, w = ((hit ? ml > 15 ? 2 : 1 : 0) * 8 + b) * Z; let dot = 0, z = 0;
      for (let i = 0; i < F; i++) { const q = ix[i] = (i << B) + (mul(h[i] + mul(c, 0x9E3779B1), 0x2545F491) >>> 14), p = tab[q] >> 4; inp[z++] = st[p]; inp[z++] = cnt[q] ? (p - 2048) * (cnt[q] > 3 ? 1 : 0.5) : 0; }
      inp[z] = hit ? (guess >> b & 1 ? 64 : -64) * Math.min(ml, 32) : 0;
      for (z = 0; z < Z; z++) dot += inp[z] * W[w + z];
      const p = Math.min(4094, Math.max(1, sq[Math.min(4095, Math.max(1, 2048 + dot | 0))])), mid = lo + Math.floor((hi - lo) / 4096) * p, y = x <= mid ? 1 : 0;
      if (y) hi = mid; else lo = mid + 1;
      while (((lo ^ hi) & 0xff000000) === 0) { x = (x << 8 | src[at++]) >>> 0; lo = lo << 8 >>> 0; hi = (hi << 8 | 255) >>> 0; }
      const e = ((y << 12) - p) * 2e-9; for (z = 0; z < Z; z++) W[w + z] += inp[z] * e;
      for (const q of ix) { const k = cnt[q]; tab[q] += ((y ? 65535 : 0) - tab[q]) / (k + 1.5); if (k < 30) cnt[q]++; }
      c = c << 1 | y;
    }
    raw[pos] = c; c &= 255; if (c < 11) line = pos + 1;
    const l = c > 64 && c < 91 ? c + 32 : c; word = l > 96 && l < 123 || c > 127 ? mul(word + l, 0x2F0B4C47) : 0;
    for (let i = 0, g = 0; i < 6; i++) { h[i] = mul(g ^ mul(i + 1, 0x9E3779B1), 0x85EBCA6B); g = mul((g ^ raw[pos - i]) + 1, 0x01000193 * (i + 3)); }
    h[6] = mul(word ^ 0x51ED27, 0xC2B2AE35); h[7] = mul((Math.min(pos + 1 - line, 40) << 8 | c) ^ 0x7777, 0xD3A2646D);
    if (ml && raw[mp] === c) { ml++; mp++; } else ml = 0;
    if (pos > 4) { const k = mul(raw[pos] | raw[pos - 1] << 8 | raw[pos - 2] << 16 | raw[pos - 3] << 24, 0x9E3779B1) >>> 16; if (!ml && seen[k]) { mp = seen[k]; ml = 1; while (ml < 32 && raw[mp - ml - 1] === raw[pos - ml]) ml++; if (ml < 4) ml = 0; } seen[k] = pos + 1; }
  }
  return raw;
};
// decoder: ends
const utf8 = b => { let o = ""; for (let i = 0; i < b.length;) { const c = b[i++]; o += String.fromCharCode(c < 128 ? c : c < 224 ? (c & 31) << 6 | b[i++] & 63 : (c & 15) << 12 | (b[i++] & 63) << 6 | b[i++] & 63); } return o; };
// The whole of it: once in load(), which keeps what is near. Order: names, kinds, hours, dates | numbers | notes, what they go on to say.
let whole; const all = () => whole ??= (() => {
  const [text, nums, size] = TOTAL, b = unpack(bytesOf(DATA), size), split = x => utf8(x).split("\t").map(c => c.split("\n")), cols = split(b.subarray(0, text)), say = split(b.subarray(text + nums));
  let at = text, x = 0, y = 0; const int = () => { let n = 0, k = 0, q; do { q = b[at++]; n |= (q & 127) << k; k += 7; } while (q > 127); return n & 1 ? -(n + 1) / 2 : n / 2; }, step = () => [x += int(), y += int()];
  const p = cols[0].map((name, i) => { const [a, o] = step(); return [i, name, 30 + a / 12000, 128 + o / 12000, +cols[1][i].split(".")[0], cols[1][i].split(".")[1], cols[2][i], cols[3][i], say[0][i] ?? "", say[1][i] ?? ""]; });
  return { p, l: Array.from({ length: 3 }, () => { x = y = 0; return Array.from({ length: int() }, () => Array.from({ length: int() }, step)); }) };
})();
let near, nearOf; const store = ctx => { const s = ctx.state.near ?? all(); if (nearOf !== s) { nearOf = s; near = { l: s.l, p: s.p.map(([i, name, lat, lng, town, cats, w, x, note, more]) => ({ i, name, lat, lng, town, cats, w, x, note, more })) }; } return near; };
let numbers; const mapOf = p => { numbers ??= bytesOf(CIDS); let n = 0n; for (let i = 0; i < 8; i++) n = n * 256n + BigInt(numbers[p.i * 8 + i]); return n ? "https://www.google.com/maps?cid=" + n : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.name + " " + TOWNS[p.town]); };   // a place of your own with no number: a search by name

// ---- hours, in Japan time. A day's answer: s "o" open, "c" closed, "u" not confirmed, and h, its windows in minutes (past 1440: after midnight)
const spans = s => !s ? [] : s.split("+").map(x => x.split("-").map(t => { const [h, m] = t.split(":"); return h * 60 + (+m || 0); }));
const answer = (p, day) => {
  if (!p.week) { const w = p.w.replace("~", "").split(","); p.sure = p.w[0] !== "~"; p.week = Array.from({ length: 7 }, (_, i) => { const d = w[w.length > 1 ? i : 0]; return d === "?" ? null : spans(d); }); p.dates = {};
    for (const g of p.x ? p.x.split(";") : []) { const [, days, s, h] = /^([-\d.]+)([ocu])(.*)$/.exec(g); for (const n of days.split(".")) p.dates[n] = { s, h: spans(h) }; } }
  const n = day - EVE, own = p.dates[n], h = p.week[(day + 4) % 7]; if (own) return own.s === "c" || own.h.length ? own : { s: own.s, h: h ?? [] };   // a date with no times of its own keeps the usual ones
  if (!h) return { s: "u", h: [] };
  const sure = p.sure && !UNSURE.includes(n); return { s: !h.length ? "c" : sure ? "o" : "u", h };
};
// k: 0 open, 1 maybe open (not confirmed), 2 hours unknown, 3 opens later, 4 nothing found
const status = (p, now) => {
  const day = Math.floor((now + JST) / DAY), m = Math.floor((now + JST) / MIN) - day * 1440, was = answer(p, day - 1), is = answer(p, day);
  for (const [a, b] of was.s === "c" ? [] : was.h) if (b > 1440 && m < b - 1440) return { k: was.s === "o" ? 0 : 1, at: a, end: b - 1440, m };
  if (is.s !== "c") { if (!is.h.length) return { k: is.s === "o" ? 0 : 2, m };
    for (const [a, b] of is.h) if (m >= a && m < b) { const next = answer(p, day + 1), on = b === 1440 && next.s !== "c" && next.h[0]?.[0] === 0 ? next.h[0][1] : 0; return { k: is.s === "o" ? 0 : 1, at: a, end: b + on, always: a === 0 && on === 1440, m }; } }
  for (let i = 0; i < 7; i++) { const d = i ? answer(p, day + i) : is; if (d.s === "c") continue; const w = d.h.find(([a]) => i || a > m); if (w) return { k: 3, at: w[0], end: w[1], days: i, weekday: (day + i + 4) % 7, sure: d.s === "o", m }; }
  return { k: 4, m };
};
const clock = (m, ctx) => { m %= 1440; const h = Math.floor(m / 60), mm = String(m % 60).padStart(2, "0"); return (ctx.units?.hours ?? 12) === 24 ? String(h).padStart(2, "0") + ":" + mm : (h % 12 || 12) + (m % 60 ? ":" + mm : "") + (h < 12 ? " AM" : " PM"); };
// Within an hour of closing or opening.
const soon = s => s.k < 2 ? s.end - s.m <= 60 : s.k === 3 && !s.days && s.at - s.m <= 60;
// The hours of now, else the next opening. "usually": a usual week, not confirmed for this date.
const words = (s, ctx) => { if (s.k === 2) return "Check hours"; if (s.k === 4) return "Closed"; if (s.k < 2 && s.end === undefined) return "Open today";
  const about = s.k === 1 || s.k === 3 && !s.sure ? "usually " : "", from = clock(s.at, ctx), to = clock(s.end, ctx);
  return s.days ? WEEKDAYS[s.weekday] + " " + about + from : about + (s.always ? "24 hours" : (s.end > s.at && s.end - s.at < 720 && from.slice(-3) === to.slice(-3) ? from.replace(/ [AP]M/, "") : from) + "–" + to); };

// ---- where: the iPhone's place. With none, or away from all towns of the trip: tonight's hotel, before the trip its first one
const far = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lng - b.lng) * 111.32 * Math.cos(a.lat * Math.PI / 180));   // km
const origin = ctx => {
  const here = ctx.state.here;
  if (here && NIGHTS.some(([, , lat, lng]) => far(here, { lat, lng }) < 40)) { const old = ctx.now - here.at > 40 * MIN, exact = !old && here.acc <= 200; return { ...here, exact, title: old ? "Near your last stop" : "Around you" }; }
  const night = Math.floor((ctx.now + JST - 11 * 60 * MIN) / DAY) - EVE, [, town, lat, lng] = NIGHTS.filter(n => n[0] <= night).pop() ?? NIGHTS[0];   // until 11 in the morning it is still the last night
  return { lat, lng, away: TOWNS[town], title: TOWNS[town] };
};
let far5; const away = km => km < 2.5 ? [Math.max(1, Math.ceil(km * 1300 / 80 - 0.05)), "min"] : [Math.round(km), "km"];   // the page's own rule: 1.3 for the streets, 80 m a minute
const KINDS = [{ id: "n", name: "All", many: "places", icon: "compass", label: "All kinds", shown: "All kinds, shown" }, { id: "f", name: "Food", many: "food spots", icon: "fork-knife", label: "Food", shown: "Food, shown" }, { id: "c", name: "Coffee", many: "coffee shops", icon: "coffee", label: "Coffee and tea", shown: "Coffee and tea, shown" }, { id: "b", name: "Bars", many: "bars", icon: "martini", label: "Bars", shown: "Bars, shown" }, { id: "s", name: "Shops", many: "shops", icon: "storefront", label: "Shops", shown: "Shops, shown" }, { id: "*", name: "Saved", many: "starred", icon: "star", label: "Saved", shown: "Saved, shown" }];
const kindOf = ctx => KINDS.find(k => k.id === (ctx.state.views[ctx.family] ?? ctx.state.views.small)) ?? KINDS[0];
const late = x => x.s.k < 2 && x.s.end - x.s.m < 15 + Math.min(40, x.km * 16);   // it shuts before you could walk there and get anything
const lateLunch = (p, s) => /L/.test(p.cats) && s.m >= 900;
const starred = (ctx, p) => STARS.includes(p.name);
// What suits the hour in Japan, taken in turns: coffee first, food at noon, shops and coffee, dinner, then bars.
const turns = m => m < 300 ? "bbf" : m < 600 ? "ccf" : m < 660 ? "csc" : m < 840 ? "fcs" : m < 1020 ? "scsf" : m < 1260 ? "ffb" : "bbf";
// The nearest first, in groups: open or maybe open; closing in 15 minutes, booked ahead or hours unknown (by day); opening later. The circle grows until it holds 6 that are open (20 for Now).
const nearby = (ctx, id = kindOf(ctx).id, now = ctx.now) => {
  const k = id, all = k === "n", from = origin(ctx), list = store(ctx).p.filter(p => (all || (k === "*" ? starred(ctx, p) : p.cats.includes(k)))).map(p => ({ p, km: far(from, p) })).filter(x => x.km <= 25).sort((a, b) => a.km - b.km);
  const rank = x => { const s = x.s ??= status(x.p, now); return s.k === 2 ? (s.m >= 540 && s.m < 1320 ? 2 : 3.5) : s.k > 2 ? s.k : late(x) || /B/.test(x.p.cats) || lateLunch(x.p, s) ? 2 : 0; };
  let near = []; for (const km of [0.8, 1.5, 3, 6, 12]) { near = list.filter(x => x.km <= km); if (near.filter(x => !rank(x)).length >= (all ? 20 : 6)) break; }
  if (near.length < 12) near = list.slice(0, 12);
  const by = (a, b) => rank(a) - rank(b) || a.km - b.km, open = near.filter(x => !rank(x)), every = near.filter(x => x.s.k < 2 && !late(x)).length, rows = [...near.sort(by), ...list.filter(x => !near.includes(x)).slice(0, 30).filter(x => rank(x) >= 0).sort(by)];
  if (all) { // a star is worth a longer walk, and hours that are not confirmed, or nearly over, cost a little
    const cost = x => (x.km + 0.2 + (x.s.k || soon(x.s) ? 0.3 : 0)) * (starred(ctx, x.p) ? 0.4 : 1), bests = [...open].sort((a, b) => cost(a) - cost(b)), order = turns(Math.floor((now + JST) / MIN) % 1440), picks = [];
    for (let i = 0; bests.length; i++) { picks.push(bests.splice(Math.max(0, bests.findIndex(x => x.p.cats[0] === order[i % order.length] && cost(x) < cost(bests[0]) * 2)), 1)[0]); }
    rows.unshift(...picks); }
  const close = x => x.s.k < 2 && !late(x) && x.km < 2.5; if (open.filter(close).length < 5) rows.sort((a, b) => close(b) - close(a));   // in a small town a table to book nearby comes before a ride
  return { from, open: every, rows: [...new Set(rows)].slice(0, 30) };
};
// The place that leads, the same in every size: the nearest open one of the five best that is in walking distance, one to walk into first
const best = list => { const on = list.filter(x => x.s.k < 2 && !late(x)), near = on.filter(x => x.km < 2.5); const walkIn = x => !/B/.test(x.p.cats); return near.find(walkIn) ?? on.find(walkIn) ?? on[0]; };
const leads = (ctx, n) => { const five = n.rows.slice(0, 5).sort((a, b) => a.km - b.km), one = best(five) ?? n.rows[0]; return one ? [one, ...n.rows.filter(x => x !== one)] : []; };
// What it is, in the words there is room for: the note, else its start up to a comma or a "with", "at", "from" ..., else the last words of that start, which name the thing
const gist = (p, room) => {
  const fits = s => s && wide(s) * 6.7 <= room; if (fits(p.note)) return p.note;
  const n = p.note.replace(/^[^,]{1,14}: /, "").replace(/^(?:[^,]+(?=, [^,]+ and [^,]*(?:ramen|vinyl|bar)$)|Soft|Thin|Crisp|New|Sniff|Well-made|Late|Light|Clear|Clean|Big|Tiny|Thick|Tender|Frothy|Pungent|Intense|Loud|Bright|Long|Wide|Dark|Dusty|Cheap|Old|Six-seat|Stone-milled|Ginza-trained|Unmarked|\w+ (?:seats?|stall|door|man|menu|oven|cook|room)), /, "").replace(/^(?:(?:Over|An?) )?[^\s,]+(?: [^\s,]+)? of (?:the )?/, "");
  const ends = [...n.matchAll(/[,;] | (?:with|at|in|into|late|from|by|on|for|over|made|topped|dipped|brewed|built|styled|folded|finished|resting|blended|roasted|chosen|matched|whisked|seared|lined|loaded|straight|to|under|of|that|who|where|facing|inside|beside|near|since|aboard|as|before|behind|you|between|through|after|around|among|till|steamed)(?= )|$/g)].map(m => n.slice(0, m.index).replace(/,? (?:open|made|brewed|built|styled|folded|finished|resting|blended|roasted|chosen|matched|whisked|seared|lined|loaded|topped|dipped|steamed|late|from|full)(?: late)?$/, ""));
  const cap = s => s && s[0].toUpperCase() + s.slice(1), tail = s => { const w = s.split(" "); for (let i = 0; i < w.length; i++) { const e = w.slice(i).join(" ").replace(/^(?:(?:and|an?|the|own|its|your|yet) )+/i, ""); if (fits(e)) return e; } };
  const [a, b] = ends[0].split(" and "); return cap(ends.filter(fits).at(-1) ?? tail(b && !/^(Clear|Refined|Creamy|Late|Warm) /.test(a) && (a.includes(" ") || /^an? |^[^ ]+$/.test(b)) ? a : ends[0])) ?? { f: "Food", c: "Coffee", b: "Bar", s: "Shop" }[p.cats[0]] ?? "";
};
const wide = s => [...s].reduce((n, c) => n + (c > "\u2e7f" ? 1.9 : 1), 0);   // letters across, a Japanese one counting nearly two
const where = (x, from) => from.exact ? away(x.km).join(" ") : TOWNS[x.p.town];

// ---- the look: lit signs on a dark street. Color says one thing, on the sign, the dot, the pin and the hours: green open, amber the last hour, grey closed. The icon says what kind of place
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading", textAlign: "leading" };
const INK = "#F2F0EA", GRAY = "#B5B2AA", DIM = "#8F8C85", GROUND = "#141415", MAP = "#232428", OFF = "#29292E", LINE = "#4A4A50", BLACK = "#17130E";
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o }), at = (x, y, o) => ({ ...o, offset: { x, y } });
const ending = s => s.k < 2 && !s.always && s.end !== undefined && soon(s), tone = s => s.k > 1 ? GRAY : ending(s) ? "#FFC247" : "#7BD88F";
const MONO = { monospacedDigit: true }, short = (s, ctx) => ending(s) ? (s.k ? "closes about " : "closes ") + clock(s.end, ctx) : s.k === 3 && s.days ? "opens " + WEEKDAYS[s.weekday] : s.always ? words(s, ctx) : s.k < 2 && s.end !== undefined ? (s.k ? "usually to " : "open to ") + clock(s.end, ctx) : s.k === 3 && !s.sure ? "usually from " + clock(s.at, ctx) : words(s, ctx);
const span = words, brisk = (x, ctx) => short(x.s, ctx), brief = (x, ctx) => { const w = brisk(x, ctx), k = w.startsWith("usually ") ? 8 : w.startsWith("open to ") ? 5 : 0, o = { color: tone(x.s), fixedSize: true }, h = t(w.slice(k), 12.5, "semibold", { ...o, ...MONO }); return k ? HStack({ align: "baseline", spacing: 3.5 }, t(w.slice(0, k - 1), 12.5, "regular", o), h) : h; }, say = (x, ctx, font, o) => t(words(x.s, ctx), font, "semibold", { color: tone(x.s), ...MONO, ...o });
const root = kid => ZStack({ ...FULL, fullBleed: true, padding: 0, containerBackground: GROUND, tint: INK, color: INK }, kid);
let only; const hue = x => tone(x.s), kindIcon = p => KINDS.find(k => k.id !== "n" && p.cats.includes(k.id))?.icon ?? "map-pin", lit = x => x.s.k < 2;
const disc = (k, on, next) => Button({ action: "show", args: { kind: (next ?? k).id } }, Icon(k.icon, { label: on ? k.shown : k.label, font: 17, style: on ? "fill" : "regular", color: on ? BLACK : INK, width: 32, height: 32, background: on ? INK : OFF, clip: "capsule", accentable: on }));
const star = (ctx, p, c = INK) => only !== "*" && starred(ctx, p) ? Icon("star", { font: 13, style: "fill", color: c, label: "Saved" }) : null;
// A row never repeats its own name, a bare "Gift shop", or the row above: it says the next thing the note has
const said = [], tell = (p, room) => { const g = gist(p, room), all = p.note + p.more, at = all.toLowerCase().indexOf(g.toLowerCase()), dull = g.toLowerCase().split(" ").every(w => p.name.toLowerCase().includes(w)) || /^(gift shop|shop|bar|café|restaurant)$/i.test(g) || said.includes(g);
  const rest = dull && at >= 0 ? all.slice(at + g.length).replace(/^(?:[,:;. ]+|(?:from|with|and|of|that|a|an|the|its) )+/i, "") : "", h = rest && !/^(?:open|closed)\b/i.test(rest) ? gist({ ...p, note: rest[0].toUpperCase() + rest.slice(1) }, room) : g; said.push(h); return h; };
const under = (x, ctx, on, room) => HStack({ align: "baseline", spacing: 8, width: room, height: 17 }, t(tell(x.p, room - 8 - brisk(x, ctx).length * 6.4), 13, "regular", { color: on ? GRAY : DIM, minScale: 0.8, ...LEFT }), brief(x, ctx));   // the second line of a row, the same in each: what it is, and at the right its hours
const line = (x, n, ctx, height) => Link(mapOf(x.p), VStack({ align: "leading", spacing: 1, height, ...LEFT },
  HStack({ align: "baseline", spacing: 6, ...LEFT }, HStack({ spacing: 5, ...LEFT }, Icon(kindIcon(x.p), { font: 14, style: "fill", color: hue(x), label: "Kind of place" }), t(x.p.name, 15, "semibold", { minScale: 0.7 }), star(ctx, x.p)), t(where(x, n.from), 13, "semibold", { fixedSize: true })),
  under(x, ctx, true, ctx.width - 40)));

// ---- the map, drawn from the project's own streets: no picture is loaded, so none can be missing
const cutLine = (pts, w, h) => { const out = []; for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], dx = b[0] - a[0], dy = b[1] - a[1]; let lo = 0, hi = 1;
  for (const [p, q] of [[-dx, a[0]], [dx, w - a[0]], [-dy, a[1]], [dy, h - a[1]]]) { if (!p) { if (q < 0) hi = -1; } else if (p < 0) lo = Math.max(lo, q / p); else hi = Math.min(hi, q / p); }
  if (lo < hi) { if (lo > 0 || i < 2 || !out.length) out.push(["M", a[0] + dx * lo, a[1] + dy * lo]); out.push(["L", a[0] + dx * hi, a[1] + dy * hi]); } } return out; };
const cutArea = (pts, w, h) => { for (const [k, side, max] of [[0, 1, 0], [0, -1, w], [1, 1, 0], [1, -1, h]]) pts = pts.flatMap((b, i) => { const a = pts.at(i - 1), f = (max - a[k]) / (b[k] - a[k]), m = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], A = side * (a[k] - max) >= 0; return side * (b[k] - max) >= 0 ? A ? [b] : [m, b] : A ? [m] : []; }); return pts.length < 3 ? [] : [...pts.map((p, i) => [i ? "L" : "M", ...p]), ["Z"]]; };
const cityMap = (ctx, n, items, sel, w, h) => {
  const { from } = n, cos = Math.cos(from.lat * Math.PI / 180) * 111, flat = (lat, lng) => [(lng - from.lng) * cos, (from.lat - lat) * 111], pts = items.map(x => flat(x.p.lat, x.p.lng)), titled = !from.exact && h > 90, top = titled ? 20 : 0, low = h < 90, R = i => (i === sel ? 15 : 11) - (low ? 2 : 0), edge = low ? 28 : 40;
  const rank = items.map((x, i) => i).sort((a, b) => items[a].km - items[b].km), sorted = rank.map(i => pts[i]);
  let m = items.length, f; const off = []; while (m > 2 && items[rank[m - 1]].km > 0.6 && items[rank[m - 1]].km > items[rank[m - 2]].km * 2) off.push(rank[--m]);   // one far from the rest stands at the edge, on its side, with its distance: else it would squeeze the near ones together, and a short walk would look long
  const wide = [w - 64, h - edge - top]; do { const e = [...sorted.slice(0, m), ...(from.exact || from.away || !m ? [[0, 0]] : [])]; f = [0, 1].map(i => [Math.min(...e.map(q => q[i])), Math.max(...e.map(q => q[i]))]); } while (f.some(([a, b], i) => (b - a) * 12 > wide[i]) && m-- > 0);
  const lo = [f[0][0], f[1][0]], hi = [f[0][1], f[1][1]];
  const k = f.some(([a, b], i) => (b - a) * 12 > wide[i]) ? 12 : Math.max(12, Math.min((w - 64) / (hi[0] - lo[0] + 1e-9), (h - edge - top) / (hi[1] - lo[1] + 1e-9), 170)), mid = [0, 1].map(i => { const m = (lo[i] + hi[i]) / 2 * k, a = i ? (h + top) / 2 : w / 2; return from.exact || from.away ? Math.max(a - (i ? h - (low ? 13 : 20) : w - 62), Math.min(a - (i ? (low ? 13 : 20) + top : 62), m)) : m; }); if ((from.exact || from.away) && w / 2 - mid[0] > w - 121) mid[1] = Math.max(mid[1], (top - h) / 2 + 30);   // you never stand on the map's credit
  const on = ([x, y]) => [w / 2 + x * k - mid[0], (h + top) / 2 + y * k - mid[1]];
  // Shapes in the box, cut at its edge, 180 steps to a Path
  const draw = (l, cut, props) => { const paths = [[]]; for (const s of l) { const q = s.map(([x, y]) => on(flat(y / 6000, x / 6000))), X = q.map(p => p[0]), Y = q.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), e = Math.max(...Y); if (b < 0 || a > w || e < 0 || c > h || b - a + e - c < (k < 70 ? 4 : 16) || paths.length > 4) continue;
    const d = cut(q, w, h).slice(0, 180); if (paths.at(-1).length + d.length > 180) paths.push([]); paths.at(-1).push(...d); }
    return paths.filter(d => d.length).map(d => Path({ d: d.map(([c, x, y]) => c === "Z" ? [c] : [c, +(x / w).toFixed(3), +(y / h).toFixed(3)]), width: w, height: h, ...props })); };
  // Pins that would cover each other, the person, or the words on the map move apart
  const you = from.exact || from.away ? on([0, 0]) : null, home = !from.away ? "You" : low && from.title.length < 11 ? from.title + " hotel" : "Hotel", wd = low && home.length > 5 ? home.length * 6.4 + 4 : from.away ? 34 : 24, pin = pts.map(on), real = pts.map(on),
    // the word beside you: under, over, right or left, where the fewest pins belong
    word = you && [[you[0] - wd / 2, you[1] + 9], [you[0] - wd / 2, you[1] - 22], [you[0] + 10, you[1] - 6.5], [you[0] - wd - 10, you[1] - 6.5]].filter(([x, y]) => x > 4 && x + wd < w - 4 && y > (titled ? 28 : 3) && y + 13 < h - 3 && !(x + wd > w - 111 && y + 13 > h - 20)).map(q => [q, real.filter(([x, y], i) => x + R(i) > q[0] - 2 && x - R(i) < q[0] + wd + 2 && y + R(i) > q[1] - 2 && y - R(i) < q[1] + 15).length]).sort((a, b) => a[1] - b[1])[0]?.[0] || [0, 0], over = [...(you ? [[word[0] - 2, word[1] - 2, word[0] + wd + 2, word[1] + 15]] : []), [w - 111, h - 20, w, h], ...(titled ? [[0, 0, w, 28]] : [])];
  // the nearest first: each at the free spot closest to its true one, and never nearer to you than a shorter walk
  const done = [], span = q => Math.hypot(q[0] - you[0], q[1] - you[1]), side = (q, i, near) => { const a = [q[0] - you[0], q[1] - you[1]], b = [real[i][0] - you[0], real[i][1] - you[1]], l = Math.hypot(...a) * Math.hypot(...b); return !l || (a[0] * b[0] + a[1] * b[1]) / l > near; };   // 0.8: within about 35 degrees
  for (const i of rank) { const g = R(i), v = g + 2, px = Math.min(w - g - 6, Math.max(g + 6, pin[i][0])), py = Math.min(h - g - 4, Math.max(g + 4, pin[i][1])), label = away(items[i].km).join(), least = you ? Math.max(g + 10, ...done.map(j => away(items[j].km).join() === label ? 0 : span(pin[j]) + 1)) : 0;
    const free = (q, far, turn) => (!you || !turn || side(q, i, turn)) && q[0] >= g + 6 && q[0] <= w - g - 6 && q[1] >= g + 4 && q[1] <= h - g - 4 && (!you || span(q) >= far) && done.every(j => Math.hypot(q[0] - pin[j][0], q[1] - pin[j][1]) >= g + R(j) + 2) && over.every(([a, b, c, d]) => q[0] + g < a || q[0] - g > c || q[1] + v < b || q[1] - v > d);
    const find = (far, turn) => { for (let e = 0; e < 320; e += 3) for (let k = 0; k < (e ? 20 : 1); k++) { const q = [px + e * Math.cos(k * Math.PI / 10), py + e * Math.sin(k * Math.PI / 10)]; if (free(q, far, turn)) return q; } };
    pin[i] = find(least, 0.8) ?? find(least, 0.5) ?? find(g + 10, 0.8) ?? find(least) ?? find(g + 10) ?? [px, py]; if (you && !off.includes(i) && (span(pin[i]) > 40 && !side(pin[i], i, 0.5) || done.some(j => items[j].km < items[i].km * 0.85 && span(pin[j]) > span(pin[i]) + 2))) off.push(i); done.push(i); }
  const tag = (kid, x, y, width) => HStack(at(x, y, { width, height: 13, background: MAP, cornerRadius: 4 }), kid), l = store(ctx).l, order = items.map((_, i) => i).filter(i => i !== sel).reverse(); if (items.length) order.push(sel);
  return Group(at(8, 8), Link("https://www.google.com/maps/@" + from.lat.toFixed(4) + "," + from.lng.toFixed(4) + "," + (far5 ? 12 : 15) + "z", ZStack({ align: "topLeading", width: w, height: h, cornerRadius: 20, label: "Map of the places below" }, Rectangle({ fill: MAP, width: w, height: h }),
    draw(l[2], cutArea, { fill: "#2C4A33" }), draw(l[1], cutArea, { fill: "#2B4766" }), draw(l[0], cutLine, { stroke: "#3F4048", lineWidth: Math.max(2.5, Math.min(4.5, k / 25)), lineCap: "round" }),
    you && [tag(t(home, 11, "bold", { minScale: 0.8 }), ...word, wd), ZStack(at(you[0] - 7.5, you[1] - 7.5, { width: 15, height: 15 }), Circle({ fill: "#FFFFFF", width: 15, height: 15 }), Circle({ fill: BLACK, width: 7, height: 7 }))], titled && HStack(at(EDGE - 4, 9, { height: 20, padding: { horizontal: 4 }, background: MAP, cornerRadius: 4 }), t(from.title, 13, "semibold", { fixedSize: true })),
    tag(t("© OpenStreetMap", 11, "regular", { color: DIM, minScale: 0.7, width: 88 }), w - 101, h - 17, 90),
    order.map(i => { const r = R(i), c = hue(items[i]), on = lit(items[i]), ring = (size, fill) => Circle({ fill, width: size, height: size }); return ZStack(at(pin[i][0] - r - 1, pin[i][1] - r - 1, { width: r * 2 + 2, height: r * 2 + 2 }), ring(r * 2 + 2, i === sel ? "#FFFFFF" : GROUND), Circle({ fill: on ? c : OFF, width: r * 2 - 2, height: r * 2 - 2, accentable: on }), t(LETTERS[i], Math.max(10, r), "heavy", { color: on ? BLACK : c })); }),
    off.map(i => { const s = away(items[i].km).join(" "), sw = s.length * 7 + 6, [x, y] = pin[i], g = R(i) + 3, clear = ([a, b]) => a >= 6 && a + sw <= w - 6 && b >= 6 && b + 13 <= h - 6 && !(a + sw > w - 103 && b + 13 > h - 19) && [...order.filter(j => j !== i).map(j => [...pin[j], R(j)]), ...(you ? [[...you, 9]] : [])].every(([c, d, r]) => c + r < a || c - r > a + sw || d + r < b || d - r > b + 13) && !(you && a < word[0] + wd && a + sw > word[0] && b < word[1] + 13 && b + 13 > word[1]);
      const spots = [[x + g, y - 6.5], [x - g - sw, y - 6.5], ...[x - sw / 2, 6, w - 6 - sw].flatMap(a => [[a, y - g - 13], [a, y + g]])]; return tag(t(s, 11, "bold", { fixedSize: true }), ...(spots.find(clear) ?? (x < w / 2 ? spots[0] : spots[1])), sw); }))));
};

// ---- the street: the map, the walk down from it, and the place you tapped (or the nearest) lit up as a sign
const SIGN = 112, ROW = 40, LETTERS = "ABCDE", EDGE = 11;   // text keeps EDGE from the side of its panel, and panels 8 from the side of the widget: the same left and right
const stop = (i, c, on, dark) => [Circle({ stroke: GROUND, lineWidth: 3, width: 22, height: 22 }), Circle({ fill: on ? c : dark, width: 19, height: 19, accentable: on }), t(LETTERS[i], 11.5, "heavy", { color: on ? BLACK : c })];
const street = (ctx, W, H, size) => {
  const n = nearby(ctx), kind = kindOf(ctx), tall = size > 3, total = n.rows.length, first = pageOf(ctx, size, total), items = (first ? n.rows : leads(ctx, n)).slice(first, first + size).sort((a, b) => (a.s.k > 1) - (b.s.k > 1) || late(a) - late(b) || a.km - b.km), now = ctx.state.pick, near = n.from.exact || n.from.away; far5 = items.filter(x => x.km >= 2.5).length > size / 2;
  const sel = Math.max(0, now && ctx.now - now.at < 10 * MIN ? items.findIndex(x => x.p.i === now.i) : items.indexOf(best(items))), mh = tall ? 124 : 76, bottom = H - (tall ? 85 : 54), pad = tall ? 16 : 10, text = W - 103;
  // The gaps grow a little with the walk
  const gap = items.map((x, i) => i ? 1 : 0), room = bottom - mh - pad - SIGN - 4 - ROW * (items.length - 1), unit = Math.min(26, room / (gap.reduce((a, b) => a + b, 0) + 0.8));
  let y = mh + pad; const ys = items.map((x, i) => { y += unit * gap[i]; const at = y; y += i === sel ? SIGN + 4 : ROW; return at; }), open = items.filter(lit).length, more = total > size, mid = i => ys[i] + (i === sel ? 17 : 11), end = open === items.length && more && tall ? H - 70 : open ? mid(open - 1) : 0;
  const count = (x, font, height, color) => near ? t(away(x.km)[0], font, "heavy", { color, tracking: -1.2, padding: { leading: EDGE - 1.5 }   /* a large digit has its own space at the side */, width: 46, height, frameAlign: "leading", minScale: 0.6 }) : HStack({ padding: { leading: EDGE }, width: 46, height, frameAlign: "leading" }, Icon(kindIcon(x.p), { font: 20, style: "fill", color, label: "Kind of place" }));
  const row = (x, i) => { const c = hue(x), on = lit(x), u = away(x.km)[1]; return Button(at(8, ys[i], { action: i && items.length === 2 ? "other" : "pick", args: { i: x.p.i } }), HStack({ align: "top", spacing: 0, width: W - 27, height: ROW },
    VStack({ spacing: 0, width: 46, height: ROW, offset: { x: 0, y: -4.5 } }, count(x, 25, 30, on ? INK : DIM), near ? t(u, 11, "semibold", { color: GRAY, padding: { leading: EDGE }, width: 46, height: 10, frameAlign: "leading" }) : Spacer({ minLength: 0 })),
    ZStack({ width: 30, height: 31, offset: { x: 0, y: -5 } }, stop(i, c, on, OFF)),
    VStack({ align: "leading", spacing: 0, width: text }, HStack({ align: "baseline", spacing: 4, width: text, height: 21, frameAlign: "leading" }, near ? Icon(kindIcon(x.p), { font: 13, style: "fill", color: on ? INK : GRAY, label: "Kind of place" }) : null, t(x.p.name, 15, "semibold", { color: on ? INK : GRAY, minScale: 0.7 }), star(ctx, x.p)), under(x, ctx, on, text)))); };
  const sign = (x, i) => { const c = hue(x), on = lit(x), wide = W - 92, hours = ending(x.s) ? brisk(x, ctx) : on || x.s.k === 3 && x.s.days || span(x.s, ctx).length > 21 ? short(x.s, ctx) : span(x.s, ctx); return Group(at(8, ys[i]), Link(mapOf(x.p), HStack({ align: "top", spacing: 0, width: W - 16, height: SIGN },
    VStack({ spacing: 0, width: 46, height: SIGN }, count(x, 25, 35, INK), near ? t(away(x.km)[1] === "km" ? "km\naway" : "min\nwalk", 11, "semibold", { color: GRAY, padding: { leading: EDGE }, width: 46, height: 27, lineLimit: 2, lineGap: 0, textAlign: "leading", frameAlign: "topLeading", offset: { x: 0, y: -3 } }) : null, Spacer({ minLength: 0 })),
    ZStack({ width: 30, height: 35 }, Rectangle({ fill: on ? c : "#3D3D44", width: 15, height: 5, offset: { x: 7.5, y: 0 } }), stop(i, c, on, "#3D3D44")),
    VStack({ align: "leading", spacing: 0, width: wide, height: SIGN, background: on ? { color: c, opacity: 0.27 } : OFF, cornerRadius: 16 },
      HStack({ spacing: 5, width: wide, height: 35, padding: { horizontal: 11 }, background: on ? c : "#3D3D44" }, HStack({ spacing: 6, ...LEFT }, near ? Icon(kindIcon(x.p), { font: 18, style: "fill", color: on ? BLACK : c, label: "Kind of place" }) : null, t(x.p.name, 21, "heavy", { color: on ? BLACK : c, tracking: -0.4, minScale: 0.6 }), star(ctx, x.p, on ? BLACK : c))),
      t(x.p.note + x.p.more, 13.5, "medium", { lineLimit: 2, lineGap: 0, minScale: 0.8, width: wide - 22, height: 36, frameAlign: "topLeading", textAlign: "leading", margin: { top: 9, leading: 11 } }), Spacer({ minLength: 0 }),
      HStack({ align: "top", spacing: 9, width: wide, height: 29, padding: { horizontal: 11, bottom: 11 } }, t(hours[0].toUpperCase() + hours.slice(1), 13, "semibold", { color: tone(x.s), ...MONO, minScale: 0.7, height: 15, ...LEFT }), VStack({ align: "leading", spacing: 1, fixedSize: true }, t("Open in Maps", 12.5, "semibold", { color: INK, height: 15 }), Rectangle({ fill: INK, height: 1, opacity: 0.6 }))))))); };
  const cell = (W - 24) / 6, words = HStack(at(8, H - 48, { spacing: 0, width: W - 16, height: 40, background: MAP, cornerRadius: 20, frameAlign: "center" }), KINDS.map(k => { const on = k === kind, o = { label: on ? k.shown : k.label, color: on ? INK : GRAY, width: cell, height: 32, ...(on ? { background: { color: INK, opacity: 0.16 }, cornerRadius: 16, accentable: true } : {}) }; return Button({ action: "show", args: { kind: k.id } }, k.id === "n" ? t(k.name, 15, on ? "bold" : "semibold", o) : Icon(k.icon, { font: 20, style: on ? "fill" : "regular", ...o })); }));
  const last = first + size >= total;
  return root(ZStack({ align: "topLeading", ...FULL, frameAlign: "topLeading" }, cityMap(ctx, n, items, sel, W - 16, mh - 8), open ? Rectangle(at(66.5, mid(0), { fill: LINE, width: 5, height: Math.max(0, end - mid(0)) })) : null,
    items.length ? items.map((x, i) => i === sel ? sign(x, i) : row(x, i)) : VStack(at(8, mh + 8, { spacing: 8, width: W - 16, height: bottom - mh - 8 }), Icon(KINDS.find(k => k.id === only).icon, { font: 28, color: DIM, label: "" }), t(only === "*" ? "No saved places nearby" : "None nearby", 15, "semibold", { color: GRAY })),
    tall && more ? Button(at(54, H - 87, { action: "more" }), HStack({ spacing: 0, width: 150, height: 34, frameAlign: "leading" }, HStack({ width: 30, height: 34 }, Icon(last ? "caret-up" : "caret-down", { font: 13, style: "bold", width: 19, height: 19, background: LINE, clip: "capsule", label: "More places" })), t(last ? "First " + size : "Next " + Math.min(size, total - first - size), 13, "bold", LEFT))) : null,
    tall ? Button(at(W - 99, H - 87, { action: "refresh" }), HStack({ width: 80, height: 34, frameAlign: "trailing" }, Icon("arrow-clockwise", { font: 12, style: "bold", width: 19, height: 19, background: LINE, clip: "capsule", label: "Refresh" }))) : null, words));
};
// Which part of the list shows: whole pages, the last one full. It goes back to the nearest ones 10 minutes after the last tap
const pageOf = (ctx, size, total) => { const p = ctx.state.pages?.[ctx.family]; return p && ctx.now - p.at < 10 * MIN ? Math.max(0, Math.min(p.from, total - size)) : 0; };

widget = {
  layout: 2,
  initialState: { here: null, views: { small: "n" }, pages: {}, pick: null, near: null, key: "" }, refreshMinutes: 15,
  leftOut: { small: ["refresh", "more", "pick", "other"], medium: ["refresh", "more", "pick", "other"], large: ["refresh", "more"] },
  // Finds the person, unpacks the places once, and keeps those that a tap or the next hours may show. With no fix, or after a no: tonight's town
  async load(ctx) { const s = ctx.state; try { const at = await location.current({ maxAge: 60, precise: true }); s.here = { lat: at.latitude, lng: at.longitude, acc: at.accuracy, at: at.timestamp }; } catch (e) { s.here = null; }
    const from = origin(ctx), key = [from.lat.toFixed(3), from.lng.toFixed(3), Math.floor(ctx.now / 3600000), "__TAG__"].join(); if (s.near && s.key === key) return;
    const { p, l } = all(); s.near = { p, l }; const keep = new Set(); for (const h of [0, 90, 180]) for (const k of KINDS) for (const x of nearby(ctx, k.id, ctx.now + h * MIN).rows.slice(0, h ? 15 : 30)) keep.add(x.p.i);
    const some = p.filter(q => keep.has(q[0])), la = some.map(q => q[2]), ln = some.map(q => q[3]), box = [Math.min(...ln) * 6000 - 90, Math.min(...la) * 6000 - 90, Math.max(...ln) * 6000 + 90, Math.max(...la) * 6000 + 90];
    s.near = { p: some, l: l.map(g => g.filter(q => q.some(([x, y]) => x > box[0] && x < box[2] && y > box[1] && y < box[3]) || g !== l[0] && q.length > 60)) }; s.key = key; },
  timeline(ctx) { const half = 30 * MIN, first = Math.floor(ctx.now / half) + 1; return Array.from({ length: 5 }, (_, i) => ({ at: (first + i) * half + 1000, state: {} })); },   // places open and close on the half hour
  actions: { async refresh(ctx) { ctx.state.pages = {}; ctx.state.pick = null; await widget.load(ctx); }, show(ctx, a) { ctx.state.views[ctx.family] = a.kind; ctx.state.pick = null; delete ctx.state.pages?.[ctx.family]; }, pick(ctx, a) { ctx.state.pick = { i: a.i, at: ctx.now }; }, other(ctx, a) { widget.actions.pick(ctx, a); },   // the same tap, for the second of two: they trade places
    more(ctx) { const size = 5, total = nearby(ctx).rows.length, from = pageOf(ctx, size, total); ctx.state.pick = null; (ctx.state.pages ??= {})[ctx.family] = { from: from + size >= total ? 0 : from + size, at: ctx.now }; } },
  lockScreen: {
    circular: ctx => { const n = nearby(ctx), x = leads(ctx, n)[0], near = x && n.from.exact, [a, u] = near ? away(x.km) : [n.open, "open"]; return VStack({ spacing: 0 }, near ? Icon(kindIcon(x.p), { font: 14, style: "fill", color: "#FFFFFF", label: "Nearest place" }) : null, t(a, 20, "semibold", { color: "#FFFFFF", minScale: 0.6 }), t(u, 11, "semibold", { color: "#FFFFFF" })); },
    rectangular: ctx => { const n = nearby(ctx), x = leads(ctx, n)[0]; if (!x) return t("None nearby", 15, "semibold", { color: "#FFFFFF" }); const long = x.p.name.length > 17;
      return VStack({ align: "leading", spacing: 0, ...LEFT }, t(x.p.name, 15, "semibold", { color: "#FFFFFF", minScale: 0.7, lineLimit: long ? 2 : 1, ...LEFT }), t((long ? where(x, n.from) + ", " : "") + short(x.s, ctx), 15, "regular", { color: "#FFFFFF", minScale: 0.7 }), long ? null : t(where(x, n.from), 15, "regular", { color: "secondary", minScale: 0.7 })); },
    inline: ctx => Text(nearby(ctx).open + " " + kindOf(ctx).many + " open"),
  },
  render(ctx) {
    const f = ctx.family, W = ctx.width, H = ctx.height, kind = kindOf(ctx), next = KINDS[(KINDS.indexOf(kind) + 1) % 6]; only = kind.id; far5 = false; said.length = 0;
    if (f === "large" || f === "extraLarge") return street(ctx, W, H, f === "large" ? 3 : 5);
    const n = nearby(ctx), none = VStack({ align: "leading", ...FULL, frameAlign: "leading" }, t("None nearby", f === "small" ? 13 : 17, "semibold"));
    const rows = (head, items) => items.length ? List({ id: f + kind.id, spacing: 0 }, Header({ height: 32, spacing: 8 }, head), items) : VStack({ spacing: 0, ...FULL }, HStack({ height: 32, spacing: 8, ...LEFT }, head), none);
    if (f === "small") return root(HStack({ ...FULL, padding: { top: 16, horizontal: 20, bottom: 20 } }, rows([HStack({ spacing: 6, ...LEFT }, disc(kind, true, next), t(kind.name, 13, "semibold", { minScale: 0.6, ...LEFT }))], leads(ctx, n).slice(0, 16).map(x => Link(mapOf(x.p), VStack({ align: "leading", spacing: 2, height: H - 68, padding: { top: 7 }, ...LEFT }, ...(wide(x.p.name) > 17 ? [t(x.p.name, 13, "semibold", { lineLimit: 3, lineGap: 0, minScale: 0.6, height: 48, ...LEFT })] : [t(x.p.name, 15, "semibold", { minScale: 0.7, height: 18, ...LEFT }), t(x.p.note, 12, "regular", { color: GRAY, lineLimit: 2, lineGap: 0, minScale: 0.7, height: 30, ...LEFT, frameAlign: "topLeading" })]), Spacer({ minLength: 0 }), t(brisk(x, ctx), 13, "semibold", { color: tone(x.s), ...MONO, minScale: 0.7 }), t(where(x, n.from), 13, "regular", { color: GRAY, minScale: 0.7 })))))));
    return root(HStack({ ...FULL, padding: { top: 16, horizontal: 20, bottom: 16 } }, rows([HStack({ spacing: 6, ...LEFT }, KINDS.slice(0, 5).map(k => disc(k, k === kind)))], leads(ctx, n).slice(0, 16).map(x => line(x, n, ctx, Math.floor((H - 64) / 2))))));
  },
};
