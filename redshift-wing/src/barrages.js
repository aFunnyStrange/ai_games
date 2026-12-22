"use strict";
const beamWidth=132,wallHalfHeight=90;
const wingSpan=176,wingDepth=92;
const signatureKinds=["sunbeam","vburst","sweepWall"];
const barragePods={
  sweepWall:{name:"双翼横扫",cooldown:9,mark:"↔",color:"#81f4d6",info:"弹墙高 180 像素，每侧 8 伤害，可清弹"},
  sunbeam:{name:"日冕光束",cooldown:16,mark:"Ⅰ",color:"#ffcb78",info:"宽 132 像素，持续照准 4 秒，单目标最高 100 伤害"},
  vburst:{name:"三连雁阵",cooldown:10,mark:"∧",color:"#d8a4ff",info:"倒 V 展宽 352 像素，每道 5 伤害，三道全中 15，可清弹"},
  powerModule:{name:"火控模块",mark:"⚙",color:"#ffce80",info:"游隼相位超载／赤鸢震荡脉冲／磐岩蜂群齐射"},
  supportModule:{name:"支援模块",mark:"✚",color:"#9be6a5",info:"游隼矢量突进／赤鸢编队维修／磐岩轨道重炮"},
  mine:{name:"磁暴浮雷",mark:"✹",color:"#f5999c",info:"初始 1 枚，随关卡增加，同时追踪不同敌机。延时 0.8 秒，范围伤害 18"},
  arc:{name:"连锁电弧",mark:"ϟ",color:"#92d8ff",info:"初始最多命中 4 架，依次造成 10、8、6、4 伤害。随关卡提高伤害、延长索敌距离并向多架敌机分叉"}
};
let devices=[],fronts=[],barrageBag=[];

