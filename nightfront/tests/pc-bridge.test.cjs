"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const net = require("node:net");
const {once, EventEmitter} = require("node:events");
const vm = require("node:vm");
const {createGameServer} = require("../pc/server.cjs");
const {standalone} = require("../pc/standalone.cjs");
const {LanLink, HELLO, PORT, MAX_FRAME, localIP} = require("../pc/link.cjs");
const LOCAL = "127.0.0.1";
const read = file => fs.readFileSync(path.join(__dirname,"..",file),"utf8");

test("standalone HTML includes its license, WebRTC and all scripts with exact hashes and no external files",()=>{
  const html=standalone();
  const source=read("app/src/main/assets/index.html");
  const names=Array.from(source.matchAll(/<script src="([^"]+)"/g),m=>m[1]);
  names.splice(names.indexOf("desktop.js"),0,"web-peer.js");
  assert.ok(html.includes(read("../LICENSE").replace(/\r\n?/g,"\n")));
  assert.match(html,/RTCPeerConnection/);
  const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
  assert.equal(scripts.length,names.length);
  assert.ok(names.includes("desktop.js") && !names.includes("room.js"));
  assert.doesNotMatch(html,/<(?:script|link)\b[^>]*\b(?:src|href)=/i);
  assert.match(html,/default-src 'none'; script-src 'sha256-/);
  assert.ok(html.includes("connect-src https://api.github.com/repos/aFunnyStrange/ai_games/releases/tags/games http://*:8765;"));
  assert.doesNotMatch(html,/script-src[^;]*unsafe/);
  for(const [i,script] of scripts.entries()) {
    const directory=names[i]==="web-peer.js"?"pc/":"app/src/main/assets/";
    assert.equal(script,read(directory+names[i]).replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n"));
    const hash=require("node:crypto").createHash("sha256").update(script).digest("base64");
    assert.ok(html.includes("'sha256-"+hash+"'"));
  }
});

function events() {
  const emitter = new EventEmitter();
  const queue = [];
  return {
    push(type,data) { queue.push({type,data}); emitter.emit("ready"); },
    async expect(type) {
      if (!queue.length) await once(emitter,"ready",{signal:AbortSignal.timeout(4000)});
      const event=queue.shift();
      assert.equal(event.type,type,JSON.stringify(event).slice(0,200));
      return event.data;
    }
  };
}

async function testPort() {
  const server=net.createServer().listen(0,LOCAL);
  await once(server,"listening");
  const {port}=server.address();
  server.close();
  await once(server,"close");
  return port;
}

async function service(t) {
  const port=await testPort();
  const http=createGameServer({hosts:()=>[LOCAL],port}).listen(0,LOCAL);
  await once(http,"listening");
  const url="http://"+LOCAL+":"+http.address().port;
  const clients=[];
  t.after(()=>{
    for(const c of clients)c.Room.close();
    http.closeAllConnections();
    http.close();
  });
  async function client() {
    const bus=events();
    const env=vm.createContext({
      window:{addEventListener(){},lanEvent:bus.push},
      crypto,AbortController,TextDecoderStream,
      fetch:(p,opt)=>fetch(url+p,{...opt,headers:{...opt.headers,Origin:url}})
    });
    vm.runInContext(await (await fetch(url+"/room.js")).text(),env);
    const c={Room:env.window.Room,expect:bus.expect};
    clients.push(c);
    return c;
  }
  return {url,port,client};
}

test("PC and Android use the same version, port, byte limit and local-only IPv4 addresses",()=>{
  const android=read("app/src/main/java/com/nightfront/game/LanLink.java");
  assert.equal(Number(android.match(/int HELLO = (0x\w+)/)[1]),HELLO);
  assert.equal(Number(android.match(/int PORT = (\d+)/)[1]),PORT);
  assert.match(android,/MAX_FRAME = 1024 \* 1024/);
  assert.equal(MAX_FRAME,1024*1024);
  for(const ip of ["10.12.34.56","192.168.1.23","172.16.4.2","172.31.255.254","169.254.1.8",LOCAL])
    assert.equal(localIP(ip),ip);
  for(const ip of ["127.1","0.0.0.0","localhost","::1","172.15.2.3","172.32.1.1","1.1.1.1","10.0.0.256"])
    assert.equal(localIP(ip),null);
  assert.equal(localIP("192.168.003.014"),"192.168.3.14");
});

test("PC service only publishes game assets and accepts same-origin room requests", async t=>{
  const {url}=await service(t);
  const html=await (await fetch(url+"/")).text();
  assert.match(html,/connect-src 'self'/);
  assert.match(html,/<script src="room\.js">/);
  assert.match(read("app/src/main/assets/index.html"),/connect-src 'none'/);
  for(const name of ["game.js","style.css","index.html","room.js"])
    assert.equal((await fetch(url+"/"+name)).status,200);
  for(const name of ["pc/server.cjs","server.cjs","link.cjs","node.exe","package.ps1","README.md","..%2fREADME.md"])
    assert.equal((await fetch(url+"/"+name)).status,404);
  for(const origin of ["null","https://example.test",url+"/invalid"]) {
    const response=await fetch(url+"/host",{method:"POST",body:"",headers:{Origin:origin,"X-Nightfront-Room":crypto.randomUUID()}});
    assert.equal(response.status,403);
  }
  assert.equal((await fetch(url+"/join",{method:"POST",body:"127.0.0.1",headers:{Origin:url}})).status,403);
});

test("two PC browser Rooms exchange ordered UTF-8 frames, reject public joins and reopen after disconnect", async t=>{
  const {client}=await service(t);
  const a=await client(),b=await client();
  assert.ok(a.Room.desktop);
  a.Room.join("8.8.8.8");
  assert.match(await a.expect("error"),/IPv4/);
  for(let run=0;run<2;run++) {
    a.Room.host();
    await a.expect("hosting");
    b.Room.join(LOCAL);
    await Promise.all([a.expect("connected"),b.expect("connected")]);
    const frames=["对战\n\"开始\"", "飞机".repeat(55000), ...Array.from({length:16},(_,i)=>JSON.stringify({type:"state",seq:i}))];
    for(const frame of frames)a.Room.send(frame);
    b.Room.send('{"type":"charge"}');
    assert.equal(await a.expect("message"),'{"type":"charge"}');
    for(const frame of frames)assert.equal(await b.expect("message"),frame);
    b.Room.close();
    await a.expect("closed");
  }
});

function word(value) {
  const b=Buffer.alloc(4);
  b.writeUInt32BE(value);
  return b;
}
test("a PC host ignores mismatched handshakes and reassembles split Android frames and heartbeats",async t=>{
  const bus=events(),port=await testPort();
  const link=new LanLink(bus.push,{port,hosts:()=>[LOCAL]});
  t.after(()=>link.close());
  link.host();
  await bus.expect("hosting");
  const bad=net.connect(port,LOCAL);
  bad.write(word(HELLO-1));
  await once(bad,"data");
  await once(bad,"close");
  const peer=net.connect(port,LOCAL);
  t.after(()=>peer.destroy());
  const [hello]=await once(peer,"data");
  assert.equal(hello.readUInt32BE(),HELLO);
  peer.write(hello.subarray(0,2));
  const body=Buffer.from('{"type":"buy","id":"fighter"}');
  peer.write(Buffer.concat([hello.subarray(2),word(0),word(body.length),body.subarray(0,4)]));
  await bus.expect("connected");
  peer.write(Buffer.concat([body.subarray(4),word(0),word(2),Buffer.from("{}")]));
  assert.equal(await bus.expect("message"),body.toString());
  assert.equal(await bus.expect("message"),"{}");
  link.send(body);
  const [frame]=await once(peer,"data");
  assert.deepEqual(frame,Buffer.concat([word(body.length),body]));
  peer.write(word(MAX_FRAME+1));
  assert.match(await bus.expect("closed"),/格式/);
});
