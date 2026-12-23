"use strict";

// Both seats use the same fog, player-relative coordinates and command checks.
const {LanLink,localIP} = require("../pc/link.cjs");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
require("../app/src/main/assets/mcp.js");
const {Sim,NightfrontMcp}=globalThis;
const known=(list,id)=>typeof id==="string" && Object.hasOwn(list,id);
function check(ok,reason="Invalid room data") { if(!ok)throw Error(reason); }

// Optional direct LAN guest, for clients without a running game UI.
class Player extends NightfrontMcp.Seat {
  constructor(options) {
    super();
    this.options=options;
    this.clear();
  }
  leave(){
    this.clear();
    return {phase:"disconnected"};
  }
  clear(reason) {
    this.link?.close();
    this.link=null;
    this.reset();
    this.requested=false;
    this.pending?.reject(Error(reason || "Left the room"));
  }
  // A wait is only for joining the room or changing readiness. Gameplay
  // commands use the normal guest connection without per-order receipts.
  waitFor(matches,ms=4000) {
    check(!this.pending,"Wait for the previous request");
    return new Promise((resolve,reject)=>{
      const finish=(fn,value)=>{clearTimeout(timer);this.pending=null;fn(value);};
      const timer=setTimeout(()=>this.clear("Room timed out. Check the connection and game version."),ms);
      this.pending={matches,resolve:v=>finish(resolve,v),reject:e=>finish(reject,e)};
    });
  }
  send(packet) { this.link.send(Buffer.from(JSON.stringify(packet))); }
  receive(type,data) {
    if(type==="connected")return this.send({type:"player",kind:"mcp"});
    if(type==="closed" || type==="error")return this.clear(data);
    if(type!=="message")return;
    try {
      const m=JSON.parse(data);
      if(m.type==="lobby") {
        check(!this.view && Array.isArray(m.ready) && m.ready.length===2 && m.ready.every(b=>typeof b==="boolean"));
        check(m.ready[this.side]===this.requested || m.ready[this.side]===this.lobby?.[this.side]);
        check([undefined,0,1,"relay","swap","escort","pursuit"].includes(m.attacker) && (!this.lobby || this.attacker===m.attacker));
        this.attacker=m.attacker;
        this.lobby=m.ready;
      } else if(m.type==="state") {
        check(m.s && Sim.matchesScenario(m.s,this.attacker) && m.s.winner===Sim.outcome(m.s) && this.lobby?.every(Boolean) && (this.view || (m.s?.tick===0 && m.s.time===0 && m.s.winner===null)) &&
          Array.isArray(m.s.units) && m.s.units.length<=Sim.MAX_VIEW_UNITS &&
          Array.isArray(m.s.teams?.[this.side]?.sightBands) && m.s.teams.length===2 && Array.isArray(m.s.economy) &&
          m.s.units.every(u=>known(Sim.catalog,u.id) && Number.isFinite(u.x) && Number.isSafeInteger(u.uid)));
        const ended=this.view?.winner===null && [0,1,2].includes(m.s.winner);
        this.setView(m.s);
        if(ended && m.s.report && this.options?.saveReport){
          try {
            const {normalize}=require("../app/src/main/assets/review.js");
            this.options.saveReport(normalize({...m.s.report,side:1,outcome:m.s.winner,
              duration:Sim.elapsed(m.s),difficulty:-1,date:Date.now(),mcp:true}));
          } catch { console.error("Unable to save Nightfront report"); }
        }
      } else if(m.type==="error" && this.view) {
        this.lastError=String(m.error).slice(0,80);
      } else return;
      if(this.pending?.matches(m))this.pending.resolve(m);
    } catch { this.clear("Invalid room message"); }
  }
  async join(address) {
    check(localIP(address),"Use the room's private IPv4 address");
    check(!this.link,"Leave the current room first");
    const link=this.link=new LanLink((type,data)=>{
      if(this.link===link)this.receive(type,data);
    },this.options);
    const connected=this.waitFor(m=>m.type==="lobby",7000);
    link.join(address);
    await connected;
    return this.observe();
  }
  async ready(value) {
    check(this.lobby && !this.view && !this.pending && typeof value==="boolean","Ready is only available in the lobby");
    if(value!==this.lobby[this.side]) {
      this.requested=value;
      const confirmed=this.waitFor(m=>m.type==="state" || (m.type==="lobby" && m.ready[this.side]===value && !m.ready.every(Boolean)));
      this.send({type:"ready",ready:value});
      await confirmed;
    }
    return this.observe();
  }
}
module.exports={Player};
