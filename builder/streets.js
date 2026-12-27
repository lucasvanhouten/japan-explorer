#!/usr/bin/env node
/* streets.js — the street map under the pins of Out and about and its widget. Plain Node, nothing to install.
 *
 *   node builder/streets.js kinosaki --around 35.6262,134.8130          streets within 2 km of a point
 *   node builder/streets.js kinosaki --around 35.6262,134.8130 --km 3
 *
 * Writes builder/streets/<name>.json from OpenStreetMap. The kit already has the cities of its guides; out-and-about.js
 * calls this by itself for a stay anywhere else. Only the box on the map is sent, never a name, a date or a hotel.
 * Map data © OpenStreetMap contributors, under the Open Database Licence (openstreetmap.org/copyright).
 */
"use strict";
const fs = require("fs"), path = require("path"), cp = require("child_process");
const DIR = path.join(__dirname, "streets"), API = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const LAYERS = ["major", "minor", "rail", "river", "coast", "water", "park"];

/* a line as text: each step from the last point in 1/100,000 of a degree, zigzagged, 5 bits a character. No quote, backslash
 * or < in it, so it can stand in a script as it is */
const AB = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
const num = (n) => { let v = n < 0 ? -n * 2 - 1 : n * 2, o = ""; do { o += AB[(v & 31) | (v > 31 ? 32 : 0)]; v >>>= 5; } while (v); return o; };
const pack = (lines, at) => { let y = at[0], x = at[1]; return lines.map((l) => l.map(([a, b]) => { const t = num(a - y) + num(b - x); y = a; x = b; return t; }).join("")).join("."); };
function unpack(text, at) {
  let y = at[0], x = at[1]; const out = [];
  for (const s of text ? text.split(".") : []) { const l = []; let v = 0, k = 0, odd = null;
    for (const c of s) { const n = AB.indexOf(c); v |= (n & 31) << k; k += 5; if (n > 31) continue; const d = v & 1 ? -((v + 1) >> 1) : v >> 1; v = k = 0; if (odd === null) odd = d; else { y += odd; x += d; odd = null; l.push([y, x]); } } out.push(l); }
  return out;
}
/* Douglas-Peucker: drops the points that a phone screen can't show */
function thin(p, tol) {
  if (p.length < 3) return p;
  const keep = new Uint8Array(p.length), todo = [[0, p.length - 1]]; keep[0] = keep[p.length - 1] = 1;
  while (todo.length) { const [a, b] = todo.pop(), [y1, x1] = p[a], dy = p[b][0] - y1, dx = p[b][1] - x1, L = dx * dx + dy * dy; let far = tol, at = 0;
    for (let i = a + 1; i < b; i++) { const t = L ? Math.max(0, Math.min(1, ((p[i][1] - x1) * dx + (p[i][0] - y1) * dy) / L)) : 0, d = Math.hypot(p[i][1] - x1 - t * dx, p[i][0] - y1 - t * dy); if (d > far) { far = d; at = i; } }
    if (at) { keep[at] = 1; todo.push([a, at], [at, b]); } }
  return p.filter((_, i) => keep[i]);
}
/* a street comes as many short pieces; joined end to end they take far less room */
function join(lines) {
  const ends = new Map(), key = (p) => p[0] + "," + p[1], add = (l) => [l[0], l[l.length - 1]].forEach((p) => { const k = key(p); if (!ends.has(k)) ends.set(k, new Set()); ends.get(k).add(l); });
  const drop = (l) => [l[0], l[l.length - 1]].forEach((p) => { const s = ends.get(key(p)); if (s) s.delete(l); });
  lines.forEach(add); const out = [], used = new Set();
  for (const first of lines) { if (used.has(first)) continue; used.add(first); drop(first); let l = first;
    for (const side of [1, 0]) for (;;) { const tip = side ? l[l.length - 1] : l[0], prev = side ? l[l.length - 2] : l[1], near = [...(ends.get(key(tip)) || [])];
      const turn = (m) => { const q = key(m[0]) === key(tip) ? m[1] : m[m.length - 2], a = Math.atan2(tip[0] - prev[0], tip[1] - prev[1]), b = Math.atan2(q[0] - tip[0], q[1] - tip[1]); return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); };
      const m = near.filter((x) => x.length > 1 && turn(x) < 1).sort((a, b) => turn(a) - turn(b))[0]; if (!m) break;
      used.add(m); drop(m); const w = key(m[0]) === key(tip) ? m : [...m].reverse(); l = side ? [...l, ...w.slice(1)] : [...[...w].reverse().slice(0, -1), ...l]; }
    out.push(l); }
  return out;
}
const areaOf = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[1] * q[0] - q[1] * p[0]; }, 0)) / 2;

