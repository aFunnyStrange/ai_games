"use strict";
const missileCone = 18 * Math.PI / 180;
const angleDifference = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

const gridHalfHeight=40;
let gridPair=null,gridPending=false;
function linkGridPair(left,right){
  gridPair={left,right,charge:0,speed:95+10*level};
  for(const e of [left,right]){
    e.flight="relay";e.pattern=["aim"];e.fire=2;
    e.hp=e.max=Math.ceil(enemyMaxHp(false,true)*.85);
  }
  right.x=clamp(left.x+144,165,875);left.x=right.x-144;
  right.y=left.y;
}
function gridIntact(){
  return gridPair&&[gridPair.left,gridPair.right].every(e=>e.hp>0&&!e.combo?.dive);
}
function advanceGridPair(dt){
  if(!gridIntact()){gridPair=null;return;}
  const g=gridPair,left=g.left,right=g.right;
  const x=(left.x+right.x)/2,y=left.y;
  const pilot=players.filter(p=>p.hp).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y))[0];
  if(!pilot)return;
  const dx=clamp(pilot.x,96,804)-x,dy=pilot.y-y;
  const step=Math.min(1,g.speed*dt/(Math.hypot(dx,dy)||1));
  left.x+=dx*step;right.x+=dx*step;left.y+=dy*step;right.y=left.y;
  for(const e of [left,right]){e.base=e.x;e.stationY=e.y;}
  if(left.y>=0)g.charge+=dt;
}
function energizedGrid(){
  return gridIntact()&&gridPair.charge>=2;
}
function drawGridPair(c){
  if(!gridIntact())return;
  const {left,right}=gridPair,live=energizedGrid();
  const top=left.y-gridHalfHeight,width=right.x-left.x,height=gridHalfHeight*2;
  c.save();
  c.strokeStyle=live?"#75ecff":"#ffcc80";
  c.fillStyle=live?"#10aadc33":"#ffc46018";
  c.fillRect(left.x,top,width,height);
  c.lineWidth=2;
  if(!live)c.setLineDash([7,5]);
  c.strokeRect(left.x,top,width,height);
  c.setLineDash([]);
  c.save();
  c.beginPath();c.rect(left.x,top,width,height);c.clip();
  c.globalAlpha=live?.65+.15*Math.sin(time*12):.26;
  c.lineWidth=1.5;c.beginPath();
  for(let x=left.x-height;x<right.x;x+=24){
    c.moveTo(x,top);c.lineTo(x+height,top+height);
    c.moveTo(x,top+height);c.lineTo(x+height,top);
  }
  c.stroke();c.restore();
  if(!live){
    c.fillStyle="#ffdf96";c.font="bold 13px sans-serif";c.textAlign="center";
    c.fillText("电网 "+Math.ceil((2-gridPair.charge)*10)/10+"s",left.x+width/2,top+height-7);
  }
  for(const e of [left,right]){c.beginPath();c.arc(e.x,e.y,9,0,Math.PI*2);c.stroke();}
  c.restore();
}
const defenseDepth=160,defenseHalfWidth=60;
function inBossFront(boss,p){
  const forward=p.y-boss.y;
  return p.hp>0&&forward>=0&&forward<=defenseDepth&&Math.abs(p.x-boss.x)<=defenseHalfWidth;
}
function advancePointDefense(boss,dt){
  for(const p of players){
    if(!inBossFront(boss,p)){
      boss.pointDefense.delete(p);continue;
    }
    const remaining=(boss.pointDefense.get(p)??1)-dt;
    if(remaining>1e-8){boss.pointDefense.set(p,remaining);continue;}
    hit(p,p.maxHp/4,.3,true);
    boss.pointDefense.set(p,1+remaining);
    spark(p.x,p.y,"#ff5e96",12);
  }
}
function drawPointDefense(c,boss){
  const locked=boss.pointDefense.size>0,x=boss.x-defenseHalfWidth;
  c.save();c.strokeStyle=locked?"#ff5893":"#e486a7";c.fillStyle=locked?"#ef367522":"#ef367509";
  c.fillRect(x,boss.y,2*defenseHalfWidth,defenseDepth);
  c.setLineDash([6,6]);c.strokeRect(x,boss.y,2*defenseHalfWidth,defenseDepth);c.setLineDash([]);
  c.font="bold 12px sans-serif";c.textAlign="center";c.fillStyle="#ffc1dd";
  c.fillText("近防区 · 25%/秒",boss.x,boss.y+defenseDepth-5);
  for(const [p,remaining] of boss.pointDefense){
    c.beginPath();c.moveTo(boss.x,boss.y);c.lineTo(p.x,p.y);c.stroke();
    c.fillText("锁定 "+remaining.toFixed(1)+"s",p.x,p.y-27);
  }
  c.restore();
}
function tempoFan(e,angle,offsets,speed,kind){
  for(const offset of offsets){
    hazards.push({boss:e.boss,kind,x:e.x,y:e.y+e.r*.6,vx:speed*Math.cos(angle+offset),vy:speed*Math.sin(angle+offset)});
  }
}

