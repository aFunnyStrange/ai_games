"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {validate}=require("./check-field.cjs");
const dir=process.argv[2],read=id=>JSON.parse(fs.readFileSync(path.join(dir,id+".json"),"utf8"));
const {seeds,opponents,candidates}=read("protocol");
const allSeeds=Object.values(seeds).flat();
assert.equal(allSeeds.length,6);assert.equal(new Set(allSeeds).size,6);
for(const id of opponents.slice(0,4).concat(candidates,"Pool-2"))assert.equal(validate(read(id)).name,id);
const champ=read("Pool-2"),selection=read("selection");
assert.equal(champ.source,selection[0].name);
assert.deepEqual(champ,{...read(champ.source),source:champ.source,name:"Pool-2"});
const rows=[],dups=new Set();
for(const [stage,seedList] of Object.entries(seeds)){
  for(const seed of seedList)for(const entrant of stage==="holdout"?["Pool-2"]:candidates){
    for(const opponent of opponents){
      const id=[stage,entrant,opponent,seed].join("_");
      assert(!dups.has(id));dups.add(id);
      const games=read(id);
      assert.equal(games.length,2);
      for(const [side,g] of games.entries()){
        const own=g.teams[side],enemy=g.teams[1-side];
        assert.equal(own.name,entrant);assert.equal(enemy.name,opponent);assert.equal(g.seed,seed);
        assert(g.seconds<=1800&&g.seconds>0);
        for(const t of g.teams)assert(t.peak<=120&&t.peak>0&&t.hp>=0);
        if(g.winner===0||g.winner===1)assert.equal(g.teams[1-g.winner].hp,0);
        if(g.timeout)assert(g.seconds===1800&&g.winner===null);
        if(opponents.indexOf(opponent)>=4){
          const gun={shell:"howitzer",rockets:"volley",pierce:"breaker"}[opponent]||"apocalypse";
          assert(enemy.orders[gun]&&enemy.orders.radar&&enemy.orders.sam&&Object.keys(enemy.skills).length,id);
        }
        const at180=g.history.find(h=>h[0]===180);
        rows.push({stage,seed,entrant,opponent,side:side?"right":"left",result:g.winner===side?"win":g.winner===1-side?"loss":g.timeout?"timeout":"draw",
          seconds:g.seconds,hp:own.hp,enemyHp:enemy.hp,peak:own.peak,enemyPeak:enemy.peak,
          earlyArmy:at180[1+side][1],enemyEarlyArmy:at180[2-side][1],
          peakIncome:own.peakIncome,enemyPeakIncome:enemy.peakIncome,
          damage:own.damage,enemyDamage:enemy.damage,maus:own.orders.maus||0,howitzer:own.orders.howitzer||0,
          volley:own.orders.volley||0,breaker:own.orders.breaker||0,bastion:own.orders.bastion||0,carrier:own.orders.carrier||0});
      }
    }
  }
}
assert.equal(rows.length,180);
const final=rows.filter(r=>r.stage==="holdout");
const report=read("report");
function verify(g,r){
  const wins=g.filter(x=>x.result==="win");
  assert.equal(wins.length,r.wins);
  assert.equal(wins.filter(x=>x.side==="left").length,r.left);
  assert.equal(wins.filter(x=>x.side==="right").length,r.right);
  assert.equal(g.filter(x=>x.result==="loss").length,r.losses);
  assert.equal(g.length-r.wins-r.losses,r.open);
}
verify(final,report);
for(const opponent of opponents)verify(final.filter(r=>r.opponent===opponent),report.byOpponent[opponent]);
for(const e of selection)verify(rows.filter(r=>r.entrant===e.name),e);
const bySeed=seeds.holdout.map(seed=>[seed,final.filter(g=>g.seed===seed&&g.result==="win").length]);
const bySide=["left","right"].map(side=>[side,final.filter(g=>g.side===side&&g.result==="win").length]);
console.log({games:rows.length,bySeed,bySide});
console.table(report.byOpponent);
const data=[Object.keys(rows[0]),...rows.map(Object.values)].map(x=>x.join(",")).join("\r\n")+"\r\n";
fs.writeFileSync(path.join(dir,"games.csv"),data);
