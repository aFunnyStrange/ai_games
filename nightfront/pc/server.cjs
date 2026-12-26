"use strict";

// The browser talks only to loopback. LAN players (including Android) exchange
// the original length-prefixed TCP protocol, never HTTP or browser commands.
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const {randomUUID} = require("node:crypto");
const {spawn} = require("node:child_process");
const {LanLink, MAX_FRAME} = require("./link.cjs");

const root = path.resolve(__dirname, "..");
const assets = path.join(root, "app/src/main/assets");
const HOST = "127.0.0.1";
const DEFAULT_PORT = 38260;
const MAX_REQUEST = 65536;
const mime = {".js":"application/javascript", ".css":"text/css", ".html":"text/html"};

function loadAssets() {
  const files = new Map();
  for (const ent of fs.readdirSync(assets, {withFileTypes:true})) {
    if (!ent.isFile() || !/^[\w-]+\.(js|css|html)$/.test(ent.name)) continue;
    files.set("/"+ent.name, fs.readFileSync(path.join(assets, ent.name)));
  }
  const html = files.get("/index.html").toString("utf8")
    .replace("connect-src 'none'", "connect-src 'self' https://api.github.com/repos/aFunnyStrange/ai_games/releases/tags/games http://*:8765")
    .replace("</head>", '  <script src="room.js"></script>\n</head>');
  files.set("/index.html", Buffer.from(html));
  files.set("/room.js", fs.readFileSync(path.join(__dirname, "room.js")));
  return files;
}

// One loopback-only listener per opt-in tab. JSON-RPC and all game logic stay
// in that tab. The transport id is unrelated to any id in the JSON body.
function mcpListener(notify) {
  let port = 38262, closed = false;
  const pending = new Map();
  const api = http.createServer({headersTimeout:5000,requestTimeout:10000},(req,res) => {
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Content-Type-Options","nosniff");
    const reject = status => {
      res.writeHead(status,{"Connection":"close"});
      res.end();
    };
    if (closed) return reject(503);
    if (req.headersDistinct.host?.length !== 1 || req.headers.host !== HOST+":"+port ||
        req.headers.origin !== undefined) return reject(403);
    if (req.url !== "/mcp") return reject(404);
    if (req.method !== "POST") {
      res.setHeader("Allow","POST");
      return reject(405);
    }
    if (req.headersDistinct["content-type"]?.length !== 1 ||
        !/^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-?8"|utf-?8))?$/i.test(req.headers["content-type"]))
      return reject(415);
    if (Number(req.headers["content-length"]) > MAX_REQUEST) return reject(413);
    if (pending.size >= 32) return reject(503);

    const id = randomUUID();
    const deadline = setTimeout(()=>finish(504),10000);
    function finish(status,body) {
      if (!pending.delete(id)) return;
      clearTimeout(deadline);
      if (res.destroyed) return;
      if (status >= 400) return reject(status);
      if (body?.length) res.setHeader("Content-Type","application/json; charset=utf-8");
      res.writeHead(status);
      res.end(body);
    }
    pending.set(id,finish);
    res.once("close",()=>finish(503));
    // Count bytes also for clients using chunked transfer encoding.
    const data = Buffer.allocUnsafe(MAX_REQUEST);
    let size = 0;
    req.on("data",part=>{
      if (!pending.has(id)) return;
      if (size + part.length > MAX_REQUEST) return finish(413);
      size += part.copy(data,size);
    });
    req.on("end",()=>{
      if (!pending.has(id)) return;
      if (!size) return finish(400);
      let text;
      try { text = new TextDecoder("utf-8",{fatal:true}).decode(data.subarray(0,size)); }
      catch { return finish(400); }
      notify("request",id,text);
    });
  });
  api.maxConnections = 64;
  api.setTimeout(12000);
  function close() {
    closed = true;
    for (const finish of pending.values()) finish(503);
    if (api.listening) api.close();
    api.closeAllConnections();
  }
  api.on("error",err=>{
    if (closed) return;
    if (!api.listening && port < 38271 && ["EADDRINUSE","EACCES"].includes(err.code))
      return api.listen(++port,HOST);
    close();
    notify("error","");
  });
  api.on("listening",()=>{
    if (closed) return close();
    notify("port",String(port));
  });
  api.listen(port,HOST);
  return {close,reply(id,body) { pending.get(id)?.(body.length ? 200 : 202,body); }};
}

// Multiplex the two independent channels on one browser connection per tab.
// Replacing a channel never changes the other one or reuses its event id.
function openTab(res,options,onEnd) {
  let game, mcp, ended = false;
  function end() {
    if (ended) return;
    ended = true;
    onEnd();
    game?.close();
    mcp?.close();
    res.end();
  }
  function emit(id,...event) {
    if (ended) return;
    if (res.writableLength > 8 * MAX_FRAME) return end();
    res.write(JSON.stringify([id,...event])+"\n");
  }
  res.once("close",end);
  res.writeHead(200,{"Content-Type":"application/x-ndjson; charset=utf-8"});
  res.write("\n");
  return {end,dispatch(action,id,body,request) {
    if (action === "/host" || action === "/join") {
      game?.close();
      game = new LanLink((...args)=>emit(id,...args),options);
      game.id = id;
      if (action === "/host") game.host();
      else game.join(body.toString("utf8"));
    } else if (action === "/mcp-open") {
      mcp?.close();
      mcp = mcpListener((...args)=>emit(id,...args));
      mcp.id = id;
    } else if (action === "/close") {
      if (game?.id === id) { game.close(); game = null; }
      if (mcp?.id === id) { mcp.close(); mcp = null; }
    } else if (action === "/send" && game?.id === id) game.send(body);
    else if (action === "/mcp-reply" && mcp?.id === id) mcp.reply(request,body);
  }};
}

const updates = require("./update.cjs");
function createGameServer(options,base=root) {
  const update = updates.handler(base,root);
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
    if (req.url === "/update" && typeof req.headers["x-nightfront-update"] === "string") return update(req,res);
    const id = req.headers["x-nightfront-room"], channel = req.headers["x-nightfront-channel"];
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    if (!uuid.test(id) || (req.url !== "/events" && req.url !== "/end" && !uuid.test(channel))) return end(403);
    if (!["/events","/end","/host","/join","/send","/close","/mcp-open","/mcp-reply"].includes(req.url))
      return end(404);
    const size = Number(req.headers["content-length"]);
    if (!Number.isInteger(size) || size < 0 || size > (["/send","/mcp-reply"].includes(req.url) ? MAX_FRAME : 32))
      return end(413);
    const chunks = [];
    req.on("data", part => chunks.push(part));
    req.on("end", () => {
      if (res.destroyed) return;
      const body = Buffer.concat(chunks);
      const existing = sessions.get(id);
      if (req.url === "/end") {
        existing?.end();
        return end(204);
      }
      if (req.url !== "/events") {
        if (!existing) return end(410);
        existing.dispatch(req.url,channel,body,req.headers["x-nightfront-request"]);
        return end(204);
      }
      // Leave a socket for replies under the six-connection HTTP/1.1 limit.
      if (existing || sessions.size >= 5) return end(409);
      sessions.set(id,openTab(res,options,()=>sessions.delete(id)));
    });
  });
  return server;
}

function launch(base=root) {
  const server = createGameServer(undefined,base);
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

module.exports = {createGameServer,launch};
if (require.main === module) require(path.join(updates.current(root),"pc/server.cjs")).launch(root);