function beginCombo(e,target,pattern){
  const dive=pattern==="dive";
  const direction=Math.atan2(target.y-e.y,target.x-e.x);
  const angle=direction;
  const delay=dive?1.1:e.longFeint?1.05:.67;
  e.combo={dive,angle,age:0,delay,fired:false,remaining:Math.hypot(target.x-e.x,target.y-e.y)};
  tempoFan(e,angle,[-.48,0,.48],91,"slow");
  Sound.effect("lock");
}

function advanceCombo(e,dt){
  const c=e.combo,previous=c.age;
  c.age+=dt;
  if(c.age<c.delay)return;
  if(c.dive){
    const speed=350+Math.min(difficulty,5)*15;
    const travel=Math.min(c.remaining,(c.age-Math.max(previous,c.delay))*speed);
    c.remaining-=travel;
    e.x+=Math.cos(c.angle)*travel;e.y+=Math.sin(c.angle)*travel;
    if(c.remaining<=0||players.some(p=>p.hp&&near(e,p,e.r+hitRadius(p)))){
      const radius=e.heavy?84:60;
      rings.push({x:e.x,y:e.y,radius,color:"#ff784a",life:.55});
      spark(e.x,e.y,"#ff9862",20);Sound.effect("burst");
      for(const p of players)if(p.hp&&near(e,p,radius))incomingHit(p);
      e.hp=0;return;
    }
  }
  if(!c.fired&&c.age>=c.delay+(c.dive?.15:0)){
    c.fired=true;
    // If a pilot intercepts the muzzle, the ram itself remains the threat.
    if(!players.some(p=>p.hp&&near(p,e,70))){
      const offsets=c.dive?[-.64,-.32,0,.32,.64]:[-.14,0,.14];
      tempoFan(e,c.angle,offsets,c.dive?272:305,"dart");
      Sound.effect("salvo");
    }
    if(!c.dive)e.combo=null;
  }
}

function drawCombo(c,e){
  const combo=e.combo;
  c.save();c.translate(e.x,e.y);c.rotate(combo.angle);
  if(combo.age<combo.delay){
    const reach=combo.dive?combo.remaining:115;
    c.strokeStyle="#ffb77e";c.lineWidth=2;c.setLineDash([6,6]);
    c.beginPath();c.moveTo(18,0);c.lineTo(reach,0);c.stroke();c.setLineDash([]);
    if(combo.dive){c.beginPath();c.arc(reach,0,e.heavy?84:60,0,Math.PI*2);c.stroke();}
    const tip=22+(reach-22)*combo.age/combo.delay;
    c.beginPath();c.moveTo(tip-8,-6);c.lineTo(tip,0);c.lineTo(tip-8,6);c.stroke();
  }else if(combo.dive){
    c.fillStyle="#ffa252ad";c.beginPath();c.moveTo(-12,-6);c.lineTo(-54,0);c.lineTo(-12,6);c.fill();
  }
  c.restore();
}

