"use strict";
const upgradeNames={lanes:"附加弹道",speed:"弹速",rate:"供弹提速",power:"弹头增压",hull:"机体加固"};
const armorBonusCap=4;
let upgrades,offers=[],bossKills=0;
function armorCapacity(p){return frames[p.frame].armor+upgrades.armor;}
function repairArmor(p,amount){p.armor=Math.min(armorCapacity(p),p.armor+amount);}
function resetUpgrades(){
  upgrades={lanes:0,speed:0,rate:0,power:0,hull:0,armor:0};offers=[];bossKills=0;
  $("upgradeStats").textContent="";$("reward").hidden=true;
}
function offerText({key,value}){
  if(key!=="hull")return upgradeText(key,value);
  return "机体加固 +"+value+" 生命 · "+(upgrades.armor<armorBonusCap?"装甲上限 +1，补甲 1":"补甲 1");
}
function upgradeText(key,value){
  if(key==="armor")return "装甲上限 +"+value+" 格";
  if(key==="hull")return "累计生命 +"+value;
  if(key==="speed")return "弹速 +"+value+"% · 远伤最高 +"+rangeBonusPercent(value)+"%";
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
  offers.forEach((offer,i)=>{
    const button=document.createElement("button");button.textContent=(i+1)+"　"+offerText(offer);
    button.onclick=()=>selectUpgrade(i);list.append(button);
  });
  list.firstChild.focus();
}
function selectUpgrade(i){
  if(mode!=="reward"||!offers[i])return;
  const message=offerText(offers[i]);
  const {key,value,baseHp}=offers[i];upgrades[key]+=value;upgrades.hull+=baseHp;
  const hpGain=baseHp+(key==="hull"?value:0);
  if(key==="hull")upgrades.armor=Math.min(armorBonusCap,upgrades.armor+1);
  for(const p of players){
    p.maxHp+=hpGain;
    if(!p.hp)continue;
    p.hp=(Math.round(p.hp*100)+hpGain*100)/100;
    if(key==="hull")repairArmor(p,1);
  }
  $("upgradeStats").textContent="装备等级 "+(bossKills+1)+"　·　"+Object.entries(upgrades).filter(([,v])=>v).map(([k,v])=>upgradeText(k,v)).join("　·　");
  offers=[];$("reward").hidden=true;mode="play";keys.clear();$("launch").disabled=false;$("channel").textContent="LIVE";
  players.forEach(p=>{if(p.hp)p.guard=Math.max(p.guard,1);});
  if(mission==="campaign"){
    enemies=[];hazards=[];shots=[];fronts=[];devices=[];players.forEach(p=>p.emitter=null);
    prepareLevel(level+1);alertCrew(level===challengeStages-1?"终关 · 40～50 秒后双首领抵达":"第 "+(level+1)+" 关 · "+stages[stage]);
  }else alertCrew(message);
  roster();
}
function cycleUpgrade(step){
  const buttons=Array.from($("rewardChoices").children);
  const next=(buttons.indexOf(document.activeElement)+step+buttons.length)%buttons.length;
  buttons[next].focus();
}
