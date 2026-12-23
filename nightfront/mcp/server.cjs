"use strict";

// Legacy stdio mode joins a room directly without opening a game window.
const readline = require("node:readline");
const {Player} = require("./player.cjs");
const fs=require("node:fs");
const path=require("node:path");
const reports=path.join(require("node:os").homedir(),".nightfront","reports");
const player=new Player({
  saveReport(record){
    fs.mkdirSync(reports,{recursive:true});
    const file=path.join(reports,"guest-"+record.date+"-"+process.pid+".json");
    fs.writeFileSync(file,JSON.stringify(record),{flag:"wx",mode:0o600});
  }
});
const handle=globalThis.NightfrontMcp.endpoint(player);
const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
input.on("line",async line=>{
  if(!line.trim())return;
  const response=await handle(line);
  if(response)process.stdout.write(response+"\n");
});
input.on("close",()=>player.clear());