function resetBarrages(){
  devices=[];fronts=[];barrageBag=[];
}
function dropBarrage(x,y){
  if(!barrageBag.length)barrageBag=["mine","mine","mine","arc","arc","arc","powerModule","supportModule"];
  const [kind]=barrageBag.splice(Math.floor(Math.random()*barrageBag.length),1);
  drops.push({kind,x,y,base:x,age:0});
}
function fieldTarget(from,range=Infinity,visited){
  let target=null;
  for(const e of enemies){
    if(e.hp<=0||visited?.has(e)||e.y<0||e.y>600||e.x<0||e.x>900)continue;
    const distance=Math.hypot(e.x-from.x,e.y-from.y);
    if(distance<=range){target=e;range=distance;}
  }
  return target;
}
function fieldWeaponTier(){
  return mission==="campaign"?level:Math.floor(Math.log2(1+Math.floor(level/3)));
}
function chainArc(p,tier){
  const nodes=[{x:p.x,y:p.y-18,depth:0}],segments=[],visited=new Set();
  const limit=4+2*tier+tier*(tier-1);
  for(let i=0;i<nodes.length&&visited.size<limit;i++){
    const from=nodes[i],first=from.depth===0;
    const range=first?270+20*tier:165+15*tier;
    const branches=first||tier<2?1:1+tier;
    for(let branch=0;branch<branches&&visited.size<limit;branch++){
      const target=fieldTarget(from,range,visited);
      if(!target)break;
      const to={x:target.x,y:target.y,depth:from.depth+1};
      visited.add(target);nodes.push(to);segments.push({from,to});
      const base=Math.max(4,10-2*from.depth)+bossKills;
      strike(target,base*(1+tier));
    }
  }
  if(!segments.length)return false;
  devices.push({kind:"arc",segments,left:.27});
  return true;
}
function advanceDevices(dt){
  devices=devices.filter(d=>{
    if(d.kind==="mine"&&d.target.hp>0){
      d.x=clamp(d.target.x,0,900);d.y=clamp(d.target.y,0,600);
    }
    d.left-=dt;
    if(d.left>0)return true;
    if(d.kind==="mine"){
      for(const e of enemies)if(e.hp>0&&near(d,e,96+e.r))strike(e,d.damage);
      rings.push({x:d.x,y:d.y,color:barragePods.mine.color,life:.55,radius:96});
      spark(d.x,d.y,barragePods.mine.color,24);Sound.effect("burst");
    }
    return false;
  });
}
function releaseFieldWeapon(p,kind){
  const tier=fieldWeaponTier();
  if(kind==="arc")return chainArc(p,tier);
  const assigned=new Set();
  while(assigned.size<1+tier){
    const target=fieldTarget(p,Infinity,assigned);
    if(!target)break;
    assigned.add(target);
    devices.push({kind,x:target.x,y:target.y,target,damage:(18+bossKills)*(1+2*tier),left:.8});
  }
  return assigned.size>0;
}
function useFieldItem(p,kind,pads){
  if(kind==="mine"||kind==="arc"){
    if(!releaseFieldWeapon(p,kind)){
      p.pendingWeapons.push(kind);
      return false;
    }
  }
  else if(kind==="powerModule")triggerPowerModule(p);
  else if(kind==="supportModule"){
    const [dx,dy]=controls(p,pads);triggerSupportModule(p,dx,dy);
  }
  return true;
}
const seekerCooldown=18;
function activateBarrage(p){
  if(!p.hp||p.signatureCd>0||p.emitter)return;
  const kind=signatureKinds[p.frame];p.signatureCd=barragePods[kind].cooldown;p.grazeUsed=0;
  const tier=fieldWeaponTier();
  const sizeTier=Math.min(tier,6);
  if(kind==="sweepWall"){
    const halfHeight=wallHalfHeight+25*sizeTier;
    const damage=(8+bossKills)*(1+2*tier);
    for(const dir of [-1,1])fronts.push({kind,x:p.x,y:p.y,dir,halfHeight,damage,hit:new Set()});

  }else{
    if(kind==="sunbeam"){
      const duration=4+.5*sizeTier;
      p.emitter={kind,left:duration,width:beamWidth+20*sizeTier,tier,bonus:bossKills,heat:new Map(),peak:0};
    }else{
      p.emitter={kind,left:.66,next:0,fired:0,span:wingSpan+25*sizeTier,damage:(5+bossKills)*(1+tier)};
    }
  }
  if(isLateEndless()&&p.seekerCd<=0){
    equipMagazine(p,"seeker",3);
    p.seekerCd=seekerCooldown;
  }
  Sound.effect(kind==="sunbeam"?"beam":"salvo");roster();
}
function advanceEmitters(dt){
  for(const p of players){
    const emitter=p.emitter;
    if(!emitter)continue;
    if(!p.hp){p.emitter=null;continue;}
    const activeTime=Math.min(dt,emitter.left);
    emitter.left-=dt;
    if(emitter.kind==="sunbeam"){
      const heat=new Map();
      emitter.peak=0;
      for(const e of enemies){
        if(e.hp<=0||e.y+e.r<0||e.y-e.r>=p.y-18||Math.abs(e.x-p.x)>emitter.width/2+e.r)continue;
        const previous=emitter.heat.get(e)||0;
        const exposure=previous+activeTime;
        const ticks=t=>Math.floor((t+1e-8)*4);
        for(let step=ticks(previous)+1;step<=ticks(exposure);step++)strike(e,(Math.min(step,8)+emitter.bonus)*(1+emitter.tier));
        heat.set(e,exposure);emitter.peak=Math.max(emitter.peak,exposure);
      }
      emitter.heat=heat;
    }else{
      emitter.next-=dt;
      if(emitter.next<=0&&emitter.fired<3){
        fronts.push({kind:"vburst",x:p.x,y:p.y-22,dir:0,span:emitter.span,damage:emitter.damage,hit:new Set()});
        emitter.fired++;emitter.next+=.25;
      }
    }
    if(emitter.left<=0)p.emitter=null;
  }
}
// A front sweeps the full strip between its old and new positions each frame.
function advanceFronts(dt){
  fronts=fronts.filter(f=>{
    const horizontal=f.kind==="sweepWall",oldX=f.x,oldY=f.y;
    if(horizontal)f.x+=f.dir*445*dt;else f.y-=410*dt;
    let intercepted=false;
    if(horizontal&&energizedGrid()&&Math.abs(f.y-gridPair.left.y)<=f.halfHeight+gridHalfHeight){
      const start=Math.max(Math.min(oldX,f.x),gridPair.left.x);
      const end=Math.min(Math.max(oldX,f.x),gridPair.right.x);
      if(start<=end){
        f.x=f.dir>0?start:end;intercepted=true;spark(f.x,clamp(gridPair.left.y,f.y-f.halfHeight,f.y+f.halfHeight),"#75ecff",8);
      }
    }
    function touches(obj,r){
      if(horizontal)return Math.abs(obj.y-f.y)<=f.halfHeight+r && obj.x>=Math.min(oldX,f.x)-r && obj.x<=Math.max(oldX,f.x)+r;
      const side=Math.abs(obj.x-f.x);
      if(side>f.span+r)return false;
      const slope=wingDepth*(1-Math.min(1,side/f.span));
      return obj.y>=f.y-slope-r&&obj.y<=oldY-slope+r;
    }
    hazards=hazards.filter(b=>!touches(b,8));
    for(const e of enemies)if(e.hp>0&&!f.hit.has(e)&&touches(e,e.r+3)){
      f.hit.add(e);strike(e,f.damage);
    }
    return !intercepted&&f.x>=-12&&f.x<=912&&f.y>=-12;
  });
}
function drawBarrages(c){
  c.save();c.lineCap="round";
  function stroke(color,width){
    c.strokeStyle=color;c.lineWidth=width;c.stroke();
    c.strokeStyle="#fff8dc";c.lineWidth=2;c.stroke();
  }
  for(const d of devices){
    c.beginPath();
    if(d.kind==="mine"){
      c.strokeStyle="#fa9ca7";c.lineWidth=1;c.setLineDash([4,6]);
      c.arc(d.x,d.y,96,0,Math.PI*2);c.stroke();c.setLineDash([]);
      c.beginPath();c.arc(d.x,d.y,7+4*(1-d.left/.8),0,Math.PI*2);c.fillStyle="#ff8d9a";c.fill();
    }else{
      for(const {from:a,to:b} of d.segments){
        c.beginPath();c.moveTo(a.x,a.y);
        const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1;
        const steps=Math.ceil(length/16);
        for(let j=1;j<steps;j++){
          const t=j/steps;
          const bend=Math.sin(j*17.3+b.x*.71+b.y*.43)*Math.min(9,length*.1)*Math.sin(Math.PI*t);
          c.lineTo(a.x+dx*t-dy/length*bend,a.y+dy*t+dx/length*bend);
        }
        c.lineTo(b.x,b.y);
        stroke(barragePods.arc.color,Math.max(2.5,7-a.depth*.9));
      }

    }
  }
  for(const f of fronts){
    c.beginPath();
    if(f.kind==="sweepWall"){c.moveTo(f.x,f.y-f.halfHeight);c.lineTo(f.x,f.y+f.halfHeight);}
    else{c.moveTo(f.x-f.span,f.y);c.lineTo(f.x,f.y-wingDepth);c.lineTo(f.x+f.span,f.y);}
    stroke(barragePods[f.kind].color,7);
  }
  for(const p of players)if(p.hp&&p.emitter?.kind==="sunbeam"){
    c.fillStyle="#ffbd5470";c.fillRect(p.x-p.emitter.width/2,0,p.emitter.width,p.y-18);
    c.lineCap="butt";
    c.beginPath();c.moveTo(p.x,p.y-18);c.lineTo(p.x,0);stroke(p.emitter.peak>=1?"#ffe888":"#ffb95b",8+6*p.emitter.peak);
  }
  c.restore();
}
