"use strict";

// Optional stdio adapter for the MCP endpoint of an already open game.
// No discovery, redirects, remote hosts or game state in this process.
const http=require("node:http");
const readline=require("node:readline");
const port=Number(/^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})\/mcp$/.exec(process.argv[3])?.[1]);
if(process.argv.length!==4 || process.argv[2]!=="--game-rpc" || !(port>=1024 && port<=65535)) {
  console.error("Usage: node mcp/proxy.cjs --game-rpc http://127.0.0.1:38262/mcp");
  process.exit(2);
}

async function post(line,id) {
  const response=await new Promise((resolve,reject)=>{
    const req=http.request({
      hostname:"127.0.0.1",port,path:"/mcp",method:"POST",agent:false,
      signal:AbortSignal.timeout(15000),
      headers:{"Content-Type":"application/json","Content-Length":Buffer.byteLength(line),
        Accept:"application/json, text/event-stream"}
    },resolve);
    req.on("error",reject);
    req.end(line);
  });
  if(id===undefined || response.statusCode!==200) {
    response.resume();
    if(id===undefined && response.statusCode===202)return;
    throw Error("Game MCP returned HTTP "+response.statusCode);
  }
  response.setEncoding("utf8");
  let body="";
  for await(const chunk of response)body+=chunk;
  const reply=JSON.parse(body);
  if(reply?.jsonrpc!=="2.0" || reply.id!==id || !("result" in reply || "error" in reply))
    throw Error("Invalid response from game MCP");
  return reply;
}

const write=msg=>process.stdout.write(JSON.stringify(msg)+"\n");
const fail=(id,code,message)=>write({jsonrpc:"2.0",id,error:{code,message}});
async function run() {
  // Keep initialization, notifications and game orders in client order.
  for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})) {
    if(!line.trim())continue;
    let message;
    try {message=JSON.parse(line);}
    catch {fail(null,-32700,"Parse error");continue;}
    if(message?.jsonrpc!=="2.0" || typeof message.method!=="string") {
      fail(null,-32600,"Invalid Request");
      continue;
    }
    const {id}=message;
    try {
      const reply=await post(line,id);
      if(id!==undefined)write(reply);
    } catch(err) {
      if(id!==undefined)fail(id,-32000,err.message);
    }
  }
}
run().catch(err=>{console.error(err.message);process.exitCode=1;});
