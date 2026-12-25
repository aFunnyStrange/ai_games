"use strict";
const fs=require("node:fs");
const path=require("node:path");
const {createHash}=require("node:crypto");
const {execFile}=require("node:child_process");
const run=require("node:util").promisify(execFile);
const api="https://api.github.com/repos/aFunnyStrange/ai_games/releases/";
const version=/^\d{1,6}\.\d{1,6}\.\d{1,6}$/;
const index="app/src/main/assets/index.html";
const rank=v=>v.split(".").reduce((n,i)=>n*1000000n+BigInt(i),0n);
const installed=root=>fs.readFileSync(path.join(root,index),"utf8").match(/id="buildVersion">v([\d.]+)</)[1];
const packaged=root=>fs.existsSync(path.join(root,"Nightfront-PC.html")) && fs.existsSync(path.join(root,"pc/node.exe"));

// Never replace running files. Only fully verified directories become boot candidates.
function current(base){
  let best=base;
  if(!packaged(base))return best;
  for(const entry of fs.readdirSync(base,{withFileTypes:true})){
    if(!entry.isDirectory() || !entry.name.startsWith("nightfront-v"))continue;
    const v=entry.name.slice("nightfront-v".length);
    const dir=path.join(base,entry.name);
    if(version.test(v) && rank(v)>rank(installed(best)) && packaged(dir) &&
        fs.existsSync(path.join(dir,"pc/server.cjs")) && fs.existsSync(path.join(dir,index)) && installed(dir)===v)best=dir;
  }
  return best;
}

async function request(url,signal){
  for(let i=0;i<5;i++){
    const u=new URL(url);
    if(u.protocol!=="https:" || u.port || !["api.github.com","github.com","release-assets.githubusercontent.com","objects.githubusercontent.com"].includes(u.hostname))
      throw Error("redirect");
    const response=await fetch(u,{signal,redirect:"manual",headers:{Accept:i===0 && url===api+"tags/games"?"application/json":"application/octet-stream"}});
    if(response.status===200)return response;
    await response.body?.cancel();
    if(![301,302,303,307,308].includes(response.status))throw Error("HTTP "+response.status);
    url=new URL(response.headers.get("location"),u).href;
  }
  throw Error("redirect limit");
}

async function extract(zip,dir){
  const windows=process.platform==="win32";
  const cmd=windows?path.join(process.env.SystemRoot,"System32","tar.exe"):"unzip";
  const opts={windowsHide:true,timeout:60000};
  const {stdout}=await run(cmd,windows?["-tf",zip]:["-Z1",zip],opts);
  for(const file of stdout.trim().split(/\r?\n/)){
    if(!file.startsWith("Nightfront-PC/") || /[\\:]/.test(file) || file.split("/").some(p=>!p || p==="." || p===".."))
      throw Error("invalid path");
  }
  await run(cmd,windows?["-xf",zip,"-C",dir]:["-q",zip,"-d",dir],opts);
}

async function stage(base,root,v,signal,emit,get=request){
  if(!packaged(root) || !version.test(v) || rank(v)<=rank(installed(root)))throw Error("version");
  const target=path.join(base,"nightfront-v"+v);
  if(current(base)===target)return emit("staged");
  const release=await (await get(api+"tags/games",signal)).json();
  const name="nightfront_pc_v"+v+".zip";
  const asset=release.assets.find(a=>a.name===name);
  if(release.tag_name!=="games" || !asset || !/^sha256:[0-9a-f]{64}$/.test(asset.digest) ||
      !Number.isSafeInteger(asset.id) || !Number.isSafeInteger(asset.size) || asset.size<1 || asset.size>200*1024*1024)
    throw Error("metadata");
  const temp=fs.mkdtempSync(path.join(base,".download-"));
  try{
    const zip=path.join(temp,"update.zip");
    const direct="https://github.com/aFunnyStrange/ai_games/releases/download/games/"+name;
    const response=await get(api+"assets/"+asset.id,signal).catch(()=>get(direct,signal));
    const hash=createHash("sha256");
    const file=await fs.promises.open(zip,"wx");
    let bytes=0,last=0;
    try{
      for await(const chunk of response.body){
        signal.throwIfAborted();
        bytes+=chunk.length;
        if(bytes>asset.size)throw Error("size");
        hash.update(chunk);
        await file.writeFile(chunk);
        if(Date.now()-last>150 || bytes===asset.size){
          last=Date.now();
          emit("download",bytes,asset.size);
        }
      }
    }finally{await file.close();}
    signal.throwIfAborted();
    emit("verify",bytes,asset.size);
    if(bytes!==asset.size || "sha256:"+hash.digest("hex")!==asset.digest)return emit("invalid");
    await extract(zip,temp);
    const next=path.join(temp,"Nightfront-PC");
    if(!packaged(next) || installed(next)!==v || !fs.existsSync(path.join(next,"pc/server.cjs")))return emit("invalid");
    signal.throwIfAborted();
    fs.renameSync(next,target);
    emit("staged");
  }finally{
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:3});
  }
}

function handler(base,root){
  let busy=false;
  return async(req,res)=>{
    if(busy || !packaged(root)){res.writeHead(409);res.end();return;}
    busy=true;
    const job=new AbortController();
    const timer=setTimeout(()=>job.abort(),300000);
    res.on("close",()=>job.abort());
    res.writeHead(200,{"Content-Type":"application/x-ndjson"});
    const emit=(...event)=>res.write(JSON.stringify(event)+"\n");
    try{
      await stage(base,root,req.headers["x-nightfront-update"],job.signal,emit);
    }catch(error){
      if(!res.destroyed)console.warn("[NF] update failed",error.name);
      emit("failed");
    }finally{
      clearTimeout(timer);
      busy=false;
      res.end();
    }
  };
}
module.exports={current,stage,handler};
