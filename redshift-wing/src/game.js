"use strict";
const $=id=>document.getElementById(id);
const canvas=$("field"), ctx=canvas.getContext("2d");
const stages=["落日峡谷","紫电山脊","黎明空港"], keys=new Set(), padSlots=[], padHeld=new Map();
let mode="menu",keyboardCount=1,players=[],enemies=[],shots=[],hazards=[],drops=[],sparks=[],rings=[];
let stage=0,score=0,elapsed=0,spawnIn=0,wave=0,bossSent=false,beatIn=0,time=0,notice="",noticeTime=0;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const near=(a,b,r)=>Math.hypot(a.x-b.x,a.y-b.y)<r;
const scoreText=()=>String(score).padStart(6,"0");
const keyboardMaps=[
  ["KeyA","KeyD","KeyW","KeyS","KeyH","ShiftLeft","KeyG"],
  ["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Comma","ShiftRight","Period"]
];
const focusSpeed=.4;
function hitRadius(p){return p.frame===0?3:5;}
const selectedFrames=[1,0,2,1];
let supplyIn=0,level=0,pressure=sectors[0],mission="campaign",escorts=0;
let ammoBag=[],lootBag=[],difficulty=0;
function isLateEndless(){return mission==="endless"&&level>=20;}
function dropAmmo(x,y){
  if(!ammoBag.length){
    ammoBag=["overdrive","spread","lance","overdrive","spread","lance","flame","frost","shock"];
    if(!isLateEndless())ammoBag.push("seeker");
  }
  const [kind]=ammoBag.splice(Math.floor(Math.random()*ammoBag.length),1);
  drops.push({kind,x,y,base:x,age:0});
  supplyIn=75+Math.random()*15;
}
const commanders=["隘口守卫","风暴巡洋舰","黎明堡垒"];
const challengeStages=10;
let battleSeconds=0,sectorKills=0,bossArrival=null;
const challengeRecords={runs:0,wins:0,fastest:0};
try{Object.assign(challengeRecords,JSON.parse(localStorage.getItem("redshift.challenge10.records")));}catch{}
function scoreKey(mode){return mode==="campaign"?"redshift.challenge10.score":"redshift.v2.endless";}
function clockText(seconds){
  const tenths=Math.floor(seconds*10);
  return Math.floor(tenths/600)+":"+String(Math.floor(tenths/10)%60).padStart(2,"0")+"."+tenths%10;
}
const best={campaign:0,endless:0};
for(const key of Object.keys(best)){
  try{best[key]=Number(localStorage.getItem(scoreKey(key)))||0;}catch{}
}
function recordScore(){
  if(score<=best[mission])return;
  best[mission]=score;
  try{localStorage.setItem(scoreKey(mission),String(score));}catch{}
  $("best").textContent="最佳 "+String(score).padStart(6,"0");
}
// Ease in the opening ranks, reaching the full endless curve at rank 27.
function endlessGrowth(index){
  const progress=Math.min(index/26,1);
  return .45+.55*progress*progress*(3-2*progress);
}
function prepareLevel(index){
  level=index;stage=index%stages.length;
  if(isLateEndless())ammoBag=ammoBag.filter(kind=>kind!=="seeker");
  difficulty=mission==="endless"?2*Math.log1p(index)*endlessGrowth(index):index;
  if(mission==="endless"){
    const intensity=difficulty/(difficulty+5);
    pressure={wave:3.3-2.55*intensity,speed:85+180*intensity,cap:10+Math.floor(20*intensity),
      volley:.62-.46*intensity,beams:index<3?1:2};
  }else if(index<3)pressure=sectors[index];
  else pressure={wave:1.85-.12*(index-2),speed:149+12*(index-2),cap:18+2*(index-2),
    volley:.34-.022*(index-2),beams:index>=6?3:2};
  gridPair=null;gridPending=mission==="campaign";
  elapsed=0;sectorKills=0;bossArrival=null;spawnIn=1;bossSent=false;escorts=0;
  showStage();
}
// Extra pressure begins after rank 25 and grows smoothly without a cap.
function latePressure(){
  return mission==="endless"?Math.log1p(Math.max(0,level-24)/8):0;
}
function incomingHit(p,boss=false,scale=1){
  let base=1+level+Math.floor(level/8),bossGuard=.75;
  if(mission==="endless"){
    if(isLateEndless()){
      base=1+Math.floor(difficulty/3+5*latePressure());
    }else{
      // Join the normal 2-damage curve at rank 21 without a jump at rank 11.
      const progress=level/20;
      base=.6+1.4*progress*progress;
      bossGuard+=.4*(1-progress);
    }
  }
  hit(p,(boss?2*base:base)*scale,boss?bossGuard:1.6);
}
function soloCrew(){return keyboardCount===1&&padSlots.length===0;}
function roster(){
  const menu=mode==="menu";
  const cards=menu?Array.from({length:keyboardCount+padSlots.length},(_,i)=>({frame:selectedFrames[i]})):players;
  $("crew").innerHTML=cards.map((p,i)=>{
    const f=frames[p.frame],tint=Art.colors[i];
    const skillKey=soloCrew()?"H、逗号或手柄 Y":i<keyboardCount?["H",","][i]:"Y";
    const focusKey=soloCrew()?"Shift / G / 句号 / LB":i<keyboardCount?["左 Shift / G","右 Shift / 句号"][i]:"LB";
    const focusHint="<br>按住 "+focusKey+" 精移 · 判定半径 "+hitRadius(p)+"px";
    const signature=barragePods[signatureKinds[p.frame]];
    const seekerStatus=!menu&&isLateEndless()?'<br>追踪联动'+(p.seekerCd>0?' 冷却 '+Math.ceil(p.seekerCd)+' 秒':' 就绪'):'';
    const grazeInfo=menu?"":"<br>擦弹 "+p.grazes+" 次 · 最高 "+p.bestGraze+" 连 · 加分 "+p.grazeScore+" · 技能缩短 "+p.grazeSaved.toFixed(1)+" 秒";
    const element=elements[p.element];
    const chip=element?'<span style="color:'+element.color+'">'+element.name+' +'+coreBonus+'% · </span>':'';
    const heading='<b><span>P'+(i+1)+'</span>'+f.name+' · '+f.role+'</b>';
    const choices=frames.map((airframe,j)=>'<option value="'+j+'" '+(p.frame===j?'selected':'')+'>'+airframe.name+' · '+airframe.role+'</option>').join("");
    const info=menu?'<canvas class="preview" width="100" height="78" aria-hidden="true"></canvas><select aria-label="P'+(i+1)+' 战机" data-seat="'+i+'">'+choices+'</select><p>生命 '+f.hull+'　装甲 '+f.armor+'（减伤 '+armorReductionPercent(f.armor)+'%）　航速 '+f.speed+'　'+f.gun+([' · 小判定穿弹',' · 命中溅射邻机',''][p.frame])+'<br>超频：'+guns[p.frame].boost.name+' · '+guns[p.frame].offsets.length+' → '+guns[p.frame].boost.offsets.length+' 发<br>'+skillKey+'　'+signature.name+' · 冷却 '+signature.cooldown+' 秒'+focusHint+'</p>':
      '<p class="health">生命 '+p.hp+' / '+p.maxHp+'　装甲 '+p.armor+' / '+armorCapacity(p)+'（减伤 '+armorReductionPercent(p.armor)+'%）'+shieldLabel(p)+'</p><meter min="0" max="'+p.maxHp+'" value="'+p.hp+'"></meter><p>'+(p.hp?chip+weaponName(p)+'<br>'+skillKey+'　'+signature.name+(p.signatureCd>0?' '+Math.ceil(p.signatureCd)+' 秒':' 就绪')+focusHint+seekerStatus :'失联 · 等待队友救援')+grazeInfo+'</p>';
    return '<div class="pilot" style="--tint:'+tint+'">'+heading+info+'</div>';
  }).join("");
  if(menu)document.querySelectorAll(".preview").forEach((el,i)=>Art.craft(el.getContext("2d"),50,38,1.05,.48,Art.colors[i],0,selectedFrames[i]));
  $("padinfo").textContent=mode==="menu"?(padSlots.length?"已加入 "+padSlots.length+" 个手柄 · B 退出":"手柄 A 添加队友 · 最多四人"):(soloCrew()?"可随时切换键盘或手柄":"靠近失联队友一秒，即可救援");
}
$("crew").addEventListener("change",e=>{
  if(mode==="menu"&&e.target.matches("select[data-seat]")){selectedFrames[Number(e.target.dataset.seat)]=Number(e.target.value);roster();}
});
function showStage(){
  $("stage").textContent=(mission==="endless"?"无尽 · 强度 ":"挑战 · 第 ")+(level+1)+(mission==="endless"?"":" / 10 关")+"　/　"+stages[stage];
  $("best").textContent="最佳 "+String(best[mission]).padStart(6,"0");
  document.querySelectorAll(".stop").forEach((el,i)=>el.classList.toggle("active",stage===i));
}
function alertCrew(msg){notice=msg;noticeTime=2.4;}
function setup(){
  mode="menu";resetUpgrades();score=0;prepareLevel(0);$("mission").disabled=false;keys.clear();$("cover").hidden=false;$("result").hidden=true;
  $("channel").textContent="STANDBY";$("launch").textContent="▶　开始出击";$("launch").disabled=false;
  document.querySelectorAll("[data-mode]").forEach(b=>b.disabled=false);
  $("score").textContent="SCORE　000000";showStage();roster();
}
function start(){
  Sound.wake();mode="play";keys.clear();stage=0;score=0;battleSeconds=0;elapsed=0;spawnIn=1;wave=0;beatIn=0;bossSent=false;volleyDelay=0;
  enemies=[];shots=[];hazards=[];drops=[];sparks=[];rings=[];
  resetUpgrades();resetBarrages();prepareLevel(0);$("mission").disabled=true;ammoBag=[];lootBag=[];supplyIn=50+Math.random()*10;
  const count=keyboardCount+padSlots.length;
  players=Array.from({length:count},(_,i)=>({i,x:900*(i+1)/(count+1),y:470,frame:selectedFrames[i],hp:frames[selectedFrames[i]].hull,maxHp:frames[selectedFrames[i]].hull,armor:frames[selectedFrames[i]].armor,phase:0,regen:0,shield:false,shieldBank:0,invincible:0,dash:0,contacts:new Set(),fire:.15,guard:2,rescue:0,echoHeals:[],pendingWeapons:[],element:null,ammo:{},signatureCd:0,seekerCd:0,emitter:null,barrageHeld:false,focused:false,grazes:0,grazeScore:0,grazeSaved:0,grazeUsed:0,grazeChain:null,bestGraze:0}));
  $("cover").hidden=true;$("result").hidden=true;$("launch").textContent="Ⅱ　暂停飞行";$("launch").disabled=false;
  document.querySelectorAll("[data-mode]").forEach(b=>b.disabled=true);
  $("channel").textContent="LIVE";showStage();roster();alertCrew("进入落日峡谷");
}
function overlay(state,title,desc){
  mode=state;keys.clear();$("result").hidden=false;$("resultTitle").textContent=title;$("resultInfo").textContent=desc;
  $("resultTag").textContent={paused:"HOLD POSITION",win:"MISSION COMPLETE",lost:"SIGNAL LOST"}[state];
  $("channel").textContent=$("resultTag").textContent;$("resume").textContent=state==="paused"?"继续飞行":"再次出击";$("launch").disabled=true;roster();
}
function pause(){if(mode==="play")overlay("paused","飞行暂停","编队已待命，可随时继续。");else if(mode==="paused")resume();}
function resume(){if(mode!=="paused"){start();return;}mode="play";$("result").hidden=true;$("channel").textContent="LIVE";$("launch").disabled=false;keys.clear();}
function finish(win){
  let details=(mission==="endless"?"无尽强度 ":"挑战关卡 ")+(level+1)+"　·　得分 "+scoreText()+"　·　最高分 "+best[mission];
  details+="　·　擦弹 "+players.reduce((sum,p)=>sum+p.grazes,0)+" 次（+"+players.reduce((sum,p)=>sum+p.grazeScore,0)+" 分）　·　最高连擦 "+Math.max(...players.map(p=>p.bestGraze));
  if(mission==="campaign"){
    challengeRecords.runs++;
    if(win){
      challengeRecords.wins++;
      if(!challengeRecords.fastest||battleSeconds<challengeRecords.fastest)challengeRecords.fastest=battleSeconds;
    }
    try{localStorage.setItem("redshift.challenge10.records",JSON.stringify(challengeRecords));}catch{}
    details+="　·　作战用时 "+clockText(battleSeconds);
    if(challengeRecords.fastest)details+="　·　最快通关 "+clockText(challengeRecords.fastest);
    details+="　·　本机通关 "+challengeRecords.wins+"/"+challengeRecords.runs+" 局";
  }
  overlay(win?"win":"lost",win?"十关挑战完成":"编队失联",details);
}
function spark(x,y,color,n){for(let i=0;i<n;i++){const angle=Math.random()*Math.PI*2,speed=30+Math.random()*160;
  sparks.push({x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,color,life:.16+Math.random()*.45});}}