const sustainedPatterns={
  missileBurst:{name:"追踪连发",windup:1,duration:2,interval:.48,rounds:4,recovery:.8},
  stream:{name:"定向连射",windup:.65,duration:2.4,interval:.24,rounds:10,recovery:1.6},
  rake:{name:"双路扫射",windup:.9,duration:3.2,interval:.4,rounds:8,recovery:2},
  chevron:{name:"三叠锋矢",windup:1.15,duration:3,interval:.15,rounds:20,recovery:.55},
  spiral:{name:"旋臂星轮",windup:1.2,duration:3.6,interval:.12,rounds:30,recovery:.55},
  gate:{name:"交错闸门",windup:1.3,duration:3.6,interval:.18,rounds:20,recovery:.6}
};
// Endless bosses arrive every third rank. Rank 18 still uses the lighter patterns.
function earlyBossPattern(){
  return mission==="endless"?level<18:level<7;
}
const openingPatterns={
  chevron:{...sustainedPatterns.chevron,rounds:10,interval:.3,recovery:1.1},
  spiral:{...sustainedPatterns.spiral,rounds:15,interval:.24,recovery:1.1},
  gate:{...sustainedPatterns.gate,rounds:10,interval:.36,recovery:1.1},
  missileBurst:{...sustainedPatterns.missileBurst,rounds:3,interval:.65,recovery:1.2}
};
// Use the same muzzle positions and directions for the preview and live shots.
function sustainedShots(e,b,round){
  const shots=[],y=e.y+e.r*.6;
  const early=b.early;
  function add(x,originY,angle,speed){
    const echo=e.boss&&!early&&b.kind!=="missileBurst"&&round%3===1&&(shots.length+Math.floor(round/3))%3===0;
    shots.push({boss:e.boss,power:wingPower(e),echo,x,y:originY,vx:speed*Math.cos(angle),vy:speed*Math.sin(angle),kind:e.boss?"bossOrb":"dart"});
  }
  if(b.kind==="missileBurst"){
    const target=b.target.hp?b.target:players.find(p=>p.hp);
    if(!target)return shots;
    const aim=Math.atan2(target.y-y,target.x-e.x);
    for(const offset of early?[-.62,-.2,.2,.62]:[-.84,-.6,-.36,-.12,.12,.36,.6,.84]){
      const heading=aim+offset+(round%2?.055:-.055);
      add(e.x,y,heading,210);
      Object.assign(shots[shots.length-1],{kind:"missile",initial:heading,heading,target,tracking:true});
    }
  }else if(b.kind==="chevron"){
    const half=early?2:5;
    for(let lane=-half;lane<=half;lane++){
      const side=lane*24,back=Math.abs(lane)*10;
      add(e.x-Math.sin(b.angle)*side-Math.cos(b.angle)*back,y+Math.cos(b.angle)*side-Math.sin(b.angle)*back,b.angle+lane*(early?.18:.105)+.09*Math.sin(round*.32),152+18*(round%3));
    }
  }else if(b.kind==="spiral"){
    const arms=early?6:12;
    for(let arm=0;arm<arms;arm++)add(e.x,y,b.angle+arm*2*Math.PI/arms+round*.075,148);
  }else if(b.kind==="gate"){
    const gap=Math.round(3*Math.sin(round*.21));
    const half=early?6:7;
    for(let lane=-half;lane<=half;lane++)if(Math.abs(lane-gap)>(early?2:1))add(e.x+lane*28,y,Math.PI/2-lane*.065,172);
  }else{
    const angle=sustainedAngle(b,round*b.spec.interval);
    for(const offset of b.kind==="rake"?[-.14,.14]:[0])add(e.x,y,angle+offset,b.kind==="rake"?182:235);
  }
  return shots;
}
function sustainedAngle(b,t){
  return b.angle+(b.kind==="rake"?.65*Math.sin(t/b.spec.duration*Math.PI*2):0);
}
function advanceSustained(e,dt){
  const b=e.sustained,spec=b.spec;
  b.age+=dt;
  const t=b.age-spec.windup;
  while(b.fired<spec.rounds&&t+1e-8>=b.fired*spec.interval){
    hazards.push(...sustainedShots(e,b,b.fired));
    b.fired++;
  }
  if(t+1e-8>=spec.duration){
    e.sustained=null;e.cooling=true;e.fire=spec.recovery;
  }
}
function drawSustained(c,e){
  const b=e.sustained,active=b&&b.age>=b.spec.windup;
  c.save();
  if(b){
    c.strokeStyle=active?"#ff844e":"#ffcd89";c.lineWidth=2;c.setLineDash(active?[]:[6,4]);
    for(const shot of sustainedShots(e,b,Math.min(b.fired,b.spec.rounds-1))){
      c.beginPath();c.moveTo(shot.x,shot.y);c.lineTo(shot.x+.48*shot.vx,shot.y+.48*shot.vy);c.stroke();
    }
  }
  const remaining=b?(active?b.spec.duration+b.spec.windup-b.age:b.spec.windup-b.age):e.fire;
  const label=b?b.spec.name:"冷却";
  const y=Math.max(19,e.y-e.r-7);
  c.fillStyle="#231c2c";c.fillRect(e.x-47,y-15,94,18);
  c.fillStyle=b?"#ffcf8d":"#99dfcf";c.textAlign="center";c.font="bold 12px sans-serif";
  c.fillText(label+" "+Math.max(0,remaining).toFixed(1)+"s",e.x,y-1);
  c.restore();
}