/* core: [south, west, north, east], where the small streets are drawn; wide: where the main roads go on */
function ask(core, wide) {
  const box = (b) => `(${b.map((x) => x.toFixed(4)).join(",")})`, big = (core[2] - core[0]) * (core[3] - core[1]) > 0.004;
  const q = `[out:json][timeout:170];(way["highway"~"^(motorway|trunk|primary|secondary)$"]${box(wide)};way["highway"~"^(tertiary|unclassified${big ? "" : "|residential|pedestrian|living_street"})$"]${box(core)};`
    + `way["railway"~"^(rail|subway|light_rail|tram|monorail)$"]["service"!~"."]${box(wide)};way["natural"~"^(coastline|water)$"]${box(wide)};way["waterway"~"^(riverbank|river)$"]${box(wide)};way["leisure"~"^(park|garden)$"]${box(wide)};relation["natural"="water"]${box(wide)};node["railway"~"^(station|tram_stop)$"]${box(wide)};nwr["tourism"~"^(attraction|museum|viewpoint|zoo|aquarium|theme_park)$"]["name:en"]["wikidata"]${box(core)};nwr["leisure"~"^(park|garden)$"]["name:en"]["wikidata"]${box(core)};);out geom;`;
  let why = "";
  for (let i = 0; i < 4; i++) { const r = cp.spawnSync("curl", ["-sS", "-m", "175", "-A", "trip-map-builder/1.0", "--data-urlencode", "data@-", API[i % 2]], { input: q, maxBuffer: 1 << 29, encoding: "utf8" });
    try { return JSON.parse(r.stdout).elements; } catch (e) { why = String(r.stderr || r.stdout || r.error || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120); cp.spawnSync(process.execPath, ["-e", `setTimeout(()=>{},${3000 + 6000 * i})`]); } }
  throw new Error(`OpenStreetMap did not answer (${why || "no network?"})`);
}
function make(core, wide) {
  const L = Object.fromEntries(LAYERS.map((k) => [k, []])), stations = new Map(), sights = new Map();
  const at = (g) => g.filter(Boolean).map((p) => [Math.round(p.lat * 1e5), Math.round(p.lon * 1e5)]).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  for (const e of ask(core, wide)) { const t = e.tags || {};
    /* a sight, to start from: its name and the middle of it */
    if (t.tourism || t.leisure && t.wikidata && t["name:en"]) { const b = e.bounds, y = b ? (b.minlat + b.maxlat) / 2 : e.lat, x = b ? (b.minlon + b.maxlon) / 2 : e.lon; if (y && t["name:en"] && !sights.has(t["name:en"])) sights.set(t["name:en"], [t["name:en"], +y.toFixed(5), +x.toFixed(5), t.name || ""]); if (!t.leisure || e.type !== "way") continue; }
    if (t.railway === "tram_stop") { const n = (t["name:en"] || t.name || "").replace(/ (?:Station|Stop)$/i, ""); if (n && !stations.has(n) && !sights.has(`${n} tram stop`)) sights.set(`${n} tram stop`, [`${n} tram stop`, +e.lat.toFixed(5), +e.lon.toFixed(5), t.name || ""]); continue; }
    if (e.type === "node") { const n = (t["name:en"] || t.name || "").replace(/ Station$/, ""); if (n && !/\bfloor\b|のりば/i.test(n) && !stations.has(n)) stations.set(n, [n, +e.lat.toFixed(5), +e.lon.toFixed(5), t.name || ""]); continue; }
    if (e.type === "relation") { join((e.members || []).filter((m) => m.role === "outer" && m.geometry).map((m) => at(m.geometry)).filter((l) => l.length > 1)).forEach((l) => { if (l.length > 3 && areaOf(l) > 2500) L.water.push(l); }); continue; }
    const l = at(e.geometry || []); if (l.length < 2 || (t.tunnel === "yes" && t.highway)) continue;
    const k = t.highway ? (/^(motorway|trunk|primary|secondary)$/.test(t.highway) ? "major" : "minor") : t.railway ? "rail" : t.natural === "coastline" ? "coast" : t.waterway === "river" ? "river" : t.leisure ? "park" : "water";
    if ((k === "park" || k === "water") && (l.length < 4 || areaOf(l) < 2500)) continue;
    L[k].push(l); }
  const mid = [Math.round((core[0] + core[2]) * 5e4), Math.round((core[1] + core[3]) * 5e4)], out = { about: "© OpenStreetMap contributors (openstreetmap.org/copyright). Made by builder/streets.js.", core, mid, stations: [...stations.values()], ...(sights.size ? { sights: [...sights.values()] } : {}) };
  for (const k of LAYERS) { const tol = { major: 5, minor: 5, rail: 6, river: 8, coast: 8, water: 8, park: 8 }[k], line = k !== "park" && k !== "water";
    const l = (line ? join(L[k]) : L[k]).map((x) => thin(x, tol)).filter((x) => x.length > (line ? 1 : 3)); out[k] = pack(l, mid); }
  return out;
}
const boxAround = (lat, lng, km) => { const y = km / 111.2, x = y / Math.cos(lat * Math.PI / 180); return [lat - y, lng - x, lat + y, lng + x]; };
const write = (name, m) => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, `${name}.json`), JSON.stringify(m)); return path.join(DIR, `${name}.json`); };
const read = (name) => { const f = path.join(DIR, `${name}.json`); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null; };
const names = () => (fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)) : []);
const around = (lat, lng, km = 2) => make(boxAround(lat, lng, km), boxAround(lat, lng, km + 1.5));
module.exports = { LAYERS, AB, unpack, thin, make, around, write, read, names, areaOf };

if (require.main === module) {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i < 0 ? null : a[i + 1]; }, m = /^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/.exec(opt("--around") || ""), km = +(opt("--km") || 2);
  if (!/^[a-z][a-z-]*$/.test(a[0] || "") || !m || !(km > 0 && km <= 8)) { console.error("usage: node builder/streets.js <name in small letters> --around 35.6262,134.8130 [--km 2]"); process.exit(1); }
  try { const f = write(a[0], around(+m[1], +m[2], km)); console.log(`${path.relative(process.cwd(), f)}: ${Math.round(fs.statSync(f).size / 1024)} KB`); } catch (e) { console.error(e.message); process.exit(1); }
}