function strike(e,damage){
  if(e.hp<=0||protectedBoss(e))return;
  const dealt=e.wing&&wingAura(e,"guard")?damage*.85:damage;
  e.hp-=dealt;
  if(e.heal?.left>0){
    e.heal.required-=dealt;
    if(e.heal.required<=1e-8||e.hp<=0){
      e.heal.left=0;
      if(e.hp>0)alertCrew("修复中断");
    }
  }
  spark(e.x,e.y,"#ffd79a",2);
  if(e.hp>0)return;
  spark(e.x,e.y,"#ff9862",e.boss?65:18);Sound.effect("burst");
  if(e.wing&&e.defeated)return;
  if(e.wing)e.defeated=true;
  sectorKills++;
  const killValue=(e.boss?2000:e.heavy?300:100)*(1+level);
  score+=mission==="campaign"&&e.combo?.dive?killValue/4:killValue;recordScore();
  const x=clamp(e.x,45,855),y=clamp(e.y,12,485);
  if(e.boss)return;
  if(e.heavy){
    if(!lootBag.length)lootBag=["ammo","ammo","core","field","field"];
    const [loot]=lootBag.splice(Math.floor(Math.random()*lootBag.length),1);
    if(loot==="ammo")dropAmmo(x,y);
    else if(loot==="field")dropBarrage(x,y);
    else drops.push({x,y,kind:"core"});
  }else if(Math.random()<.02)drops.push({x,y,kind:"repair"});
}
function gamepads(){try{return Array.from(navigator.getGamepads?.()||[]);}catch{return [];}}
function pollPads(){
  const pads=gamepads();
  if(mode==="menu"){
    for(let i=padSlots.length-1;i>=0;i--)if(!pads[padSlots[i]]){padSlots.splice(i,1);roster();}
  }
  pads.forEach((pad,index)=>{if(!pad){padHeld.delete(index);return;}
    const cycle=pad.buttons[5]?.pressed;
    const a=pad.buttons[0]?.pressed,b=pad.buttons[1]?.pressed,startKey=pad.buttons[9]?.pressed,old=padHeld.get(index)||{};
    const left=pad.buttons[14]?.pressed,right=pad.buttons[15]?.pressed;
    if(mode==="reward"&&(soloCrew()||padSlots.includes(index))){
      if(left&&!old.left)cycleUpgrade(-1);
      if(right&&!old.right)cycleUpgrade(1);
      if(a&&!old.a){const choice=Array.from($("rewardChoices").children).indexOf(document.activeElement);selectUpgrade(Math.max(0,choice));}
    }else if(mode==="menu"){
      if(a&&!old.a&&!padSlots.includes(index)&&keyboardCount+padSlots.length<4){padSlots.push(index);Sound.wake();roster();}
      if(b&&!old.b&&padSlots.includes(index)){padSlots.splice(padSlots.indexOf(index),1);roster();}
      const canCommand=soloCrew()||padSlots.includes(index);
      if(cycle&&!old.cycle&&canCommand){
        const seat=soloCrew()?0:keyboardCount+padSlots.indexOf(index);
        selectedFrames[seat]=(selectedFrames[seat]+1)%frames.length;roster();
      }
      if(startKey&&!old.startKey&&canCommand)start();
    }else if((soloCrew()||padSlots.includes(index))&&startKey&&!old.startKey&&(mode==="play"||mode==="paused"))pause();
    padHeld.set(index,{a,b,startKey,cycle,left,right});
  });return pads;
}
function keyboardInput(maps){
  const down=action=>maps.some(map=>keys.has(map[action]));
  return [Number(down(1))-Number(down(0)),Number(down(3))-Number(down(2)),down(4),down(5)||down(6)];
}
function padInput(pad){
  if(!pad)return [0,0,false,false];
  const axis=i=>Math.abs(pad.axes[i]||0)>.18?pad.axes[i]:0;
  const pressed=i=>Boolean(pad.buttons[i]?.pressed);
  return [clamp(axis(0)+Number(pressed(15))-Number(pressed(14)),-1,1),
    clamp(axis(1)+Number(pressed(13))-Number(pressed(12)),-1,1),pressed(3),pressed(4)];
}
function controls(p,pads){
  if(!soloCrew()){
    if(p.i<keyboardCount)return keyboardInput([keyboardMaps[p.i]]);
    return padInput(pads[padSlots[p.i-keyboardCount]]);
  }
  const input=keyboardInput(keyboardMaps);
  for(const pad of pads){
    if(!pad)continue;
    const [x,y,skill,focus]=padInput(pad);
    if(Math.abs(x)>Math.abs(input[0]))input[0]=x;
    if(Math.abs(y)>Math.abs(input[1]))input[1]=y;
    input[2] ||= skill;
    input[3] ||= focus;
  }
  return input;
}
function movePlayer(p,dt,pads){
  if(!p.hp)return;
  if(p.grazeChain){
    p.grazeChain.left-=dt;
    if(p.grazeChain.left < -1e-8)p.grazeChain=null;
  }
  p.invincible=p.invincible>dt+1e-8?p.invincible-dt:0;
  advanceEchoHeals(p,dt);
  const [dx,dy,skill,focus]=controls(p,pads);
  p.focused=focus;
  const len=Math.max(1,Math.hypot(dx,dy));
  if(p.armor<armorCapacity(p)){
    p.regen+=dt;
    if(p.regen>=7){p.armor++;p.regen=0;spark(p.x,p.y,"#96e7b9",8);roster();}
  }else p.regen=0;
  if(p.dash>0){
    const travel=620*Math.min(p.dash,dt);p.dash-=dt;p.x+=p.dashX*travel;p.y+=p.dashY*travel;
    spark(p.x,p.y,"#92e8fc",1);
  }
  const speed=frames[p.frame].speed*(focus?focusSpeed:1)*(Object.keys(p.ammo).length?guns[p.frame].boost.thrust:1);
  p.x=clamp(p.x+dx/len*speed*dt,20,880);p.y=clamp(p.y+dy/len*speed*dt,35,510);
  p.guard-=dt;p.phase-=dt;p.fire-=dt;
  p.signatureCd=Math.max(0,p.signatureCd-dt);
  p.seekerCd=p.seekerCd>dt+1e-8?p.seekerCd-dt:0;
  if(skill&&!p.barrageHeld)activateBarrage(p);
  p.barrageHeld=skill;
  for(const [kind,slot] of Object.entries(p.ammo)){
    slot.time-=dt;slot.fire-=dt;
    if(slot.time<=0)delete p.ammo[kind];
    else if(slot.fire<=0)slot.fire=fireWeapon(p,kind);
  }
  if(!Object.keys(p.ammo).length&&p.fire<=0)p.fire=fireWeapon(p);
}
function armorReductionPercent(armor){return Math.min(6,armor)*10+Math.max(0,armor-6)*4;}
function shieldLabel(p){
  if(p.invincible>0)return "　无敌 "+(Math.ceil(p.invincible*10)/10)+"s";
  return p.shield?"　盾"+(p.shieldBank?" +"+p.shieldBank+"s":" ×1"):"";
}
function collectShield(p){
  if(p.invincible>0)p.invincible=Math.min(5,p.invincible+1);
  else if(p.shield)p.shieldBank=Math.min(5,p.shieldBank+1);
  else p.shield=true;
  p.signatureCd=0;
  spark(p.x,p.y,"#80e4ff",18);
  alertCrew("P"+(p.i+1)+shieldLabel(p)+" · 技能就绪");
}
function hit(p,damage=1,guardTime=1.6,trueDamage=false){
  if(!p.hp||p.invincible>0||(p.guard>0&&!trueDamage))return;
  p.grazeChain=null;
  p.regen=0;
  if(p.shield){
    p.shield=false;p.invincible=p.shieldBank;p.shieldBank=0;
    p.guard=Math.max(p.guard,.7+.25*Math.log2(1+bossKills));
    spark(p.x,p.y,"#89e4ff",24);alertCrew("P"+(p.i+1)+" 护盾抵消命中"+shieldLabel(p));roster();return;
  }
  const damageTenths=Math.round(damage*(trueDamage?10:(100-armorReductionPercent(p.armor))/10));
  p.hp=Math.max(0,Math.round(p.hp*100)-damageTenths*10)/100;
  if(!p.hp)p.echoHeals.length=0;
  if(!trueDamage)p.armor=Math.max(0,p.armor-1);
  p.guard=Math.max(p.guard,guardTime);spark(p.x,p.y,Art.colors[p.i],20);Sound.effect("hurt");roster();}