function advanceMineCurtain(e,dt){
  e.mineDelay-=dt;
  if(e.mineDelay>0)return;
  if(e.mineRound===0){
    const pilot=players.find(p=>p.hp);
    if(!pilot)return;
    e.mineTop=clamp(pilot.y-80,120,365);
    e.gap=clamp(Math.floor(pilot.x/60),3,10);
    e.gapStep=e.gap<7?1:-1;
    alertCrew("首领布雷 · 沿缺口移动");
    Sound.effect("lock");
  }
  const early=earlyBossPattern();
  const gap=e.gap+e.gapStep*e.mineRound;
  for(let lane=0;lane<15;lane++){
    if(Math.abs(lane-gap-.5)<(early?2:1))continue;
    const endX=30+lane*60,endY=e.mineTop+e.mineRound*48;
    hazards.push({kind:"hostileMine",boss:true,power:wingPower(e),x:e.x,y:e.y+30,age:0,radius:33,
      startX:e.x,startY:e.y+30,endX,endY});
  }
  e.mineRound=(e.mineRound+1)%(early?2:4);
  e.mineDelay=e.mineRound?(early?.65:.36):e.hp<=e.max/2?7:11;
}
function layHostileMine(e,target){
  hazards.push({kind:"hostileMine",x:target.x,y:target.y,age:0,radius:e.boss?70:58,boss:e.boss});
  Sound.effect("lock");
}
// Keep regular enemy telegraphs independent of the boss pattern change.
function laserTiming(boss){
  const encounter=mission==="endless"?Math.floor(level/3):level;
  const relief=boss?Number(earlyBossPattern()):Math.max(0,1-encounter/5);
  return {
    warning:1+.5*relief,
    pulsePeriod:.5+.36*relief,
    spinTime:2.4+.8*relief,
    arc:1.3-.34*relief,
    damage:boss?1-.25*relief:1
  };
}
function enemyVolley(e, target) {
  const originY = e.y + e.r * .6;
  const angle = Math.atan2(target.y - originY, target.x - e.x);
  const pattern = e.pattern[e.volley++ % e.pattern.length];
  if(sustainedPatterns[pattern]){
    const early=e.boss&&earlyBossPattern();
    const spec=(early&&openingPatterns[pattern])||sustainedPatterns[pattern];
    e.sustained={kind:pattern,spec,early,age:0,fired:0,angle,target};
    Sound.effect("lock");return;
  }
  if(pattern==="dive"||pattern==="feint"){beginCombo(e,target,pattern);return;}
  if(pattern==="minefield"){
    layHostileMine(e,target);return;
  }
  if (["laser","pulseLaser","spinLaser"].includes(pattern)) {
    const sweep=pattern==="spinLaser"?(e.volley%2?1:-1):0;
    const early=e.boss&&earlyBossPattern();
    const timing=laserTiming(e.boss);
    const start=angle-sweep*timing.arc/2;
    e.beam = {kind:pattern,x:e.x,y:originY,sweep,timing,early,rays:[],age:0,active:false};
    const b=e.beam;
    if(e.boss&&pattern==="pulseLaser"){
      // Parallel rails anchored to the initial target. Alternate gaps between pulses.
      const pitch=early?144:82;
      for(let x=target.x%pitch-pitch;x<942;x+=pitch)b.rays.push({base:x,x,y:0,dx:0,dy:1});
    }else{
      const half=!e.boss?0:early?(sweep?1:2):(sweep?2:5);
      for(let i=-half;i<=half;i++){
        const angle=start+i*(sweep?.38:early?.32:.19);
        b.rays.push({x:e.x,y:originY,start:angle,dx:Math.cos(angle),dy:Math.sin(angle)});
      }
    }
    Sound.effect("lock");
    return;
  }
  if (pattern === "missile") {
    hazards.push({boss:e.boss,kind:"missile", x:e.x, y:originY, target, initial:angle, heading:angle, tracking:true});
    return;
  }
  if(pattern==="wheel"||pattern==="cross"){
    const count=pattern==="wheel"?8:4;
    const rotation=pattern==="wheel"?e.volley*.25:Math.PI/4;
    for(let i=0;i<count;i++){
      const a=rotation+i*2*Math.PI/count;
      hazards.push({boss:e.boss,kind:"round",x:e.x,y:originY,vx:125*Math.cos(a),vy:125*Math.sin(a)});
    }
    return;
  }
  const offsets = pattern === "fan" ? (e.boss ? [-.64,-.32,0,.32,.64] : [-.22,0,.22]) : [0];
  for (const offset of offsets) {
    hazards.push({boss:e.boss,kind:"round", x:e.x, y:originY, vx:145*Math.cos(angle+offset), vy:145*Math.sin(angle+offset)});
  }
}

