"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const http=require("node:http");
const path=require("node:path");
const {spawn}=require("node:child_process");
const {once}=require("node:events");

const proxy=path.resolve(__dirname,"../mcp/proxy.cjs");
async function run(args,lines=[]) {
  const child=spawn(process.execPath,[proxy,...args],{windowsHide:true,timeout:6000});
  let out="",err="";
  child.stdout.setEncoding("utf8").on("data",v=>out+=v);
  child.stderr.setEncoding("utf8").on("data",v=>err+=v);
  child.stdin.end(lines.join("\r\n"));
  const [status]=await once(child,"close");
  return {status,err,replies:out.trim().split("\n").filter(Boolean).map(line=>JSON.parse(line))};
}
async function endpoint(t,respond) {
  const seen=[];
  const server=http.createServer(async(req,res)=>{
    let body="";
    req.setEncoding("utf8");
    for await(const part of req)body+=part;
    seen.push({method:req.method,url:req.url,headers:req.headers,body});
    respond(res,JSON.parse(body));
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>server.close());
  const url="http://127.0.0.1:"+server.address().port+"/mcp";
  return {seen,args:["--game-rpc",url]};
}

test("proxy requires an explicit loopback game URL with a non-privileged port",async()=>{
  const local="http://127.0.0.1:38262/mcp";
  for(const args of [[],["--other",local],["--game-rpc",local,"extra"],
      ...["http://192.168.0.4:38262/mcp","http://localhost:38262/mcp","https://127.0.0.1:38262/mcp",
        "http://127.0.0.1:1023/mcp","http://127.0.0.1:65536/mcp",local+"?a=1",local+"/other"]
        .map(url=>["--game-rpc",url])]) {
    const result=await run(args);
    assert.equal(result.status,2);
    assert.match(result.err,/Usage/);
    assert.deepEqual(result.replies,[]);
  }
});

test("stdio forwards exact UTF-8 requests in order and emits only JSON-RPC replies",async t=>{
  const lines=[
    ' {"jsonrpc":"2.0", "id":0, "method":"initialize","params":{"clientInfo":{"name":"夜幕战线"}}} ',
    '{"jsonrpc":"2.0","method":"notifications/initialized"}',
    '{"jsonrpc":"2.0","method":"tools/call","id":"agent","params":{"name":"observe"}}'
  ];
  const {seen,args}=await endpoint(t,(res,{id})=>{
    if(id===undefined)return res.writeHead(202).end();
    res.writeHead(200,{"Content-Type":"application/json"});
    res.end(JSON.stringify({jsonrpc:"2.0",id,result:{text:"已准备"}},null,2));
  });
  const result=await run(args,lines);
  assert.equal(result.status,0,result.err);
  assert.equal(result.err,"");
  assert.deepEqual(result.replies,[0,"agent"].map(id=>({jsonrpc:"2.0",id,result:{text:"已准备"}})));
  assert.deepEqual(seen.map(r=>r.body),lines);
  for(const {method,url,headers,body} of seen) {
    assert.equal(method,"POST");
    assert.equal(url,"/mcp");
    assert.equal(headers["content-type"],"application/json");
    assert.equal(+headers["content-length"],Buffer.byteLength(body));
    assert.equal(headers.accept,"application/json, text/event-stream");
  }
});

test("redirects, malformed responses and HTTP failures stay local and preserve request ids",async t=>{
  const {seen,args}=await endpoint(t,(res,{id})=>{
    if(id===1)return res.writeHead(307,{Location:"/redirected"}).end();
    if(id===2)return res.end("invalid");
    if(id===3)return res.end('{"jsonrpc":"2.0","id":4,"result":{}}');
    if(id===4)return res.end('{"jsonrpc":"2.0","id":4,"error":{"code":-32601,"message":"Unknown tool"}}');
    res.writeHead(503).end();
  });
  const result=await run(args,[undefined,0,1,2,3,4].map(id=>JSON.stringify({jsonrpc:"2.0",id,method:"ping"})));
  assert.equal(result.status,0,result.err);
  assert.deepEqual(result.replies.map(r=>[r.id,r.error.code]),[
    [0,-32000],[1,-32000],[2,-32000],[3,-32000],[4,-32601]
  ]);
  assert.equal(seen.length,6);
  assert.ok(seen.every(r=>r.url==="/mcp"));
});
