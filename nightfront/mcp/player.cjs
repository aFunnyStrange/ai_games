"use strict";

// This side of the connection never creates or advances a simulation. It
// consumes the same already fog-filtered snapshots as the human guest.
const {LanLink,localIP} = require("../pc/link.cjs");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const {Sim,Tactics} = globalThis;
const side = 1;
const local = x => Math.round(Sim.WIDTH-x);
const object = o => o && typeof o==="object" && !Array.isArray(o);
const onMap = x => Number.isInteger(x) && x>=0 && x<=Sim.WIDTH;
const known = (list,id) => typeof id==="string" && Object.hasOwn(list,id);
function check(ok,reason="Invalid arguments") { if(!ok)throw Error(reason); }
function fields(data,...allowed) {
  check(object(data) && Object.keys(data).every(k=>allowed.includes(k)));
}
function catalog(group) {
  const cards=Object.values(Sim.catalog).filter(d=>!group || d.group===group);
  check(cards.length,"Unknown card group");
  return {
    cards:cards.map(d=>({id:d.id,name:d.name,group:d.group,cost:d.cost,
      place:!d.speed && !d.income,...(group?{hp:d.hp,range:d.range,time:d.time,cooldown:d.cooldown,
        speed:d.speed,sight:d.sight,damage:d.damage,reload:d.reload,squad:d.squad,slots:d.slots,description:d.desc,counter:d.counter}:{})})),
    skills:Object.entries(Tactics.skills).map(([id,d])=>({id,name:d.name,cost:d.cost,cooldown:d.cooldown,description:d.desc}))
  };
}