function advanceBeam(e, dt) {
  const b = e.beam;
  b.age+=dt;
  const {warning,pulsePeriod,spinTime,arc,damage}=b.timing;
  const t=b.age-warning;
  if(t<0)return;
  const duration=b.kind==="spinLaser"?spinTime:b.kind==="pulseLaser"?(b.early?2:3)*pulsePeriod+.26:.35;
  if(t>=duration){e.beam=null;return;}
  const active=b.kind!=="pulseLaser"||t%pulsePeriod<.26;
  if(active&&!b.active)Sound.effect("beam");
  b.active=active;
  for(const ray of b.rays){
    if(b.sweep){
      const angle=ray.start+b.sweep*arc*t/duration;
      ray.dx=Math.cos(angle);ray.dy=Math.sin(angle);
    }else if(ray.base!==undefined){
      const beat=Math.floor(t/pulsePeriod)+(active?0:1);
      ray.x=ray.base+(beat%2)*41;
    }
  }
  if(!active)return;
  for(const p of players){
    const hit=b.rays.some(ray=>{
      const dx=p.x-ray.x,dy=p.y-ray.y;
      return dx*ray.dx+dy*ray.dy>=0&&Math.abs(dx*ray.dy-dy*ray.dx)<=6.5+hitRadius(p);
    });
    if(hit)incomingHit(p,e.boss,damage*wingPower(e));
  }
}

