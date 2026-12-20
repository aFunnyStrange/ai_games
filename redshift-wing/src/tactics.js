"use strict";
// Each sector has separate limits for aircraft density and enemy fire.
const sectors = [
  {wave:3.3, speed:85, cap:10, volley:.62, beams:1},
  {wave:2.35, speed:116, cap:14, volley:.45, beams:1},
  {wave:1.85, speed:149, cap:18, volley:.34, beams:2}
];
let volleyDelay=0;
function flyEnemy(e,dt) {
  const speed=pressure.speed;
  e.age+=dt;
  if(e.boss){
    e.x=e.wing?e.base+Math.sin(e.age*.85+e.wingIndex*2)*(450/e.wing.members.length-100):450+Math.sin(e.age*.72)*315;
    e.y=Math.min(bossStationY,e.y+65*dt);
  }else if(e.flight==="escort"&&e.leader.hp>0){
    const x=e.leader.x+e.offset,y=e.leader.y+e.depth;
    e.x+=clamp(x-e.x,-270*dt,270*dt);
    e.y+=clamp(y-e.y,-185*dt,185*dt);
    e.base=e.x;
  }else{
    const sweep=e.flight==="sweep",span=sweep?122:e.heavy?22:36;
    e.x=clamp(e.base+Math.sin(e.age*(sweep?1.6:1)+e.phase)*span,28,872);
    e.y=Math.min(e.stationY,e.y+speed*dt);
  }
}
function clearToFire(e,target){
  if(e.boss)return !near(e,target,100);
  if(volleyDelay>0 || near(e,target,100) || enemies.some(other=>other.hp>0&&other.sustained))return false;
  const pattern=e.pattern[e.volley%e.pattern.length];
  if(pattern==="dive"&&(e.y<60||target.y<e.y+100))return false;
  if((pattern==="dive"||pattern==="feint")&&hazards.length+8>14+Math.min(Math.floor(difficulty),8)*3+players.length*2)return false;
  if(pattern==="laser" && enemies.filter(other=>other.hp>0&&other.beam).length>=pressure.beams)return false;
  return hazards.length<14+Math.min(Math.floor(difficulty),8)*3+players.length*2;
}
function triggerSupportModule(p,dx,dy){
  if(p.frame===0){
    const len=Math.hypot(dx,dy);
    p.dashX=len?dx/len:0;p.dashY=len?dy/len:-1;
    p.dash=.18;p.guard=Math.max(p.guard,.35+.1*Math.log2(1+bossKills));Sound.effect("phase");
  }else if(p.frame===1){
    for(const ally of players)if(ally.hp&&near(p,ally,180)){
      repairArmor(ally,1+bossKills);
      spark(ally.x,ally.y,"#91f5b9",14);
    }
    rings.push({x:p.x,y:p.y,color:"#91f5b9",life:.55,radius:180});Sound.effect("heal");
  }else{
    for(const angle of [-.09,0,.09])projectile(p,"lance",0,angle,700,7+bossKills);
    Sound.effect("beam");
  }
}
function friendlyContact(){
  if(!$("collisions").checked)return;
  for(let i=0;i<players.length;i++)for(let j=i+1;j<players.length;j++){
    const a=players[i],b=players[j];
    if(!a.hp||!b.hp||!near(a,b,24)){a.contacts.delete(j);continue;}
    if(!a.contacts.has(j)){a.contacts.add(j);hit(a);hit(b);}
  }
}