class Player {
  constructor(options) {
    this.options=options;
    this.handles=new Map();
    this.serial=0;
    this.clear();
  }
  clear(reason) {
    this.link?.close();
    this.link=null;
    this.view=null;
    this.lobby=null;
    this.handles.clear();
    this.requested=false;
    this.lastError=null;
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
        check(m.ready[1]===this.requested || m.ready[1]===this.lobby?.[1]);
        this.lobby=m.ready;
      } else if(m.type==="state") {
        check(this.lobby?.every(Boolean) && (this.view || (m.s?.tick===0 && m.s.time===0 && m.s.winner===null)) &&
          Array.isArray(m.s.units) && m.s.units.length<=Sim.MAX_VIEW_UNITS &&
          Array.isArray(m.s.teams?.[side]?.sightBands) && m.s.teams.length===2 && Array.isArray(m.s.economy) &&
          m.s.units.every(u=>known(Sim.catalog,u.id) && Number.isFinite(u.x) && Number.isSafeInteger(u.uid)));
        this.view=m.s;
        // Do not let an identifier track a contact through fog or death.
        const present=new Set(m.s.units.filter(u=>this.visible(u)).map(u=>u.uid));
        for(const uid of this.handles.keys())if(!present.has(uid))this.handles.delete(uid);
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
    if(value!==this.lobby[1]) {
      this.requested=value;
      const confirmed=this.waitFor(m=>m.type==="state" || (m.type==="lobby" && m.ready[1]===value && !m.ready.every(Boolean)));
      this.send({type:"ready",ready:value});
      await confirmed;
    }
    return this.observe();
  }
  // Public IDs are issued on sight, not from the simulator's global counter.
  // Never let gaps in IDs reveal unseen enemy production.
  handle(u) {
    if(!this.handles.has(u.uid))this.handles.set(u.uid,++this.serial);
    return this.handles.get(u.uid);
  }
  visible(u) {
    return u.hp>0 && !u.returning && Sim.visible(this.view,side,u);
  }
  observe(center) {
    check(center===undefined || onMap(center));
    const s=this.view;
    if(!s)return this.lobby?{phase:"lobby",hostReady:this.lobby[0],youReady:this.lobby[1]}:
      {phase:this.link?"connecting":"disconnected"};
    const [enemy,me]=s.teams;
    const score={seconds:Math.floor(s.time),yourHQ:me.hp,enemyHQ:enemy.hp};
    // Sim.visible intentionally reveals the map at match end. Do not expose
    // that map, the end-of-match report or any internal event references.
    if(s.winner!==null)return {phase:"finished",...score,outcome:["loss","win","draw"][s.winner]};
    const front=local(Sim.front(s,side));
    const left=Math.min(Sim.WIDTH-Sim.SCREEN,Math.max(0,(center??front)-Sim.SCREEN/2));
    const right=left+Sim.SCREEN;
    const inside=u=>this.visible(u) && local(u.x)>=left && local(u.x)<=right;
    const units=[];
    for(const u of s.units)if(inside(u)) {
      const own=u.side===side;
      units.push({ref:this.handle(u),own,id:u.id,x:local(u.x),hp:Math.ceil(u.hp),maxHp:u.maxHp,
        ...(u.line?{fixedLine:u.line}:{}),...(u.stacks?{stacks:u.stacks}:{}),
        ...(own && Sim.catalog[u.id].speed?{order:u.retreating?"retreat":u.holding?"reserve":u.guard?"guard":u.moving?"moving":"engaged"}:{})});
    }
    const airborne=[...s.wings,...s.teams.flatMap(t=>t.drop?.units || [])].filter(inside)
      .map(u=>({own:u.side===side,id:u.id,x:local(u.x),hp:Math.ceil(u.hp)}));
    const zone=Sim.strikeZone(s,side);
    const economy=({gold,income,rate,earned})=>({gold:Math.floor(gold),income,rate,earned:Math.floor(earned)});
    const lastError=this.lastError;
    this.lastError=null;
    return {phase:"battle",...score,lastError,front,mapWidth:Sim.WIDTH,screen:[left,right],units,airborne,
      sight:me.sightBands.map(b=>[Math.ceil(b.left),Math.floor(b.right)]),
      sectors:Array.from({length:Sim.SECTORS},(_,i)=>{
        const {kind,owner,line}=Sim.sectorStatus(s,side,i);
        return (owner==null?"":owner===side?"own ":"enemy ")+kind+(line||"");
      }),
      economy:economy(s.economy[side]),enemyEconomy:economy(s.economy[0]),
      army:Sim.armyCount(s,side),armyLimit:Sim.MAX_ARMY,energy:me.energy,
      buildRange:[Sim.BUILD_MIN,Math.floor(me.buildEdge)],skillRange:[local(zone.right),local(zone.left)],
      queue:me.queue.map(q=>({id:q.id,left:Math.ceil(q.left)})),queueLimit:Sim.MAX_QUEUE,
      cooldowns:Object.fromEntries(Object.keys(Sim.catalog).map(id=>[id,Math.ceil(Sim.buyCooldown(s,side,id))]).filter(([,n])=>n>0)),
      skills:Object.fromEntries(Object.keys(Tactics.skills).map(id=>[id,Tactics.reason(s,side,id)||"ready"])),
      raids:Sim.raidReady(s,side).length,charges:Sim.chargeCount(s,side),
      supply:s.supply?{kind:s.supply.kind,x:local(s.supply.x),contested:!!s.supply.contested,
        claimedBy:s.supply.side==null?null:s.supply.side===side?"you":"enemy",
        progress:Math.floor(s.supply.progress*100),secondsLeft:Math.ceil(s.supply.expiresAt-s.time)}:null};
  }
  find(ref,own) {
    check(Number.isSafeInteger(ref) && ref>0);
    const unit=this.view.units.find(u=>this.handles.get(u.uid)===ref && (u.side===side)===own && this.visible(u));
    check(unit,"Unit unavailable or outside current vision");
    return unit;
  }
  order(a) {
    const s=this.view;
    check(s && s.winner===null,"No active PvP frame");
    const {op,id,x}=a;
    if(op==="buy" || op==="skill") {
      fields(a,"op","id","x");
      const buying=op==="buy";
      check(known(buying?Sim.catalog:Tactics.skills,id),"Unknown card or skill");
      const d=Sim.catalog[id];
      const aimed=buying?!d.speed && !d.income:["emp","shield","repair"].includes(id);
      check(aimed?onMap(x):x===undefined,aimed?"Select a position x":"This order takes no position");
      let position=x;
      if(buying && aimed) {
        const snap=Sim.previewSite(s,side,id,x,true);
        if(snap!==null && Math.abs(snap-x)<=18)position=snap;
      }
      const reason=buying?Sim.reason(s,side,id,position):Tactics.reason(s,side,id,position);
      check(!reason,reason);
      return {type:op,id,position};
    }
    if(op==="sell") {
      fields(a,"op","target");
      const u=this.find(a.target,true);
      check(!Sim.catalog[u.id].speed && !u.line,"Only deployed, player-built structures can be sold");
      return {type:"sell",uid:u.uid};
    }
    if(op==="move" || op==="advance" || op==="focus") {
      fields(a,"op","units",...(op==="move"?["x"]:op==="focus"?["target"]:[]));
      check(Array.isArray(a.units) && a.units.length>0 && a.units.length<=Sim.MAX_ARMY,"Select your units");
      const groups=new Map();
      for(const ref of a.units) {
        const u=this.find(ref,true);
        check(Sim.catalog[u.id].speed && !u.raidWait,"Select mobile units");
        groups.set(Sim.unitKey(u),u.uid);
      }
      const ids=[...groups.values()];
      if(op==="move"){check(onMap(x));return {type:"move",ids,position:x};}
      return {type:"attack",ids,target:op==="focus"?this.find(a.target,false).uid:undefined};
    }
    fields(a,"op");
    check(["main","raid","charge","retreat"].includes(op),"Unknown action");
    return op==="main" || op==="raid"?{type:"attack",wave:op}:{type:op};
  }
  act(args) {
    const packet=this.order(args);
    this.send(packet);
    return {sent:true,op:args.op,position:packet.position};
  }
  call(name,args) {
    check(object(args));
    switch(name) {
      case "join": fields(args,"address");return this.join(args.address);
      case "ready": fields(args,"ready");return this.ready(args.ready);
      case "observe": fields(args,"center");return this.observe(args.center);
      case "catalog": fields(args,"group");check(args.group===undefined || typeof args.group==="string");return catalog(args.group);
      case "act": return this.act(args);
      case "leave": fields(args);this.clear();return {phase:"disconnected"};
      default: throw Error("Unknown tool");
    }
  }
}
module.exports={Player};