const grazeWindow=3;
function awardGraze(p){
  const chain=p.grazeChain??={count:0,points:0,saved:0};
  chain.left=grazeWindow;
  chain.count++;
  p.bestGraze=Math.max(p.bestGraze,chain.count);
  // Tenths keep every score integral, including at fractional multipliers.
  chain.tenths=Math.min(50,10+chain.count-1);
  const points=chain.tenths*(level+1);
  const cap=barragePods[signatureKinds[p.frame]].cooldown*.3;
  const saved=Math.min(.1,p.signatureCd,Math.max(0,cap-p.grazeUsed));
  p.signatureCd-=saved;p.grazeUsed+=saved;p.grazeSaved+=saved;
  p.grazes++;p.grazeScore+=points;score+=points;
  chain.points+=points;chain.saved+=saved;
}
// Sweep relative motion so a bullet crossing the core between frames cannot earn a graze.
function checkPass(b,p,startX,startY,radius){
  const x=startX-(p.prevX??p.x),y=startY-(p.prevY??p.y);
  const endX=b.x-p.x,endY=b.y-p.y;
  const dx=endX-x,dy=endY-y;
  const t=clamp(-(x*dx+y*dy)/(dx*dx+dy*dy||1),0,1);
  const distanceSq=(x+t*dx)**2+(y+t*dy)**2;
  if(distanceSq<(radius+hitRadius(p))**2)return true;
  const seat=1<<p.i;
  if(b.grazed&seat)return false;
  const outer=radius+frames[p.frame].grazeRadius;
  if(distanceSq>=outer*outer)return false;
  // Wait until the round leaves the wing. Protected passes cannot be cashed in later.
  if(p.guard>0||p.invincible>0)b.grazed|=seat;
  else if(endX*endX+endY*endY>=outer*outer){
    b.grazed|=seat;
    awardGraze(p);
  }
  return false;
}
function advanceHostile(b, dt) {
  if(b.kind==="hostileMine"){
    b.age+=dt;
    if(b.endX!==undefined){
      const travel=Math.min(1,b.age/.7);
      b.x=b.startX+(b.endX-b.startX)*travel;b.y=b.startY+(b.endY-b.startY)*travel;
    }
    if(b.age<1.5)return true;
    for(const p of players)if(p.hp&&near(p,b,b.radius))incomingHit(p,b.boss,b.power);
    rings.push({x:b.x,y:b.y,radius:b.radius,color:"#baff35",life:.55});
    if(b.endX===undefined)Sound.effect("burst");return false;
  }
  if (b.kind === "missile") {
    const desired = Math.atan2(b.target.y-b.y, b.target.x-b.x);
    if (!b.target.hp || Math.abs(angleDifference(desired-b.initial)) > missileCone) b.tracking = false;
    if (b.tracking) {
      const delta = angleDifference(desired-b.heading);
      b.heading += clamp(delta, -.48*dt, .48*dt);
    }
    b.vx = 210*Math.cos(b.heading);
    b.vy = 210*Math.sin(b.heading);
  }
  const startX=b.x,startY=b.y;
  b.x += b.vx*dt;
  b.y += b.vy*dt;
  const projectileRadius=b.kind==="bossOrb"?2:7;
  const p=players.find(p=>p.hp&&checkPass(b,p,startX,startY,projectileRadius));
  if(p){
    if(b.echo)hitEcho(p);
    else incomingHit(p,b.boss,b.power);
  }
  return !p && b.y<615 && b.y>-30 && b.x>-10 && b.x<910;
}

