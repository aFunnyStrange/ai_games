"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const http = require("node:http");
const net = require("node:net");
const {once,EventEmitter} = require("node:events");
const {setTimeout:delay} = require("node:timers/promises");
const {createGameServer} = require("../pc/server.cjs");
const HOST = "127.0.0.1";

function inbox() {
  const events = new EventEmitter(),queue=[];
  return {
    push(...args) { queue.push(args); events.emit("next"); },
    async take(type) {
      if (!queue.length) await once(events,"next",{signal:AbortSignal.timeout(3500)});
      const [name,...args]=queue.shift();
      assert.equal(name,type);
      assert.ok(args.every(x=>typeof x==="string"));
      return args;
    }
  };
}

async function service(t) {
  const probe=net.createServer().listen(0,HOST);
  await once(probe,"listening");
  const port=probe.address().port;
  await new Promise(resolve=>probe.close(resolve));
  const server=createGameServer({port,hosts:()=>[HOST]}).listen(0,HOST);
  await once(server,"listening");
  const url="http://"+HOST+":"+server.address().port;
  const script=await (await fetch(url+"/room.js")).text();
  const tabs=[];
  t.after(()=>{
    for (const tab of tabs) tab.pagehide();
    server.close();
    server.closeAllConnections();
  });
  return function tab() {
    const game=inbox(),mcp=inbox(),requests=[];
    const window={mcpEvent:mcp.push,lanEvent:game.push,
      addEventListener(event,fn) { if (event==="pagehide") this.pagehide=fn; }};
    vm.runInNewContext(script,{window,crypto,AbortController,TextDecoderStream,
      fetch(path,opt) {
        requests.push(path);
        return fetch(url+path,{...opt,headers:{...opt.headers,Origin:url}});
      }});
    tabs.push(window);
    const room=window.Room;
    return {room,mcp,game,requests,pagehide:window.pagehide,async open() {
      assert.equal(room.mcpOpen(),undefined);
      const [n]=await mcp.take("port");
      assert.ok(Number(n)>=38262 && Number(n)<=38271);
      return Number(n);
    }};
  };
}

// Use node:http so the Host header and chunked bodies are under test control.
function request(port,body="{}",headers={},method="POST",path="/mcp") {
  return new Promise((resolve,reject)=>{
    const req=http.request({host:HOST,port,method,path,agent:false,
      headers:{"Content-Type":"application/json",...headers}},res=>{
      const chunks=[];
      res.on("data",part=>chunks.push(part));
      res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,text:Buffer.concat(chunks).toString()}));
    });
    req.setTimeout(4000,()=>req.destroy(Error("MCP HTTP request stalled")));
    req.on("error",reject);
    if (Array.isArray(body)) { for (const part of body) req.write(part); req.end(); }
    else req.end(body);
  });
}

async function waitClosed(port) {
  for (let i=0;i<50;i++) {
    const probe=net.createServer().listen(port,HOST);
    try {
      await once(probe,"listening");
      return new Promise(resolve=>probe.close(resolve));
    } catch (err) { if (err.code!=="EADDRINUSE") throw err; }
    await delay(10);
  }
  assert.fail("Listener was not released");
}

test("two tabs own distinct MCP ports before, during and after their TCP match",async t=>{
  const tab=await service(t),a=tab(),b=tab();
  const [p,q]=await Promise.all([a.open(),b.open()]);
  assert.notEqual(p,q);
  const first=request(p,'{"id":"one"}'),second=request(q,'{"id":"two"}');
  const [x,textA]=await a.mcp.take("request"),[y,textB]=await b.mcp.take("request");
  assert.notEqual(x,y);
  assert.equal(textA,'{"id":"one"}');
  assert.equal(textB,'{"id":"two"}');
  a.room.mcpReply(y,"wrong tab");
  b.room.mcpReply(x,"wrong tab");
  a.room.mcpReply(x,'{"seat":"房主"}');
  b.room.mcpReply(y,'{"seat":"来宾"}');
  assert.equal((await first).text,'{"seat":"房主"}');
  assert.equal((await second).text,'{"seat":"来宾"}');
  a.room.host();
  await a.game.take("hosting");
  b.room.join(HOST);
  await Promise.all([a.game.take("connected"),b.game.take("connected")]);
  const calls=Array.from({length:8},(_,i)=>request(p,JSON.stringify({i})));
  const ids=new Map();
  for (let i=0;i<calls.length;i++) {
    const [id,text]=await a.mcp.take("request");
    ids.set(id,text);
  }
  for (const [id,text] of [...ids].reverse()) a.room.mcpReply(id,text);
  a.room.send("正在交战");
  assert.deepEqual(await b.game.take("message"),["正在交战"]);
  assert.deepEqual((await Promise.all(calls)).map(r=>JSON.parse(r.text).i),[0,1,2,3,4,5,6,7]);
  for (const c of [a,b]) assert.equal(c.requests.filter(p=>p==="/events").length,1);
  b.room.mcpClose();
  await waitClosed(q);
  b.room.send("仍可操作");
  assert.deepEqual(await a.game.take("message"),["仍可操作"]);
  b.room.close();
  await a.game.take("closed");
  a.room.close();
  const notification=request(p);
  const [id]=await a.mcp.take("request");
  a.room.mcpReply(id,"");
  const response=await notification;
  assert.equal(response.status,202);
  assert.equal(response.text,"");
  a.pagehide();
  await waitClosed(p);
});