function hitEcho(p){
  const before=p.hp;
  hit(p,p.maxHp/10,.3,true);
  if(!p.hp||p.hp===before)return;
  // Store hundredths so a later max-health upgrade cannot change the refund.
  p.echoHeals.push({left:3,amount:Math.round((before-p.hp)*80)});
  spark(p.x,p.y,"#ffdd55",12);
}
function advanceEchoHeals(p,dt){
  if(!p.echoHeals.length)return;
  for(const heal of p.echoHeals)heal.left-=dt;
  let amount=0;
  while(p.echoHeals.length&&p.echoHeals[0].left<=1e-8)amount+=p.echoHeals.shift().amount;
  if(!amount||!p.hp)return;
  p.hp=Math.min(p.maxHp,(Math.round(p.hp*100)+amount)/100);
  spark(p.x,p.y,"#8dffca",10);roster();
}
function enemyMaxHp(boss,heavy){
  // A new boss arrives every three endless ranks. Budget for the permanent
  // upgrades earned between encounters without reading the player's loadout.
  const veteran=mission==="endless"?Math.max(0,(level-2)/3)*endlessGrowth(level):Math.max(0,level-2)*.78;
  if(boss){
    const armor=1+.8*veteran;
    const crewScale=1+(mission==="endless"?.85:.6)*(players.length-1);
    const challengeArmor=mission==="campaign"?1+.04*Math.max(0,level-6):1;
    return Math.ceil((90+difficulty*52)*armor*armor*crewScale*challengeArmor);
  }
  const base=heavy?14+difficulty*3:3+difficulty*1.6;
  return Math.ceil(base*(1+veteran*(heavy?.8:.42))*(1+.75*latePressure()));
}
function deploy(boss=false,wingSize=boss?bossCount():0){
  const count=boss?1:Math.min(pressure.cap-enemies.length,3+Math.min(Math.floor(difficulty),6)+(wave%3===0?1:0)),center=150+Math.random()*600;
  for(let i=0;i<count;i++){const heavy=!boss&&wave%3===2&&i===Math.floor(count/2);
    const x=boss?450:clamp(center+(i-(count-1)/2)*72,45,855);
    const hp=enemyMaxHp(boss,heavy);
    const bossPatterns=[["chevron","pulseLaser","spiral","missileBurst","gate","spinLaser","laser"],["spiral","missileBurst","gate","spinLaser","chevron","pulseLaser","laser"],["gate","spinLaser","chevron","pulseLaser","spiral","missileBurst","laser"]];
    let pattern=["aim"];
    if(boss)pattern=bossPatterns[mission==="endless"?Math.floor(level/3)%bossPatterns.length:stage];
    else if(heavy)pattern=["minefield","stream","missile","wheel","laser","fan"];
    else if(i===0)pattern=wave%2===0?["laser","aim"]:["missile","aim"];
    const flight=heavy?"sentry":!boss&&level>0&&i===1?"sweep":"patrol";
    if(flight==="sweep")pattern=["cross","fan"];
    enemies.push({flight,combo:null,longFeint:wave%2===0||wave%5===1,onScreen:0,stationY:95+((wave+i)%5)*35,pattern,volley:0,beam:null,x,y:boss?-70:-35-Math.abs(i-(count-1)/2)*21,base:x,hp,max:hp,boss,heavy,
      age:0,phase:i*.45,fire:1.35+i*.28,r:boss?58:heavy?24:16});}
  wave++;
  if(boss){
    const leader=enemies[enemies.length-1];
    if(mission==="endless"?level>=20:level>=7)leader.pointDefense=new Map();
    leader.affinity=bossSignal().affinity;

    leader.mineDelay=4;leader.mineRound=0;
    leader.escortCapacity=level<3?4:level<7?6:10;
    leader.reserves=level<3?2:level<7?3:5;
    leader.callDelay=4;
    if(wingSize>1)formBossWing(leader,wingSize);
    else {
      rollBossShield(leader);
      if(canRepair())initRepair(leader);
      deployBossEscorts(leader);
    }
  }
}
function deployBossEscorts(leader,batch=leader.escortCapacity){
  const slots=[[0,92],[0,150],[-74,112],[74,112],[-74,170],[74,170],[0,212],[-136,142],[136,142],[0,264]];
  let launched=0;
  for(let i=0;i<leader.escortCapacity&&launched<batch;i++){
    const [offset,depth]=slots[i];
    if(enemies.some(e=>e.hp>0&&e.leader===leader&&e.slot===i))continue;
    const hp=Math.max(2,Math.ceil(enemyMaxHp(false,false)*(i<2?.4:.8)));
    const reinforcement=batch<leader.escortCapacity;
    const x=reinforcement?leader.x+(launched%2?42:-42):leader.x+offset;
    enemies.push({flight:"escort",leader,slot:i,offset,depth,x,y:reinforcement?leader.y+12:-20-i*12,
      base:leader.x+offset,stationY:100+depth,onScreen:0,age:0,phase:i,
      r:16,hp,max:hp,pattern:i<2?["aim"]:["fan","aim"],volley:0,fire:2+i*.3});
    launched++;
  }
  return launched;
}
const bossStationY=100,bossOpenTime=8,bossShieldTime=3;
const bossShieldChance=.3;
function rollBossShield(boss,offset=0){
  // Null means this boss never learned the skill, including after a revival.
  boss.shieldTime=0;
  boss.shieldCooldown=Math.random()<bossShieldChance?bossOpenTime-offset:null;
}
function bossShieldLabel(boss){
  if(enteringBoss(boss))return "入场免伤";
  if(boss.shieldCooldown==null)return "";
  return boss.shieldTime>0?"无敌盾 "+boss.shieldTime.toFixed(1)+"s":"开盾 "+Math.ceil(boss.shieldCooldown)+"s";
}
function enteringBoss(e){return e.boss&&e.y<bossStationY;}
function protectedBoss(e){return enteringBoss(e)||e.shieldTime>0;}
function advanceBossShield(boss,dt){
  if(boss.shieldCooldown==null||enteringBoss(boss))return;
  if(boss.shieldTime>0){
    boss.shieldTime-=dt;
    if(boss.shieldTime<=1e-8){
      boss.shieldCooldown=bossOpenTime+boss.shieldTime;
      boss.shieldTime=0;
    }
  }else{
    boss.shieldCooldown-=dt;
    if(boss.shieldCooldown<=1e-8){
      boss.shieldTime=bossShieldTime+boss.shieldCooldown;
      boss.shieldCooldown=0;
    }
  }
}
function advanceEscortCall(leader,dt){
  if(!leader.reserves)return;
  const active=enemies.filter(e=>e.leader===leader&&e.hp>0).length;
  if(active>=leader.escortCapacity)return;
  leader.callDelay-=dt;
  if(leader.callDelay>0)return;
  const launched=deployBossEscorts(leader,level<7?2:4);
  leader.reserves--;
  leader.callDelay=leader.hp<=leader.max/2?3:5;
  spark(leader.x,leader.y+18,"#9de6ff",18);
  alertCrew("首领召唤 · 护航机 ×"+launched);
}
function challengeBossReady(){
  // Leave time to collect drops before the final pair, even on fast clears.
  if(level===challengeStages-1)return elapsed>=46||(elapsed>=36&&sectorKills>=60);
  return elapsed>=20+level*1.5||sectorKills>=10+level*2;
}
function update(dt,pads){
  battleSeconds+=dt;elapsed+=dt;noticeTime-=dt;beatIn-=dt;if(beatIn<=0){Sound.music(stage);beatIn=.24;}
  spawnIn-=dt;
  if(mission==="endless"&&elapsed>=25&&!enemies.some(e=>e.boss&&e.hp>0)){
    prepareLevel(level+1);
    alertCrew("无尽强度 "+(level+1));
    if((level+1)%3===0&&!enemies.some(e=>e.boss)){
      deploy(true);
      if(bossCount()>1)alertCrew("编队接近 · "+bossCount()+" 架首领");
    }
  }
  if(mission==="campaign"&&!bossSent&&bossArrival===null&&challengeBossReady()){
    bossArrival=elapsed+4;
    alertCrew(level===challengeStages-1?"双首领接近 · 4 秒后抵达":"敌方首领接近 · 4 秒后抵达");
  }
  if(bossArrival!==null&&elapsed>=bossArrival){
    bossArrival=null;
    bossSent=true;escorts=1+level;deploy(true);spawnIn=3;
    alertCrew(bossCount()>1?"最终决战 · 双首领":"警报 · "+commanders[stage]);
  }else if(bossArrival===null&&spawnIn<=0&&(!bossSent||escorts>0)){
    const first=enemies.length;
    deploy();
    if(gridPending&&!bossSent&&enemies.length-first>=2){
      const candidates=enemies.slice(first).filter(e=>!e.heavy);
      if(candidates.length>=2){linkGridPair(candidates[0],candidates[1]);gridPending=false;}
    }
    spawnIn=bossSent?4.5:pressure.wave;
    if(bossSent)escorts--;
  }
  supplyIn-=dt;
  if(supplyIn<=0){
    dropAmmo(65+Math.random()*770,-15);
    alertCrew("后勤空投 · 武器补给");
  }
  for(const p of players){
    p.prevX=p.x;p.prevY=p.y;
    movePlayer(p,dt,pads);
  }
  advanceGridPair(dt);
  friendlyContact();
  volleyDelay=Math.max(0,volleyDelay-dt);
  for(const e of enemies){
    if(e.hp<=0)continue;
    if(enteringBoss(e)){
      flyEnemy(e,dt);
      e.fire=.25+(e.wingIndex||0)*1.25;
      continue;
    }
    if(e.boss)advanceBossShield(e,dt);
    advanceElements(e,dt);
    if(e.hp<=0)continue;
    if(e.boss&&e.y>10){
      advanceRepair(e,dt);
      advanceEscortCall(e,dt);
      if(!e.wing)advanceMineCurtain(e,dt);
    }
    if(!e.boss&&e.y>=0){
      e.onScreen+=dt;
      if(e.onScreen>=30&&!e.combo?.dive){
        const target=players.filter(p=>p.hp).sort((a,b)=>Math.hypot(a.x-e.x,a.y-e.y)-Math.hypot(b.x-e.x,b.y-e.y))[0];
        if(target){e.sustained=null;e.beam=null;e.cooling=false;beginCombo(e,target,"dive");}
      }
    }
    if(e.sustained)advanceSustained(e,dt);
    else if(e.combo)advanceCombo(e,dt);
    else if(e.beam)advanceBeam(e,dt);
    else {
      if(e.flight!=="relay"||!gridIntact())flyEnemy(e,dt);
      e.fire-=dt*wingTempo(e)*(e.chill?(e.boss?.85:.55):1);if(e.fire<=0)e.cooling=false;
      if(e.fire<=0 && e.y>10 && e.y<410){
        const target=players.filter(p=>p.hp).sort((a,b)=>Math.abs(a.x-e.x)-Math.abs(b.x-e.x))[0];
        if(target&&clearToFire(e,target)){
          if(e.wing&&supportVolley(e,target))continue;
          enemyVolley(e,target);
          if(e.sustained)volleyDelay=pressure.volley;
          else volleyDelay=e.combo?e.combo.delay+.2:pressure.volley;
          e.fire=e.boss?.6:e.flight==="sentry"?1.7:3.1;
        }
      }
    }
    if(e.pointDefense&&e.y>10)advancePointDefense(e,dt);
    for(const p of players)if(e.hp>0&&!e.combo?.dive&&near(e,p,e.r+hitRadius(p)))incomingHit(p,e.boss,wingPower(e));
  }
  shots=shots.filter(s=>advanceShot(s,dt));
  for(const p of players){
    if(!p.hp||!p.pendingWeapons.length)continue;
    p.pendingWeapons=p.pendingWeapons.filter(kind=>!releaseFieldWeapon(p,kind));
  }
  advanceEmitters(dt);advanceFronts(dt);advanceDevices(dt);
  if(energizedGrid()){
    const {left,right}=gridPair;
    for(const p of players)if(p.hp&&p.x>=left.x&&p.x<=right.x&&Math.abs(p.y-left.y)<=gridHalfHeight)incomingHit(p);
  }
  const beforeHazards=score;
  hazards=hazards.filter(b=>advanceHostile(b,dt));
  if(score!==beforeHazards)recordScore();
  const falling=drops;drops=[];
  for(const d of falling){
    const special=barragePods[d.kind],cargo=ammoPods[d.kind]||elements[d.kind]||special;d.y+=(cargo?79:90)*dt;
    if(cargo){d.age+=dt;d.x=d.base+Math.sin(d.age*1.7)*22;}
    const p=players.find(p=>p.hp&&near(p,d,cargo?32:24));
    if(p){if(special){const released=useFieldItem(p,d.kind,pads);alertCrew("P"+(p.i+1)+(released?" 已触发 · ":" 等待锁敌 · ")+special.name);}
      else if(elements[d.kind]){
        p.element=d.kind;
        spark(p.x,p.y,elements[d.kind].color,16);
        alertCrew("P"+(p.i+1)+" 已装填 · "+elements[d.kind].name);
      }
      else if(cargo){equipMagazine(p,d.kind);alertCrew("P"+(p.i+1)+" 已装备 · "+weaponName(p));}
      else if(d.kind==="core"){
        collectShield(p);
      }else if(p.hp<p.maxHp)p.hp=Math.min(p.maxHp,(Math.round(p.hp*100)+(2+bossKills)*100)/100);
      else repairArmor(p,1+bossKills);
      Sound.effect("heal");roster();}
    if(!p&&d.y<625)drops.push(d);
  }
  for(const p of players)if(!p.hp){const helper=players.some(other=>other.hp&&near(p,other,62));p.rescue=helper?p.rescue+dt:0;
    if(p.rescue>=1){p.hp=Math.ceil(p.maxHp/2);p.armor=1;p.regen=0;p.guard=2;p.rescue=0;Sound.effect("heal");roster();}}
  for(const s of sparks){s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;}sparks=sparks.filter(s=>s.life>0);
  rings.forEach(r=>r.life-=dt);rings=rings.filter(r=>r.life>0);
  const leader=enemies.find(e=>e.boss);
  if(leader?.wing)advanceBossWing(leader.wing,dt);
  const won=leader&&!enemies.some(e=>e.boss&&e.hp>0);
  enemies=enemies.filter(e=>e.hp>0&&e.y<640&&e.x>-60&&e.x<960);
  $("score").textContent="SCORE　"+scoreText()+(mission==="campaign"?"　"+clockText(battleSeconds):"");
  if(players.every(p=>!p.hp))finish(false);
  else if(won&&mission==="campaign"&&level===challengeStages-1)finish(true);
  else if(won)offerUpgrades();
}
function drawHitPoint(c,p){
  const r=hitRadius(p);
  c.save();c.translate(p.x,p.y);
  c.fillStyle="#fff";c.strokeStyle="#141322";c.lineWidth=3;
  c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke();c.fill();
  c.fillStyle="#f12952";c.beginPath();c.arc(0,0,r-1.4,0,Math.PI*2);c.fill();
  c.beginPath();
  for(let i=0;i<4;i++){
    c.moveTo(r+3,0);c.lineTo(r+7,0);c.rotate(Math.PI/2);
  }
  c.stroke();c.strokeStyle=Art.colors[p.i];c.lineWidth=1.5;c.stroke();
  c.restore();
}
function draw(){
  Art.background(ctx,stage,mode==="menu",time);if(mode==="menu")return;
  for(let i=0;i<44;i++){ctx.fillStyle="#ffdfb848";ctx.fillRect((i*197)%900,(i*79+time*64)%600,2,5);}

  const boss=enemies.find(e=>e.boss),signal=bossSignal();
  for(const e of enemies){Art.enemy(ctx,e,time);
    if(e.chill||e.burn){
      ctx.fillStyle=e.chill?elements.frost.color:elements.flame.color;
      ctx.fillRect(e.x-8,e.y+e.r+3,16,3);
    }
    if(protectedBoss(e)){ctx.strokeStyle="#85f2ff";ctx.lineWidth=4;ctx.beginPath();ctx.ellipse(e.x,e.y,e.r+10,e.r+4,0,0,Math.PI*2);ctx.stroke();ctx.lineWidth=1;}if(e.pointDefense&&e.y>10)drawPointDefense(ctx,e);if(e.combo)drawCombo(ctx,e);if(e.sustained||e.cooling)drawSustained(ctx,e);if(!e.boss&&e.onScreen>25&&!e.combo?.dive){
    ctx.strokeStyle="#ffc68b";ctx.lineWidth=2;
    ctx.beginPath();ctx.arc(e.x,e.y,e.r+6,Math.PI,Math.PI+Math.PI*Math.max(0,30-e.onScreen)/5);ctx.stroke();ctx.lineWidth=1;
  }if(e.beam)drawBeam(ctx,e.beam);}
  for(const e of enemies)if(e.heal?.left>0)drawRepair(ctx,e);
  drawGridPair(ctx);
  for(const s of shots)drawShot(ctx,s);
  for(const b of hazards)drawHostile(ctx,b);
  drawBarrages(ctx);
  for(const d of drops)drawPod(ctx,d,signal.weak);
  ctx.textAlign="center";ctx.font="bold 13px Consolas,monospace";
  for(const p of players){const tint=Art.colors[p.i];ctx.fillStyle=tint;
    if(!p.hp){ctx.strokeStyle=tint;ctx.beginPath();ctx.arc(p.x,p.y,20,0,7);ctx.stroke();ctx.fillText("✚",p.x,p.y+4);ctx.fillText("P"+(p.i+1)+" 救援 "+Math.floor(p.rescue*100)+"%",p.x,p.y+38);continue;}
    if(p.shield||p.invincible>0){ctx.strokeStyle=p.invincible>0?"#fff092":"#81eaff";ctx.lineWidth=p.invincible>0?4:2;ctx.beginPath();ctx.ellipse(p.x,p.y,27,32,0,0,Math.PI*2);ctx.stroke();ctx.lineWidth=1;}
    ctx.globalAlpha=p.focused?.52:p.guard>0&&Math.sin(time*30)>0?.55:1;Art.craft(ctx,p.x,p.y,.79,0,tint,time,p.frame);
    if(p.phase>0){ctx.strokeStyle="#93ffed";ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(p.x,p.y,24,33,0,0,7);ctx.stroke();ctx.lineWidth=1;}ctx.globalAlpha=1;
    ctx.fillStyle=tint;ctx.fillText("P"+(p.i+1),p.x,p.y+31);
    const capacity=armorCapacity(p),step=Math.min(9,60/capacity);
    for(let i=0;i<capacity;i++){
      ctx.fillStyle=i<p.armor?tint:"#484451";
      ctx.fillRect(p.x+(i-capacity/2)*step,p.y+35,step-2,3);
    }
  }
  for(const r of rings){ctx.globalAlpha=r.life/.55;ctx.strokeStyle=r.color;ctx.lineWidth=4;ctx.beginPath();ctx.arc(r.x,r.y,Math.max(1,(1-r.life/.55)*(r.radius||235)),0,7);ctx.stroke();ctx.globalAlpha=1;ctx.lineWidth=1;}
  for(const s of sparks){ctx.fillStyle=s.color;ctx.fillRect(s.x,s.y,4,4);}
  drawBossRadar(ctx,signal,Boolean(boss));
  if(boss?.wing)drawBossWing(ctx,boss.wing);
  else if(boss){ctx.fillStyle="#231e30";ctx.fillRect(260,20,380,8);ctx.fillStyle="#ff9186";ctx.fillRect(260,20,380*boss.hp/boss.max,8);ctx.font="bold 14px Consolas,monospace";ctx.textAlign="center";ctx.fillStyle="#fff2dd";ctx.fillText("首领　"+Math.ceil(boss.hp)+" / "+boss.max+(boss.heal?.left>0?"　"+healLabel(boss):"")+"　"+bossShieldLabel(boss),450,45);
    ctx.font="bold 12px sans-serif";
    ctx.fillStyle="#191a28ed";ctx.fillRect(260,48,380,16);
    ctx.fillStyle="#ffe6b1";
    const resist=Object.entries(boss.affinity).map(([k,v])=>elements[k].mark+(v<0?"弱":"抗")+Math.abs(v)+"%");
    const {overdrive,lance,seeker}=bossAmmoResist;
    ctx.fillText(resist.join("  ")+"  ·  超频/扇射抗"+overdrive+"%  贯穿抗"+lance+"%  追踪抗"+seeker+"%",450,60,374);
  }
  players.forEach((p,i)=>{
    const width=192,x=12+i*222,y=543,f=frames[p.frame];
    const chain=p.grazeChain;
    if(chain&&p.hp){
      const top=y-(p.echoHeals.length?38:20);
      ctx.fillStyle="#112c34ee";ctx.fillRect(x,top,width,20);
      ctx.fillStyle=chain.left<.75?"#ff966e":chain.tenths===50?"#ffdf75":"#91ffda";
      ctx.fillRect(x,top+18,width*Math.max(0,chain.left)/grazeWindow,2);
      ctx.font="bold 12px sans-serif";ctx.textAlign="left";
      const saved=chain.saved>.001?"  −"+chain.saved.toFixed(1)+"s":"";
      ctx.fillText(chain.count+" 连擦  ×"+(chain.tenths/10).toFixed(1)+"  +"+chain.points+saved,x+6,top+13,width-12);
    }
    if(p.echoHeals.length){
      ctx.fillStyle="#191a28ed";ctx.fillRect(x,y-18,width,18);
      ctx.fillStyle="#ffdf75";ctx.font="bold 12px sans-serif";ctx.textAlign="left";
      const next=p.echoHeals[0];
      ctx.fillText("回响 ×"+p.echoHeals.length+"   "+(Math.ceil(next.left*10)/10)+"s 后 +"+next.amount/100,x+8,y-5);
    }
    ctx.fillStyle="#191a28ed";ctx.fillRect(x,y,width,53);
    ctx.fillStyle=Art.colors[i];ctx.textAlign="left";ctx.font="bold 15px sans-serif";
    const capacity=armorCapacity(p),step=Math.min(14,84/capacity);
    ctx.font="bold 12px sans-serif";ctx.fillText("P"+(i+1)+" "+f.name+"　生命 "+p.hp+"/"+p.maxHp+"　甲 "+p.armor+"/"+capacity+shieldLabel(p),x+8,y+17,width-12);
    for(let h=0;h<capacity;h++){ctx.fillStyle=h<p.armor?Art.colors[i]:"#55515c";ctx.fillRect(x+8+h*step,y+26,step-2,8);}
    const element=elements[p.element];
    ctx.font="12px sans-serif";
    if(element){ctx.fillStyle=element.color;ctx.fillText(element.mark,x+10+capacity*step,y+35);}
    ctx.fillStyle="#fff2d4";ctx.fillText(weaponName(p,true),x+26+capacity*step,y+35,width-30-capacity*step);
    ctx.font="11px sans-serif";ctx.fillStyle="#d3cbbf";
    const trigger=soloCrew()?"H / , / Y":i<keyboardCount?["H",","][i]:"Y";
    const signature=barragePods[signatureKinds[p.frame]];
    ctx.fillStyle=p.signatureCd>0?"#a7a6ab":signature.color;
    ctx.fillText(trigger+" "+signature.name+(p.signatureCd>0?" "+Math.ceil(p.signatureCd)+"s":" ●"),x+8,y+49);
    if(isLateEndless()){
      ctx.fillStyle=p.seekerCd>0?"#a7a6ab":"#ddb5ff";
      ctx.textAlign="right";
      ctx.fillText("追踪 "+(p.seekerCd>0?Math.ceil(p.seekerCd)+"s":"●"),x+width-8,y+49);
    }
  });
  ctx.textAlign="center";
  if(noticeTime>0){ctx.fillStyle="#24202fcf";ctx.fillRect(315,64,270,35);ctx.fillStyle="#ffe0a1";ctx.font="bold 18px Microsoft YaHei";ctx.fillText(notice,450,88);}
  for(const p of players)if(p.hp&&p.focused)drawHitPoint(ctx,p);
}
$("collisions").onchange=()=>players.forEach(p=>p.contacts.clear());
document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{
  if(mode!=="menu")return;keyboardCount=Number(b.dataset.mode);padSlots.splice(4-keyboardCount);
  document.querySelectorAll("[data-mode]").forEach(el=>el.setAttribute("aria-pressed",String(el===b)));roster();});
