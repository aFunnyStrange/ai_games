"use strict";

// A double-clickable game with a browser-to-browser LAN transport.
// Preserve each source script's execution boundary, including its CSP hash.
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const root = path.resolve(__dirname,"..");
const assets = path.join(root,"app/src/main/assets");

function standalone() {
  // HTML parsing normalizes newlines before enforcing CSP hashes.
  const read = name => fs.readFileSync(name==="web-peer.js" ? path.join(__dirname,name) : path.join(assets,name),"utf8")
    .replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n");
  const hashes = [];
  const license = fs.readFileSync(path.resolve(root,"../LICENSE"),"utf8").replace(/\r\n?/g,"\n");
  if (license.includes("--")) throw Error("License cannot be embedded as an HTML comment");
  const html = read("index.html")
    .replace("<!doctype html>",()=> "<!doctype html>\n<!--\n"+license+"\n-->")
    .replace('<script src="desktop.js">','<script src="web-peer.js"></script>\n  <script src="desktop.js">')
    .replace(/<link rel="stylesheet" href="([\w-]+\.css)">/g, (_,name) => {
      const css = read(name);
      if (/<\/style/i.test(css)) throw Error("Invalid inline stylesheet in " + name);
      return "<style>"+css+"</style>";
    })
    .replace(/<script src="([\w-]+\.js)"><\/script>/g, (_,name) => {
      const code = read(name);
      if (/<\/script/i.test(code)) throw Error("Invalid inline script in " + name);
      hashes.push("'sha256-"+createHash("sha256").update(code).digest("base64")+"'");
      return "<script>"+code+"</script>";
    });
  const policy = "default-src 'none'; script-src " + hashes.join(" ") +
    "; style-src 'unsafe-inline'; connect-src https://api.github.com/repos/aFunnyStrange/ai_games/releases/tags/games http://*:8765; base-uri 'none'; form-action 'none'";
  const csp = /<meta http-equiv="Content-Security-Policy" content="[^"]*">/;
  if (!hashes.length || !csp.test(html) || /<(?:script|link)\b[^>]*\b(?:src|href)=/i.test(html))
    throw Error("Expected local assets and a CSP in index.html");
  return html.replace(csp, () => '<meta http-equiv="Content-Security-Policy" content="'+policy+'">');
}

if (require.main === module) {
  const target = path.join(root,"dist/Nightfront-PC.html");
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,standalone(),"utf8");
  console.log(target);
}
module.exports = {standalone};