test("MCP requires exact loopback Host and JSON POST without Origin, bounds raw UTF-8 including chunked input",async t=>{
  const tab=await service(t),a=tab(),p=await a.open();
  for (const headers of [{Host:"localhost:"+p},{Host:HOST+":"+(p+1)},{Origin:"null"},{Origin:""},{Origin:"http://"+HOST+":"+p}]) {
    const result=await request(p,"{}",headers);
    assert.equal(result.status,403);
    assert.equal(result.headers["access-control-allow-origin"],undefined);
  }
  for (const method of ["GET","DELETE","OPTIONS"]) assert.equal((await request(p,"",{},method)).status,405);
  assert.equal((await request(p,"{}",{},"POST","/other")).status,404);
  for (const type of ["text/plain","application/jsonp","application/json; charset=utf-16"])
    assert.equal((await request(p,"{}",{"Content-Type":type})).status,415);
  assert.equal((await request(p,Buffer.from([0xff]))).status,400);
  const body=JSON.stringify("防".repeat(21844)+"ab");
  assert.equal(Buffer.byteLength(body),65536);
  for (const payload of [body+" ",[body," "]]) assert.equal((await request(p,payload)).status,413);
  const call=request(p,[body.slice(0,16),body.slice(16)],{"Content-Type":'application/json; charset="UTF-8"'});
  const [id,text]=await a.mcp.take("request");
  assert.equal(text,body);
  const reply=JSON.stringify({value:"装甲".repeat(16000)});
  a.room.mcpReply(id,reply);
  const result=await call;
  assert.equal(result.status,200);
  assert.match(result.headers["content-type"],/^application\/json/);
  assert.equal(result.text,reply);
  const invalid=request(p,"{");
  const [bad,raw]=await a.mcp.take("request");
  assert.equal(raw,"{");
  a.room.mcpReply(bad,'{"error":"parse"}');
  assert.equal((await invalid).text,'{"error":"parse"}');
});

test("closing a tab releases pending HTTP requests and stale replies cannot reach a reopened listener",async t=>{
  const tab=await service(t),a=tab(),p=await a.open();
  const waiting=request(p).catch(err=>({status:err.code}));
  const [old]=await a.mcp.take("request");
  a.room.mcpClose();
  assert.ok([503,"ECONNRESET"].includes((await waiting).status));
  await waitClosed(p);
  const q=await a.open();
  const call=request(q);
  const [id]=await a.mcp.take("request");
  assert.notEqual(old,id);
  a.room.mcpReply(old,"stale");
  a.room.mcpReply(id,"{}");
  assert.equal((await call).text,"{}");
  a.pagehide();
  await waitClosed(q);
});

test("unavailable MCP ports stop at 38271 and do not disconnect the TCP player",async t=>{
  const tab=await service(t),a=tab(),b=tab();
  a.room.host();
  await a.game.take("hosting");
  b.room.join(HOST);
  await Promise.all([a.game.take("connected"),b.game.take("connected")]);
  const attempts=[];
  // Simulate occupied ports without taking over other running copies' ports.
  const listen=t.mock.method(http.Server.prototype,"listen",function(port,host) {
    attempts.push([port,host]);
    queueMicrotask(()=>this.emit("error",Object.assign(Error("busy"),{code:"EADDRINUSE"})));
    return this;
  });
  a.room.mcpOpen();
  assert.deepEqual(await a.mcp.take("error"),[""]);
  listen.mock.restore();
  assert.deepEqual(attempts,Array.from({length:10},(_,i)=>[38262+i,HOST]));
  a.room.send("同一房间");
  assert.deepEqual(await b.game.take("message"),["同一房间"]);
  const p=await a.open();
  a.pagehide();
  await waitClosed(p);
});
