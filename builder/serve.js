#!/usr/bin/env node
/* Shows the kit's pages in a browser: `node builder/serve.js`. Needs nothing but Node.js, answers this computer only,
 * and takes the next port when 8790 is busy, so use the address it prints. */
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = fs.realpathSync(path.join(__dirname, "..")), FIRST = 8790, LAST = 8799;
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".md": "text/plain; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const server = http.createServer((req, res) => {
  const no = () => { res.writeHead(404, { "Content-Type": "text/plain" }); res.end("Not found"); };
  let file;
  try { file = fs.realpathSync(path.join(ROOT, decodeURIComponent(req.url.split(/[?#]/)[0]))); } catch (e) { return no(); }
  if (!file.startsWith(ROOT + path.sep) || !fs.statSync(file).isFile()) return no();
  res.writeHead(200, { "Content-Type": TYPE[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
});
/* a busy port is one that answers on either local address: listening alone would let two programs share it */
const answers = (port, host) => new Promise((done) => { const c = require("net").connect({ port, host });
  c.on("connect", () => { c.destroy(); done(true); }); c.on("error", () => done(false)); c.setTimeout(500, () => { c.destroy(); done(false); }); });
(async () => {
  for (let port = FIRST; port <= LAST; port++) {
    if (await answers(port, "127.0.0.1") || await answers(port, "::1")) continue;
    if (await new Promise((done) => { server.once("error", () => done(false)); server.listen(port, "localhost", () => done(true)); }))
      return console.log(`Route page: http://localhost:${port}/guides/route-explorer.html${port === FIRST ? "" : `\nPort ${FIRST} was busy: in every address route.js prints, change ${FIRST} to ${port}.`}`);
  }
  console.error(`Ports ${FIRST} to ${LAST} are all busy. Use --page route.html on the route command and open that file instead.`); process.exit(1);
})();
