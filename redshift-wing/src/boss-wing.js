"use strict";
// Endless encounters still arrive every three ranks. The first one after 27 is 30.
function bossCount(rank=level+1){
  if(mission==="campaign")return rank===challengeStages?2:1;
  return rank>=45?3:rank>27?2:1;
}
const wingRoles=[
  {key:"guard",name:"壁垒",effect:"减伤15%",color:"#84d8ff",pattern:["gate","laser","chevron"]},
  {key:"power",name:"烈锋",effect:"增伤12%",color:"#ff937e",pattern:["chevron","missileBurst","spinLaser"]},
  {key:"haste",name:"疾风",effect:"急速25%",color:"#ffda81",pattern:["spiral","spinLaser","gate"]},
  {key:"repair",name:"织星",effect:"群疗12%",color:"#88f3bf",pattern:["pulseLaser","spiral","missileBurst"]}
];
function formBossWing(first,count){
  const roles=wingRoles.slice(),template={...first};
  const wing={members:[],losses:0,revive:null,spent:false,mineSeat:0,turn:0};
  const hp=Math.ceil(first.max*(count===2?.66:.5));
  let shieldOffset=0;
  for(let i=0;i<count;i++){
    const e=i===0?first:{...template};
    const role=roles.splice(Math.floor(Math.random()*roles.length),1)[0];
    const base=900*(i+.5)/count;
    Object.assign(e,{wing,wingIndex:i,role,base,x:base,hp,max:hp,pattern:role.pattern,
      phaseLevel:1,pointDefense:new Map(),
      escortCapacity:count===2?5:3,reserves:2,callDelay:4+i});
    rollBossShield(e,shieldOffset);
    if(e.shieldCooldown!=null)shieldOffset+=3.5;
    if(role.key==="repair")initRepair(e);
    wing.members.push(e);
    if(i)enemies.push(e);
  }
  for(const e of wing.members)deployBossEscorts(e);
}
function wingAura(e,key){
  return e.wing.members.some(m=>m.hp>0&&m.role.key===key);
}
function wingPower(e){
  if(!e.wing)return 1;
  return 1+.15*e.wing.losses+(wingAura(e,"power")?.12:0);
}
function wingTempo(e){
  if(!e.wing)return 1;
  return 1+(wingAura(e,"haste")?.25:0)+.2*(e.phaseLevel-1);
}
// Only one wide pattern can be active. Partners cover it with short aimed bursts.
function supportVolley(e,target){
  const w=e.wing,live=w.members.filter(m=>m.hp>0);
  if(live.length===1)return false;
  const next=live.find(m=>m.wingIndex>=w.turn)||live[0];
  if(next===e&&!live.some(m=>m.beam||m.sustained)){
    w.turn=(e.wingIndex+1)%w.members.length;
    return false;
  }
  const y=e.y+30,aim=Math.atan2(target.y-y,target.x-e.x);
  const half=e.phaseLevel+1;
  for(let i=-half;i<=half;i++){
    const a=aim+i*.2,speed=145+e.phaseLevel*15;
    hazards.push({boss:true,kind:"bossOrb",x:e.x,y,power:wingPower(e),vx:speed*Math.cos(a),vy:speed*Math.sin(a)});
  }
  e.fire=1.65;
  return true;
}
function advanceBossWing(w,dt){
  const live=w.members.filter(m=>m.hp>0);
  if(!live.length)return;
  for(const m of w.members){
    if(m.hp<=0&&!m.counted){
      m.counted=true;w.losses++;
      if(!w.spent){
        w.spent=true;
        const donor=live.reduce((a,b)=>a.hp>=b.hp?a:b);
        if(donor.hp>donor.max*.35){
          donor.shieldTime=0;
          if(donor.shieldCooldown!=null)donor.shieldCooldown=Math.max(4,donor.shieldCooldown);
          for(const member of live)if(member.heal)member.heal.left=0;
          w.revive={donor,target:m,left:3};
        }
      }
      alertCrew(w.revive?"输血预警 · 压至35%打断":"僚机陨落 · 首领增伤15%");
    }
  }
  if(w.revive){
    const {donor,target}=w.revive;
    w.revive.left-=dt;
    if(donor.hp<=donor.max*.35){
      w.revive=null;alertCrew("输血中断");
    }else if(w.revive.left<=1e-8){
      const gift=Math.ceil(donor.max*.2);
      donor.hp-=gift;
      Object.assign(target,{hp:gift,beam:null,sustained:null,burn:null,chill:0,fire:1.5,
        shieldTime:0,shieldCooldown:target.shieldCooldown==null?null:6,pointDefense:new Map(),mineRound:0,mineDelay:5});
      enemies.push(target);
      w.revive=null;spark(target.x,target.y,target.role.color,36);
      alertCrew(target.role.name+" 重启 · 输血已耗尽");
    }
  }
  if(live.some(enteringBoss))return;
  for(const m of live){
    const phase=m.hp<=.3*m.max?3:m.hp<=.6*m.max?2:1;
    if(phase>m.phaseLevel){
      m.phaseLevel=phase;
      m.pattern=phase===2?[...m.role.pattern,"missileBurst"]:[m.role.pattern[0],"spinLaser","spiral","pulseLaser"];
      m.volley=0;
      spark(m.x,m.y,m.role.color,18);
    }
  }
  // A shared mine timer avoids simultaneous curtains with incompatible gaps.
  const miner=live.find(m=>m.wingIndex===w.mineSeat)||live[0];
  w.mineSeat=miner.wingIndex;
  const before=miner.mineRound;
  advanceMineCurtain(miner,dt);
  if(before&&!miner.mineRound){
    const next=live[(live.indexOf(miner)+1)%live.length];
    w.mineSeat=next.wingIndex;next.mineDelay=miner.mineDelay;
  }
}
function canRepair(rank=level+1){
  return mission==="campaign"?rank===4||rank===7:rank%12===0;
}
function initRepair(e){
  e.heal={uses:2,cooldown:5,left:0,required:0};
}
function advanceRepair(e,dt){
  const h=e.heal;
  if(!h||e.wing?.revive)return;
  if(h.left>0){
    h.left=Math.max(0,h.left-dt);
    if(h.left>1e-8)return;
    h.left=0;
    for(const ally of e.wing?.members??[e]){
      if(ally.hp<=0)continue;
      ally.hp=Math.min(ally.max,ally.hp+Math.ceil(ally.max*.12));
      spark(ally.x,ally.y,"#8ef9c1",24);
    }
    alertCrew("修复完成 · 存活首领回复12%");
    return;
  }
  h.cooldown-=dt;
  if(!h.uses||h.cooldown>0||e.shieldTime>0||e.hp>e.max*.7)return;
  h.uses--;h.cooldown=17;h.left=3;h.required=e.max*.06;
  if(e.shieldCooldown!=null)e.shieldCooldown=Math.max(e.shieldCooldown,3.5);
  alertCrew("首领修复 · 集火绿色标记");
}
function healLabel(e){
  return "修复 "+e.heal.left.toFixed(1)+"s · 再打 "+Math.ceil(e.heal.required);
}
function drawRepair(c,e){
  c.save();c.strokeStyle="#80ffc2";c.fillStyle="#0e352f";c.lineWidth=4;
  c.beginPath();c.arc(e.x,e.y,e.r+14,-Math.PI/2,-Math.PI/2+2*Math.PI*e.heal.left/3);c.stroke();
  c.fillRect(e.x-84,e.y+49,168,21);
  c.textAlign="center";c.font="bold 13px sans-serif";c.fillStyle="#aaffd3";
  c.fillText(healLabel(e),e.x,e.y+64,164);c.restore();
}
function drawBossWing(c,w){
  c.save();c.textAlign="center";
  const width=630/w.members.length;
  for(const m of w.members){
    const x=254+width*m.wingIndex,mid=x+width/2;
    c.fillStyle="#121827ed";c.fillRect(x,12,width-4,55);
    c.fillStyle="#41394d";c.fillRect(x+6,34,width-16,6);
    c.fillStyle=m.role.color;c.fillRect(x+6,34,(width-16)*Math.max(0,m.hp/m.max),6);
    c.font="bold 13px sans-serif";
    const name=m.role.name+" "+["","Ⅰ","Ⅱ","Ⅲ"][m.phaseLevel];
    c.fillText(name+" · "+(m.hp>0?m.role.effect:"离线"),mid,28);
    c.fillStyle="#ffe8cd";c.font="12px sans-serif";
    const status=bossShieldLabel(m);
    if(m.hp>0)c.fillText(m.heal?.left>0?healLabel(m):Math.ceil(m.hp)+"/"+m.max+(status?" · "+status:""),mid,56,width-12);
    if(w.revive?.target===m)c.fillText("重启倒计时 "+w.revive.left.toFixed(1)+"s",mid,56);
  }
  if(w.revive){
    const {donor,target,left}=w.revive;
    c.strokeStyle="#94ffcf";c.lineWidth=3;c.setLineDash([6,5]);
    c.beginPath();c.moveTo(donor.x,donor.y);c.lineTo(target.x,target.y);c.stroke();
    c.beginPath();c.arc(target.x,target.y,26,0,Math.PI*2*left/3);c.stroke();
    c.fillStyle="#102b28";c.fillRect(donor.x-88,donor.y+48,176,21);
    c.fillStyle="#a8ffcf";c.fillText("输血 "+left.toFixed(1)+"s · 压至35%打断",donor.x,donor.y+63);
  }
  if(w.losses){
    c.fillStyle="#391e30";c.fillRect(12,68,234,19);
    c.fillStyle="#ffb69c";c.fillText("战损增伤 +"+15*w.losses+"%   ·   "+(w.revive?"正在输血":"复活已耗尽"),129,82);
  }
  c.restore();
}
