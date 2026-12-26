"use strict";
// Only visible mobile artillery contributes. Memory fades when contact is lost.
function adapt(v,side,clock,obs,p){
  const c=p.counter;
  let seen=0;
  for(const u of v.units){
    const d=Sim.catalog[u.id];
    if(u.side!==side && u.hp>0 && d.speed && d.arc && d.range>=300)seen++;
  }
  const pressure=clock.pressure=Math.max(Math.min(1,seen/3),(clock.pressure||0)-1/c.memory);
  clock.high=Math.max(obs.army,(clock.high||0)-.5);
  const regroup=clock.high-obs.army>=14 && !obs.near;
  if(!pressure && !regroup)return p;
  const card={...p.card};
  for(const [id,boost] of Object.entries(c.focus))card[id]+=pressure*boost;
  return {...p,card,wave:p.wave+(regroup?c.rally:0)};
}
module.exports={adapt};
