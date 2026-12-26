"use strict";
const http=require("node:http"),fs=require("node:fs"),os=require("node:os");
require("../app/src/main/assets/commander.js");
const {Commander}=globalThis;
function createServer(model){
  Commander.validate(model);
  return http.createServer({requestTimeout:5000,headersTimeout:4000},(req,res)=>{
    const origin=req.headers.origin;
    if(origin && origin!=="null" && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)){
      res.writeHead(403).end();return;
    }
    const reply=(status,data)=>{
      const body=JSON.stringify(data);
      res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store","Content-Length":Buffer.byteLength(body),
        "Access-Control-Allow-Origin":origin||"null","Access-Control-Allow-Methods":"POST, OPTIONS",
        "Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Private-Network":"true"}).end(body);
    };
    if(req.url!=="/v1/policy")return reply(404,{});
    if(req.method==="OPTIONS")return reply(200,{});
    if(req.method!=="POST")return reply(405,{});
    const length=Number(req.headers["content-length"]);
    if(!Number.isInteger(length)||length>1024||length<2)return reply(413,{});
    let text="";
    req.setEncoding("utf8");
    req.on("data",part=>text+=part);
    req.on("end",()=>{
      try{
        const {x}=JSON.parse(text);
        const scores=Commander.infer(model,x);
        reply(200,{format:model.format,name:model.name,scores});
      }catch{reply(400,{error:"Expected 16 normalized features"});}
    });
  });
}
if(require.main===module){
  const file=process.argv[2];
  if(!file){require("../app/src/main/assets/scout.js");}
  const model=file?JSON.parse(fs.readFileSync(file,"utf8")):globalThis.ScoutModel;
  const server=createServer(model);
  server.listen(8765,"0.0.0.0",()=>{
    console.log("Nightfront",model.name,"· TCP 8765 · Ctrl+C to stop");
    for(const net of Object.values(os.networkInterfaces()).flat())
      if(net.family==="IPv4")console.log(net.address);
  });
}
module.exports={createServer};
