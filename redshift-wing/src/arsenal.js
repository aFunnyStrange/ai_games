"use strict";
const frames = [
  {name:"游隼", role:"轻型截击机", armor:3, grazeRadius:17, hull:6, speed:400, gun:"中轴速射针炮", interval:.105},
  {name:"赤鸢", role:"中型制空机", armor:4, grazeRadius:23, hull:8, speed:300, gun:"双翼破片炮", interval:.19},
  {name:"磐岩", role:"重型攻击机", armor:6, grazeRadius:26, hull:10, speed:240, gun:"重型主炮", interval:.43}
];
// Each gun keeps its projectile type and salvo geometry through overdrive.
const guns=[
  {kind:"needle", laneAngle:.062, damage:1, speed:760, offsets:[0], angles:[0],
    boost:{name:"三线聚束",speed:825,thrust:1.12,offsets:[-11,0,11],angles:[.035,0,-.035]}},
  {kind:"fragment", laneAngle:.028, mainInterval:.16, damage:1, speed:555, offsets:[-9,9], angles:[-.055,.055],
    boost:{name:"四路翼炮",speed:695,thrust:1.10,offsets:[-15,-6,6,15],angles:[-.20,-.055,.055,.20]}},
  {kind:"heavy", laneAngle:.012, mainInterval:.36, damage:2, speed:435, offsets:[-13,0,13], angles:[0,0,0],
    boost:{name:"六管重炮",speed:575,thrust:1.08,offsets:[-21,-13,-5,5,13,21],angles:[0,0,0,0,0,0]}}
];
const ammoPods={
  overdrive:{name:"主炮超频",rate:40,power:1,mark:"↑",color:"#ffbb63"},
  spread:{name:"扇射弹仓",rate:15,power:1,mark:"Ⅴ",color:"#a9e686"},
  lance:{name:"贯穿光矛",rate:10,power:2,mark:"Ⅱ",color:"#78ebef"},
  seeker:{name:"追踪导弹",rate:10,power:1,mark:"✦",color:"#d4a5ff"}
};
const elements={
  flame:{name:"烈焰弹芯",mark:"火",color:"#ff7950"},
  frost:{name:"霜冻弹芯",mark:"冰",color:"#70deff"},
  shock:{name:"雷鸣弹芯",mark:"雷",color:"#d399ff"}
};
const coreBonus=20;
function coreMultiplier(element,affinity){
  if(!element)return 1;
  return (1+coreBonus/100)*(1-(affinity?.[element]??0)/100);
}
const bossAmmoResist={overdrive:20,spread:20,lance:25,seeker:60};
// Only the element assignments rotate. Resistance values stay fixed throughout a run.
const bossAffinities=[
  {flame:50,frost:-10,shock:15},
  {flame:15,frost:50,shock:-10},
  {flame:-10,frost:15,shock:50}
];
function bossSignal(){
  // Endless stays at the defeated boss's rank until the next 25-second tick.
  const endless=mission==="endless";
  const group=endless?Math.max(bossKills,Math.floor(level/3)):Math.floor(level/3);
  const rank=endless?(group+1)*3:level+1;
  const affinity=bossAffinities[group%bossAffinities.length];
  const [strong,,weak]=Object.keys(affinity).sort((a,b)=>affinity[b]-affinity[a]);
  return {rank,affinity,strong,weak};
}
function drawBossRadar(c,signal,locked){
  const {rank,affinity,strong,weak}=signal;
  const accent="#81f4d6",angle=time*2.2;
  c.save();c.translate(12,12);
  c.fillStyle="#101b29ed";c.fillRect(0,0,234,54);
  c.fillStyle=accent;c.fillRect(0,0,2,54);
  c.save();c.translate(30,27);
  c.lineWidth=1;c.strokeStyle="#39736d";
  for(const r of [10,20]){
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();
  }
  c.beginPath();c.moveTo(-20,0);c.lineTo(20,0);c.moveTo(0,-20);c.lineTo(0,20);c.stroke();
  c.save();c.rotate(angle);
  c.fillStyle="#6df6c436";c.beginPath();c.moveTo(0,0);c.arc(0,0,20,-1,0);c.fill();
  c.strokeStyle=accent;c.beginPath();c.moveTo(0,0);c.lineTo(20,0);c.stroke();c.restore();
  c.fillStyle=elements[strong].color;c.beginPath();c.arc(9,-9,3,0,Math.PI*2);c.fill();
  c.restore();
  c.textAlign="left";c.font="bold 12px sans-serif";c.fillStyle=accent;
  const count=bossCount(rank);
  const tag=count>1?" ×"+count:canRepair(rank)?" · 修复":"";
  c.fillText((locked?"首领锁定":"首领预警")+"  /  "+(mission==="endless"?"强度 "+rank:"第 "+rank+" 关")+tag,60,20,168);
  c.font="bold 14px sans-serif";c.fillStyle=elements[strong].color;
  c.fillText(elements[strong].mark+"抗 "+affinity[strong]+"%",60,41);
  c.fillStyle=elements[weak].color;
  const gain=Math.round(100*(coreMultiplier(weak,affinity)-1));
  c.fillText("推荐"+elements[weak].mark+" +"+gain+"%",132,41);
  c.restore();
}
function bulletDamage(e,s,damage=s.damage){
  const resistance=e.boss?(bossAmmoResist[s.ammo]??0):0;
  return damage*(1-resistance/100)*coreMultiplier(s.element,e.boss?e.affinity:null);
}
const fullRange=300;
function rangeBonusPercent(speedBonus){return speedBonus*.6;}
function rangeMultiplier(s,e){
  if(!s.speedBonus)return 1;
  const distance=Math.hypot(e.x-s.originX,e.y-s.originY);
  return 1+rangeBonusPercent(s.speedBonus)/100*Math.min(1,distance/fullRange);
}
function impact(e,s){
  if(protectedBoss(e))return;
  const raw=s.damage*rangeMultiplier(s,e);
  const damage=bulletDamage(e,s,raw);
  strike(e,damage);
  if(s.element==="shock"){
    const next=fieldTarget(e,145,new Set([e]));
    if(next){
      strike(next,bulletDamage(next,s,raw*.45));
      if(!e.arcFlash){
        devices.push({kind:"arc",segments:[{from:{x:e.x,y:e.y,depth:4},to:{x:next.x,y:next.y}}],left:.1});
        e.arcFlash=.1;
      }
    }
  }else if(e.hp>0&&s.element==="frost"){
    e.chill=1.5;
  }else if(e.hp>0&&s.element==="flame"){
    // Pool hits into four quarter-second ticks, even during rapid fire.
    e.burn??={delay:.25,ticks:[0,0,0,0]};
    for(let i=0;i<4;i++)e.burn.ticks[i]+=damage*.075;
  }
}
function advanceElements(e,dt){
  if(e.chill)e.chill=Math.max(0,e.chill-dt);
  if(e.arcFlash)e.arcFlash=Math.max(0,e.arcFlash-dt);
  if(!e.burn)return;
  e.burn.delay-=dt;
  while(e.burn&&e.burn.delay<=0&&e.hp>0){
    const tick=e.burn.ticks.shift();
    e.burn.ticks.push(0);
    e.burn.delay+=.25;
    strike(e,tick);
    if(!e.burn.ticks[0])e.burn=null;
  }
}
// Profiles follow the hangar order: Falcon, Kite, Bastion. Angles are radians from forward.
const ammoProfiles={
  spread:[
    {angles:[-.23,0,.23],speed:740},
    {angles:[-.44,-.22,0,.22,.44],speed:620},
    {angles:[-.48,-.32,-.16,0,.16,.32,.48],speed:510}
  ],
  lance:[
    {offsets:[-12,12],angles:[.035,-.035],speed:900},
    {offsets:[-8,8],angles:[0,0],speed:800},
    {angles:[0,0,0],speed:680}
  ],
  seeker:[
    {angles:[-.15,.15],speed:530},
    {angles:[-.36,0,.36],speed:460},
    {angles:[-.55,-.28,0,.28,.55],speed:395}
  ]
};
function equipMagazine(p,kind,duration=9){
  if(p.ammo[kind])p.ammo[kind].time=Math.max(p.ammo[kind].time,duration);
  else p.ammo[kind]={time:duration,fire:0};
}
function weaponName(p,compact=false){
  const active=Object.entries(p.ammo);
  if(!active.length)return frames[p.frame].gun;
  if(compact&&active.length>1)return active.length+" 类弹仓齐射";
  return active.map(([kind,slot])=>ammoPods[kind].name+" "+Math.ceil(slot.time)+"s").join(" · ");
}
function projectile(p, kind, offset, angle, speed, damage,ammo=null,speedBonus=0){
  shots.push({x:p.x+offset,y:p.y-17,vx:Math.sin(angle)*speed,vy:-Math.cos(angle)*speed,
    speed,damage,kind,ammo,speedBonus,originX:p.x+offset,originY:p.y-17,element:p.element,life:2.4,hit:new Set(),
    c:elements[p.element]?.color??(kind==="lance"?"#78ebef":kind==="seeker"?"#d4a5ff":Art.colors[p.i])});
}
function fireWeapon(p,ammo=null){
  const gun=guns[p.frame];
  const special=ammo!==null&&ammo!=="overdrive";
  const salvo=special?ammoProfiles[ammo][p.frame]:ammo?gun.boost:gun;
  const kind=special&&ammo!=="spread"?ammo:gun.kind;
  const speed=salvo.speed*(1+upgrades.speed/100);
  const bonus=ammoPods[ammo];
  const damage=gun.damage+upgrades.power+(bonus?bonus.power+bossKills:0);
  salvo.angles.forEach((angle,i)=>{
    const offset=salvo.offsets?.[i]??(i-(salvo.angles.length-1)/2)*7;
    projectile(p,kind,offset,angle,speed,damage,ammo,upgrades.speed);
  });
  const angleStep=special ? .04 : gun.laneAngle;
  for(let i=0;i<upgrades.lanes;i++){
    const side=i%2===0?-1:1,band=1+Math.floor(i/2);
    projectile(p,kind,side*(15+Math.min(band,8)*2),side*Math.min(angleStep*band,.5),speed,damage,ammo,upgrades.speed);
  }
  const baseInterval=ammo ? frames[p.frame].interval : gun.mainInterval??frames[p.frame].interval;
  let interval=baseInterval/(1+(upgrades.rate+(bonus?bonus.rate+5*bossKills:0))/100);
  if(p.phase>0)interval*=.46;
  if(p.i===0)Sound.effect("fire");
  return interval;
}
function triggerPowerModule(p){
  if(p.frame===0){
    p.phase=2+.2*Math.log2(1+bossKills);p.guard=Math.max(p.guard,p.phase);spark(p.x,p.y,"#99fffa",18);Sound.effect("phase");
  }else if(p.frame===2){
    for(const angle of [-1,-.64,-.28,.28,.64,1])projectile(p,"seeker",0,angle,440,5+bossKills);
    Sound.effect("salvo");
  }else{
    p.guard=Math.max(p.guard,.65);rings.push({x:p.x,y:p.y,color:Art.colors[p.i],life:.55});
    hazards=hazards.filter(b=>!near(p,b,235));enemies.forEach(e=>{if(near(p,e,235))strike(e,8+bossKills);});Sound.effect("pulse");
  }
}
function advanceShot(s,dt){
  if(s.kind==="seeker"){
    let nearest=null, distance=380;
    for(const e of enemies){const d=Math.hypot(e.x-s.x,e.y-s.y);if(e.hp>0&&d<distance){distance=d;nearest=e;}}
    if(nearest){const heading=Math.atan2(s.vy,s.vx),desired=Math.atan2(nearest.y-s.y,nearest.x-s.x);
      const delta=Math.atan2(Math.sin(desired-heading),Math.cos(desired-heading));
      const turn=4.6*(1+(s.speedBonus||0)/100)*dt;
      const angle=heading+clamp(delta,-turn,turn);s.vx=Math.cos(angle)*s.speed;s.vy=Math.sin(angle)*s.speed;}
  }
  const x=s.x,y=s.y;s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;
  const dx=s.x-x,dy=s.y-y,lengthSq=dx*dx+dy*dy;
  let first=null,firstContact=Infinity;
  for(const e of enemies){
    if(e.hp<=0||s.hit.has(e))continue;
    const ex=e.x-x,ey=e.y-y,r=e.r+2;
    const center=(ex*dx+ey*dy)/(lengthSq||1),along=clamp(center,0,1);
    if((ex-along*dx)**2+(ey-along*dy)**2>r*r)continue;
    if(s.kind==="lance"){
      impact(e,s);s.hit.add(e);continue;
    }
    // A fast shot can cross several hitboxes in one frame. Resolve the front one first.
    const closestSq=(ex-center*dx)**2+(ey-center*dy)**2;
    const contact=Math.max(0,center-Math.sqrt(Math.max(0,r*r-closestSq)/(lengthSq||1)));
    if(contact<firstContact){first=e;firstContact=contact;}
  }
  if(first){
    impact(first,s);
    if(s.kind==="fragment"){
      const splash=Math.ceil(s.damage/2)*rangeMultiplier(s,first);
      for(const neighbor of enemies){
        if(neighbor!==first&&neighbor.hp>0&&near(first,neighbor,72+neighbor.r))strike(neighbor,bulletDamage(neighbor,s,splash));
      }
      spark(first.x,first.y,"#ffce85",3);
    }
    return false;
  }
  return s.life>0&&s.y>-36&&s.y<635&&s.x>-24&&s.x<924;
}
function drawShot(c,s){
  c.save();c.translate(s.x,s.y);c.rotate(Math.atan2(s.vx,-s.vy));c.fillStyle=s.c;
  if(s.kind==="seeker"){
    c.fillStyle="#ffa257";c.fillRect(-2,4,4,10);c.fillStyle=s.c;c.beginPath();c.moveTo(0,-9);c.lineTo(5,6);c.lineTo(-5,6);c.fill();
  }else{
    const length=s.kind==="lance"?42:s.kind==="heavy"?16:s.kind==="needle"?19:11,width=s.kind==="heavy"?8:s.kind==="needle"?3:5;
    c.fillRect(-width/2,-length/2,width,length);c.fillStyle="#fff7df";c.fillRect(-1,-length/2,2,length*.78);
  }
  c.restore();
}
function drawPod(c,d,recommended){
  const payload=ammoPods[d.kind]||elements[d.kind]||barragePods[d.kind];c.save();c.translate(d.x,d.y);c.textAlign="center";
  if(payload){
    c.strokeStyle="#ffe3c1";c.beginPath();c.moveTo(-18,-21);c.lineTo(-7,-4);c.moveTo(18,-21);c.lineTo(7,-4);c.stroke();
    c.fillStyle=payload.color;c.beginPath();c.arc(0,-21,18,Math.PI,2*Math.PI);c.fill();
    c.fillStyle="#222735";c.fillRect(-13,-8,26,21);c.strokeStyle=payload.color;c.strokeRect(-13,-8,26,21);
    c.fillStyle=payload.color;c.font="bold 16px sans-serif";c.fillText(payload.mark,0,9);
    const match=d.kind===recommended;
    c.fillStyle=match?"#123832":"#191a28";c.fillRect(-38,16,76,20);
    c.fillStyle=match?"#91ffda":"#fff0d0";c.font="bold 14px sans-serif";
    c.fillText(match?"推荐 · "+payload.mark+"芯":payload.name,0,31,74);
  }else if(d.kind==="core"){
    c.fillStyle="#8cedff";c.beginPath();c.moveTo(0,-15);c.lineTo(13,-9);c.lineTo(10,7);c.lineTo(0,15);c.lineTo(-10,7);c.lineTo(-13,-9);c.closePath();c.fill();
    c.fillStyle="#18394e";c.font="bold 17px sans-serif";c.fillText("ϟ",0,7);
    c.fillRect(-34,18,68,19);c.fillStyle="#bdf7ff";c.font="bold 13px sans-serif";c.fillText("护盾核心",0,32);
  }else{c.fillStyle="#82edbc";c.fillRect(-9,-9,18,18);c.fillStyle="#22443a";c.fillRect(-6,-2,12,4);c.fillRect(-2,-6,4,12);}
  c.restore();
}
