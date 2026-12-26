// Shared by training, local games and the optional LAN inference service.
(() => {
  "use strict";
  const inputs=16, hidden=12, outputs=9;
  const size=(inputs+1)*hidden+(hidden+1)*outputs;
  const vector=(a,n)=>Array.isArray(a) && a.length===n && a.every(x=>Number.isFinite(x)&&Math.abs(x)<=1);
  function validate(m){
    if(m?.format!=="nightfront-1" || typeof m.name!=="string" || !/^[a-zA-Z0-9_.-]{1,32}$/.test(m.name||"") ||
       !Array.isArray(m.weights) || m.weights.length!==size ||
       !m.weights.every(x=>Number.isFinite(x)&&Math.abs(x)<=8))throw Error("Invalid Nightfront model");
    return m;
  }
  function infer(model,x){
    if(!vector(x,inputs))throw Error("Invalid observation");
    let k=0;
    function layer(v,n){
      return Array.from({length:n},()=>{
        let z=model.weights[k++];
        for(const value of v)z+=value*model.weights[k++];
        return Math.tanh(z);
      });
    }
    return layer(layer(x,hidden),outputs);
  }
  // The feature boundary is a player's filtered view, even in self-play.
  function observe(v,side){
    const t=v.teams[side], enemy=v.teams[1-side], own={}, seen=new Set();
    let armor=0,inf=0,air=0,guns=0,near=0,ready=0,aa=0;
    for(const u of v.units){
      const d=Sim.catalog[u.id];
      if(u.hp<=0 || u.returning || u.motherUid)continue;
      const key=Sim.unitKey(u);
      if(seen.has(key))continue;
      seen.add(key);
      if(u.side===side){
        own[u.id]=(own[u.id]||0)+(u.stacks||1);
        if(d.speed && !d.flyby && !d.suicide && (u.guard||u.holding))ready++;
      }else{
        if(u.y)air++;
        else if(d.kind==="inf")inf++;
        else if(d.speed)armor++;
        else if(d.damage)guns++;
        if(d.airOnly || d.air>=1)aa++;
        if((side?Sim.WIDTH-u.x:u.x)<t.buildEdge+450)near++;
      }
    }
    for(const q of t.queue)own[q.id]=(own[q.id]||0)+1;
    const army=Sim.armyCount(v,side);
    const x=[v.time/900,t.gold/1400,t.income/210,t.energy/100,army/120,ready/20,
      (t.line-1)/3,(enemy.line-1)/3,t.hp/t.maxHp,enemy.hp/enemy.maxHp,armor/6,inf/6,
      air/6,guns/6,near/6,aa/6].map(n=>Math.max(0,Math.min(1,n)));
    return {x,own,ready,near,air,armor,inf,army};
  }
  const forces=[
    ["apocalypse","maus","behemoth","tank"],
    ["breaker","coil","hunter","lancer"],
    ["bastion","fighter","flak","rocket"],
    ["carrier","bomber","veil","heli"],
    ["prismTank","cryo","sniper","engineer","heavy"],
    ["volley","howitzer","ram","kamikaze"]
  ];
  // Network outputs adjust expansion, six formation preferences, wave size
  // and offensive vs protective skill use. The executor only issues legal orders.
  function needsGuard(v,side,obs){
    const {own}=obs;
    return !own.aegis && v.teams[side].gold>=Sim.catalog.aegis.cost+300 &&
      (own.maus||0)+(own.tank||0)+(own.apocalypse||0)+(own.behemoth||0)>=2 &&
      v.units.filter(u=>u.side!==side && u.hp>0 && Sim.catalog[u.id].arc).length>=2;
  }
  function decide(v,side,obs,y,clock){
    if(!vector(y,outputs))throw Error("Invalid decision");
    const {own,ready,near,air,armor,inf,army}=obs;
    const team=v.teams[side], now=v.time, actions=[];
    if(team.queue.length<2){
      const mine=own.mine||0, factory=own.factory||0;
      const target=Math.min(28+Math.round(y[0]*6),4+Math.floor(now/(6.5-y[0]*2)));
      const sites=[];
      if(!near || army>7 || team.gold>=600){
        if(mine<target)sites.push("mine");
        if(factory<Math.floor(mine*.62))sites.push("factory");
      }
      if(mine>=7 && !own.radar)sites.push("radar");
      if(near && !(clock.tower>now))sites.push(air?"sam":armor?"antitank":"prism");
      if(needsGuard(v,side,obs))sites.push("aegis");
      const priorities=forces.map((group,i)=>{
        const have=group.reduce((n,id)=>n+(own[id]||0),0);
        const need=[.55,armor*.24,air*.42,.25-obs.x[15],inf*.28,obs.x[13]][i];
        return {group,weight:y[i+1]+need-have*.14};
      }).sort((a,b)=>b.weight-a.weight);
      const candidates=sites.concat(priorities.flatMap(p=>p.group));
      for(const id of candidates){
        if(Sim.buyCooldown(v,side,id))continue;
        const d=Sim.catalog[id];
        if(d.speed && army+(d.slots||1)>Sim.MAX_ARMY)continue;
        if(team.gold<d.cost && !near)break;
        const tower=!d.speed && !!d.damage;
        const position=tower?Sim.previewSite(v,side,id,team.buildEdge-100):undefined;
        if(position===null || Sim.reason(v,side,id,position))continue;
        actions.push({type:"buy",id,position});
        if(tower)clock.tower=now+12;
        break;
      }
    }
    if(ready>=Math.max(3,Math.round(9+y[7]*6)+(near?4:0)) && !(clock.wave>now)){
      actions.push({type:"attack",wave:"main"});
      clock.wave=now+9;
    }
    if(!(clock.raid>now) && (air || near || army>10)){
      actions.push({type:"attack",wave:"raid"});
      clock.raid=now+5;
    }
    if(!(clock.charge>now) && (near || army>15)){
      actions.push({type:"charge"});clock.charge=now+12;
    }
    if(!(clock.cast>now)){
      const response=Tactics.artilleryOrder(v,side);
      if(response){actions.push(response);clock.cast=now+3;return actions;}
    }
    if(!(clock.cast>now) && (near || air || inf || armor || obs.x[13])){
      for(const id of y[8]>0?["emp","strike","haste","drop","shield","repair"]:["shield","repair","emp","haste","drop"]){
        if(Tactics.reason(v,side,id))continue;
        let position;
        if(["shield","repair","emp"].includes(id)){
          const area=Tactics.plan(v,side,id);
          if(!area.restored || area.position===undefined)continue;
          position=area.position;
        }
        actions.push({type:"skill",id,position});clock.cast=now+3;
        break;
      }
    }
    return actions;
  }
  function turn(s,side,clock,predict){
    const view=Sim.playerView(s,side),obs=observe(view,side);
    const scores=predict(obs.x);
    if(!scores)return;
    for(const action of decide(view,side,obs,scores,clock))Sim.command(s,side,action);
  }
  globalThis.Commander={needsGuard,validate,infer,observe,decide,turn,inputs,hidden,outputs,size,vector};
})();
