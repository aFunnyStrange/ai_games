"use strict";

// Legacy stdio mode joins a room directly without opening a game window.
const readline = require("node:readline");
const {Player} = require("./player.cjs");
const player=new Player();
const handle=globalThis.NightfrontMcp.endpoint(player);
const input=readline.createInterface({input:process.stdin,crlfDelay:Infinity});
input.on("line",async line=>{
  if(!line.trim())return;
  const response=await handle(line);
  if(response)process.stdout.write(response+"\n");
});
input.on("close",()=>player.clear());
