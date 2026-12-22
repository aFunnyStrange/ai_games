"use strict";

// The browser talks only to loopback. LAN players (including Android) exchange
// the original length-prefixed TCP protocol, never HTTP or browser commands.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const {spawn} = require("node:child_process");
const {LanLink, MAX_FRAME} = require("./link.cjs");

const root = path.resolve(__dirname, "..");
const assets = fs.existsSync(path.join(root, "index.html")) ? root : path.join(root, "app/src/main/assets");
const HOST = "127.0.0.1";
const DEFAULT_PORT = 38260;
const mime = {".js":"application/javascript", ".css":"text/css", ".html":"text/html"};

function loadAssets() {
  const files = new Map();
  for (const ent of fs.readdirSync(assets, {withFileTypes:true})) {
    if (!ent.isFile() || !/^[\w-]+\.(js|css|html)$/.test(ent.name)) continue;
    files.set("/"+ent.name, fs.readFileSync(path.join(assets, ent.name)));
  }
  const html = files.get("/index.html").toString("utf8")
    .replace("connect-src 'none'", "connect-src 'self'")
    .replace("</head>", '  <script src="room.js"></script>\n</head>');
  files.set("/index.html", Buffer.from(html));
  files.set("/room.js", fs.readFileSync(path.join(__dirname, "room.js")));
  return files;
}

function createGameServer(options) {
  const files = loadAssets();
  const sessions = new Map();
  const server = http.createServer((req, res) => {
    const host = HOST + ":" + server.address().port;
    const end = status => { res.writeHead(status); res.end(); };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    if (req.headers.host !== host) return end(403);
    if (req.method === "GET") {
      if (req.url === "/favicon.ico") return end(204);
      const file = req.url === "/" ? "/index.html" : req.url;
      if (!files.has(file)) return end(404);
      res.setHeader("Content-Type", mime[path.extname(file)] + "; charset=utf-8");
      return res.end(files.get(file));
    }

    // A private origin and non-simple request header keep unrelated pages
    // from starting a listener, probing an address or joining another tab.
    if (req.method !== "POST" || req.headers.origin !== "http://"+host) return end(403);
    const id = req.headers["x-nightfront-room"];
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return end(403);
    if (!["/host", "/join", "/send", "/close"].includes(req.url)) return end(404);
    const size = Number(req.headers["content-length"]);
    if (!Number.isInteger(size) || size < 0 || size > (req.url === "/send" ? MAX_FRAME : 32))
      return end(413);
    const chunks = [];
    req.on("data", part => chunks.push(part));
    req.on("end", () => {
      if (res.destroyed) return;
      const body = Buffer.concat(chunks);
      const existing = sessions.get(id);
      if (req.url === "/close") {
        existing?.end();
        return end(204);
      }
      if (req.url === "/send") {
        if (!existing) return end(410);
        existing.link.send(body);
        return end(204);
      }
      if (existing || sessions.size >= 8) return end(409);
      // One streaming response carries all inbound events in transport order.
      res.writeHead(200, {"Content-Type":"application/x-ndjson; charset=utf-8"});
      res.flushHeaders();
      const link = new LanLink((type,data) => {
        if (res.writableLength > 8 * MAX_FRAME) return session.end();
        res.write(JSON.stringify([type,data])+"\n");
        if (type === "error" || type === "closed") session.end();
      }, options);
      const session = {
        link,
        end() {
          if (!sessions.delete(id)) return;
          link.close();
          res.end();
        }
      };
      sessions.set(id,session);
      res.once("close", () => session.end());
      if (req.url === "/host") link.host();
      else link.join(body.toString("utf8"));
    });
  });
  return server;
}

function launch() {
  const server = createGameServer();
  const requested = !process.argv.includes("--no-open");
  let retry = true;
  server.on("error", err => {
    if (retry && err.code === "EADDRINUSE") {
      retry = false;
      return server.listen(0,HOST);
    }
    console.error("启动失败，请检查本机网络 / Could not start. Check your local network.", err.message);
    process.exitCode = 1;
  });
  server.once("listening",() => {
    retry = false;
    const url = "http://" + HOST + ":" + server.address().port + "/";
    console.log("夜幕战线 · Nightfront PC\n\n用本机浏览器打开 / Open in your browser  " + url);
    console.log("游戏时请保留本窗口。退出游戏后可关闭窗口，或按 Ctrl+C 停止。");
    console.log("Keep this window open while playing. Close it or press Ctrl+C to stop.");
    if (!requested) return;
    const [command, args] = process.platform === "win32" ?
      ["rundll32.exe", ["url.dll,FileProtocolHandler",url]] :
      [process.platform === "darwin" ? "open" : "xdg-open", [url]];
    const browser = spawn(command,args,{detached:true,windowsHide:true,stdio:"ignore"});
    browser.on("error", () => console.log("请手动复制上方网址到浏览器。\nCopy the address above into your browser."));
    browser.unref();
  });
  server.listen(DEFAULT_PORT,HOST);
}

if (require.main === module) launch();
module.exports = {createGameServer};