function drawBeam(c,b) {
  const charging = !b.active;
  c.save();
  c.strokeStyle = charging ? "#ff9283" : "#ff4b55";
  c.lineWidth = charging ? 2 : 13;
  if (charging) c.setLineDash([10,6]);
  c.beginPath();
  for(const ray of b.rays){
    c.moveTo(ray.x,ray.y);c.lineTo(ray.x+ray.dx*1120,ray.y+ray.dy*1120);
  }
  c.stroke();
  if (charging) {
    c.fillStyle="#32192c";c.fillRect(b.x-40,b.y-31,80,20);
    c.font="bold 13px sans-serif";c.textAlign="center";c.fillStyle="#ffb6a7";
    const name=b.kind==="spinLaser"?(b.sweep>0?"旋扫 ↻":"旋扫 ↺"):b.kind==="pulseLaser"?"脉冲阵":b.rays.length>1?"扇形阵":"锁定";
    const {warning,pulsePeriod}=b.timing;
    const remaining=b.age<warning?warning-b.age:pulsePeriod-(b.age-warning)%pulsePeriod;
    c.fillText(name+" "+remaining.toFixed(1),b.x,b.y-16);
  } else {
    c.strokeStyle="#fff1d9";c.lineWidth=5;c.stroke();
  }
  c.restore();
}

function drawHostile(c,b) {
  if(b.kind==="hostileMine"){
    c.save();c.strokeStyle="#c6ff44";c.fillStyle="#39520e";c.lineWidth=2;c.setLineDash([6,4]);
    c.beginPath();c.arc(b.endX??b.x,b.endY??b.y,b.radius,0,Math.PI*2);c.stroke();c.setLineDash([]);
    c.beginPath();c.arc(b.endX??b.x,b.endY??b.y,b.radius*(1-b.age/1.5),0,Math.PI*2);c.stroke();
    c.translate(b.x,b.y);c.rotate(Math.PI/4);c.fillRect(-7,-7,14,14);c.strokeRect(-7,-7,14,14);
    c.restore();return;
  }
  if(b.echo){
    c.save();c.translate(b.x,b.y);c.rotate(Math.PI/4);
    c.fillStyle="#311648";c.fillRect(-5,-5,10,10);
    c.strokeStyle="#ffdd55";c.lineWidth=2;c.strokeRect(-5,-5,10,10);
    c.fillStyle="#fff6cb";c.fillRect(-2,-2,4,4);
    c.restore();return;
  }
  if(b.kind==="bossOrb"){
    c.fillStyle="#d84d91";c.beginPath();c.arc(b.x,b.y,5,0,Math.PI*2);c.fill();
    c.fillStyle="#fff0fa";c.fillRect(b.x-2,b.y-2,4,4);return;
  }
  if(b.kind==="dart"){
    c.save();c.translate(b.x,b.y);c.rotate(Math.atan2(b.vy,b.vx));c.fillStyle="#ff744f";
    c.beginPath();c.moveTo(8,0);c.lineTo(-9,-4);c.lineTo(-6,0);c.lineTo(-9,4);c.fill();c.restore();return;
  }
  if(b.kind==="slow"){
    c.fillStyle="#94364f";c.strokeStyle="#ffd397";c.beginPath();c.arc(b.x,b.y,6,0,Math.PI*2);c.fill();c.stroke();return;
  }
  if (b.kind === "missile") {
    c.save();c.translate(b.x,b.y);c.rotate(b.heading);
    c.fillStyle="#f47742";c.beginPath();c.moveTo(-4,-3);c.lineTo(-20,0);c.lineTo(-4,3);c.fill();
    c.fillStyle=b.tracking?"#ff8393":"#c4b4b1";c.beginPath();c.moveTo(10,0);c.lineTo(-7,-6);c.lineTo(-4,0);c.lineTo(-7,6);c.fill();c.restore();
  } else {
    c.fillStyle="#be344b";c.beginPath();c.arc(b.x,b.y,6,0,Math.PI*2);c.fill();
    c.fillStyle="#ffe9a8";c.fillRect(b.x-2.5,b.y-2.5,5,5);
  }
}
