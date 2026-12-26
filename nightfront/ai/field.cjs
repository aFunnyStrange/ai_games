"use strict";
// PC-only extension. The model scores unit cards as well as formation preferences.
const groups=[
  ["apocalypse","maus","behemoth","tank"],["breaker","lancer","coil","hunter"],
  ["bastion","fighter","flak","rocket"],["carrier","bomber","veil","heli"],
  ["prismTank","cryo","sniper","engineer"],["volley","howitzer","ram","kamikaze"]
];
const ids=groups.flat();
function spawn(base,name,[pace,capacity,wave,reserve,fortify,timing],priorities){
  const card=Object.fromEntries(ids.map((id,i)=>[id,priorities[i]??-2]));
  return {...base,name,format:"nightfront-field-1",policy:{pace,capacity,wave,reserve,fortify,timing,card}};
}
function turn(s,side,clock,m){
  const v=Sim.playerView(s,side),obs=Commander.observe(v,side);
  const y=Commander.infer(m,obs.x);
  const p=m.policy.counter?require('./counter.cjs').adapt(v,side,clock,obs,m.policy):m.policy;
  const {own,air,armor,inf,ready,army,near}=obs;
  const t=v.teams[side],now=v.time;
  const send=a=>!Sim.command(s,side,a);
  const can=id=>!Sim.buyCooldown(v,side,id);
  const mine=own.mine||0,factory=own.factory||0;
  if(t.queue.length<3){
    const target=Math.min(p.capacity,5+Math.floor(now/(p.pace-.45*y[0])));
    const choices=[];
    if(mine<target)choices.push("mine");
    if(factory<Math.floor(mine*.62))choices.push("factory");
    if(mine>=11&&!own.radar&&!(clock.radar>now))choices.push("radar");
    if(now>85 && !(clock.tower>now) && p.fortify && (near||air||army>=12)){
      const list=["sam","scrambler","antitank","sam","prism","rail","flakTower"];
      choices.push(list[(clock.idx||0)%list.length]);
    }
    if(Commander.needsGuard(v,side,obs))choices.push("aegis");
    const scores=[.15,Math.min(.6,armor*.15),Math.min(.85,air*.22),-.35*obs.x[15],Math.min(.5,inf*.16),obs.x[13]*.4];
    const cards=ids.map((id,i)=>{
      const g=Math.floor(i/4);
      return {id,value:p.card[id]+.55*y[g+1]+scores[g]-.16*(own[id]||0)};
    }).sort((a,b)=>b.value-a.value);
    choices.push(...cards.map(c=>c.id));
    for(const id of choices){
      if(!can(id))continue;
      const d=Sim.catalog[id],mobile=!!d.speed;
      if(mobile&&army+(d.slots||1)>Sim.MAX_ARMY)continue;
      const money=t.gold-d.cost;
      if(money<0){
        if(!mobile||p.reserve>0)break;
        continue;
      }
      const tower=!mobile&&!["mine","factory","radar"].includes(id);
      const position=mobile||id==="mine"||id==="factory"?undefined:
        Sim.previewSite(v,side,id,t.buildEdge-(id==="radar"?540:id==="scrambler"?165:85));
      if(position===null||!send({type:"buy",id,position}))continue;
      if(tower){clock.tower=now+p.fortify;clock.idx=(clock.idx||0)+1;}
      if(id==="radar")clock.radar=now+65;
      break;
    }
  }
  if((now>=p.timing || army>=85) && ready>=Math.max(1,p.wave+Math.round(3*y[7])) && !(clock.main>now)){
    send({type:"attack",wave:"main"});clock.main=now+5;
  }
  // Reuse the existing public-view skill and special wave targeting.
  for(const a of Commander.decide(v,side,{...obs,ready:0},y,clock)){
    if(a.type!=="buy")send(a);
  }
}
module.exports={turn,spawn,ids};