$("mission").onchange=()=>{if(mode==="menu"){mission=$("mission").value;prepareLevel(0);}};
$("launch").onclick=()=>mode==="menu"?start():pause();$("resume").onclick=resume;$("hangar").onclick=setup;
$("audio").onclick=()=>{const on=Sound.toggle();$("audio").textContent="♫　声音 "+(on?"开":"关");$("audio").setAttribute("aria-pressed",on);};
$("full").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{alertCrew("当前窗口无法全屏");}};
window.addEventListener("keydown",e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return;
  if(mode==="menu"&&e.target?.matches?.("select")&&e.code.startsWith("Arrow"))return;
  if(e.code==="Space"){
    if(mode==="reward"){
      if(e.repeat||!e.target?.matches?.("#rewardChoices button"))e.preventDefault();
      return;
    }
    e.preventDefault();
    if(!e.repeat){
      if(mode==="play"||mode==="paused")pause();
      else start();
    }
    return;
  }
  if(e.code==="ArrowUp"||e.code==="ArrowDown")e.preventDefault();
  if(mode==="reward"){
    if(e.repeat){e.preventDefault();return;}
    if(/^Digit[1-3]$/.test(e.code)){e.preventDefault();selectUpgrade(Number(e.code.slice(-1))-1);}
    if(e.code==="ArrowLeft"||e.code==="ArrowRight"){e.preventDefault();cycleUpgrade(e.code==="ArrowLeft"?-1:1);}
    return;
  }
  if(e.code==="Escape"&&!e.repeat){pause();return;}
  if(mode==="play"&&keyboardMaps.flat().includes(e.code)){e.preventDefault();keys.add(e.code);}});
window.addEventListener("keyup",e=>keys.delete(e.code));
window.addEventListener("blur",()=>{keys.clear();if(mode==="play")pause();});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&mode==="play")pause();});
let previous=performance.now(),hudIn=0;
function frame(now){const dt=Math.min(.05,(now-previous)/1000);previous=now;const pads=pollPads();
  if(mode==="play"||mode==="menu")time+=dt;
  if(mode==="play"){update(dt,pads);hudIn-=dt;if(hudIn<=0){roster();hudIn=.5;}}
  draw();requestAnimationFrame(frame);}
$("barrageGuide").innerHTML=Object.values(barragePods).map(b=>"<p><b>"+b.name+"</b>　"+b.info+"</p>").join("");
setup();requestAnimationFrame(frame);
