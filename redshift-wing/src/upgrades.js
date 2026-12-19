"use strict";
const upgradeNames={lanes:"附加弹道",speed:"弹丸加速",rate:"供弹提速",power:"弹头增压",hull:"机体加固"};
let upgrades,offers=[],bossKills=0;
function resetUpgrades(){
  upgrades={lanes:0,speed:0,rate:0,power:0,hull:0};offers=[];bossKills=0;
  $("upgradeStats").textContent="";$("reward").hidden=true;
}
function upgradeText(key,value){
  return upgradeNames[key]+" +"+value+({lanes:" 发",speed:"%",rate:"%",power:" 伤害",hull:" 生命"}[key]);
}
function offerUpgrades(){
  bossKills++;
  const tier=bossKills<=3?bossKills:3+Math.floor(Math.log2(bossKills-2));
  const pool=Object.keys(upgradeNames).filter(key=>key!=="lanes");
  const lastLaneRank=mission==="endless"?9:5;
  const remainingLanes=9-upgrades.lanes;
  const offerLanes=level+1<=lastLaneRank&&remainingLanes>0&&Math.random()<.3;
  const laneSlot=offerLanes?Math.floor(Math.random()*3):-1;
  offers=Array.from({length:3},(_,slot)=>{
    if(slot===laneSlot)return {key:"lanes",value:Math.min(tier,remainingLanes),baseHp:2*tier};
    const [key]=pool.splice(Math.floor(Math.random()*pool.length),1);
    const value=({speed:20,rate:15,power:1,hull:2}[key])*tier;
    return {key,value,baseHp:2*tier};
  });
  mode="reward";keys.clear();$("launch").disabled=true;$("channel").textContent="UPGRADE";
  $("reward").hidden=false;$("rewardTier").textContent="第 "+bossKills+" 次首领奖励 · "+tier+" 级强化 · 装备等级 "+(bossKills+1)+" · 保底生命 +"+(2*tier);
  const list=$("rewardChoices");list.replaceChildren();
  offers.forEach(({key,value},i)=>{
    const button=document.createElement("button");button.textContent=(i+1)+"　"+upgradeText(key,value);
    button.onclick=()=>selectUpgrade(i);list.append(button);
  });
  list.firstChild.focus();
}
function selectUpgrade(i){
  if(mode!=="reward"||!offers[i])return;
  const {key,value,baseHp}=offers[i];upgrades[key]+=value;upgrades.hull+=baseHp;
  const hpGain=baseHp+(key==="hull"?value:0);
  for(const p of players){p.maxHp+=hpGain;if(p.hp)p.hp=(Math.round(p.hp*100)+hpGain*100)/100;}
  $("upgradeStats").textContent="装备等级 "+(bossKills+1)+"　·　"+Object.entries(upgrades).filter(([,v])=>v).map(([k,v])=>upgradeText(k,v)).join("　·　");
  offers=[];$("reward").hidden=true;mode="play";keys.clear();$("launch").disabled=false;$("channel").textContent="LIVE";
  players.forEach(p=>{if(p.hp)p.guard=Math.max(p.guard,1);});
  if(mission==="campaign"){
    enemies=[];hazards=[];shots=[];fronts=[];devices=[];players.forEach(p=>p.emitter=null);
    prepareLevel(level+1);alertCrew("第 "+(level+1)+" 关 · "+stages[stage]);
  }else alertCrew(upgradeText(key,value));
  roster();
}
function cycleUpgrade(step){
  const buttons=Array.from($("rewardChoices").children);
  const next=(buttons.indexOf(document.activeElement)+step+buttons.length)%buttons.length;
  buttons[next].focus();
}
