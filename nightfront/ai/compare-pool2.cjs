"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),assert=require("node:assert/strict");
os.setPriority(0,os.constants.priority.PRIORITY_BELOW_NORMAL);
const {pair}=require("./pool-match.cjs"),{match}=require("./mixed.cjs"),field=require("./field.cjs");
const [dir,task,plan,raw]=process.argv.slice(2),seed=+raw;
const file=n=>path.join(dir,n+".json"), read=n=>JSON.parse(fs.readFileSync(file(n),"utf8"));
const seeds=read("protocol").seeds.holdout;
const artillery=["shell","rockets"],extra=["fallback","random"];
if(task==="run"){
  assert(seeds.slice(2).includes(seed));
  const id="extra_"+plan+"_"+seed;
  if(fs.existsSync(file(id)))process.exit(0);
  assert([...artillery,...extra].includes(plan));
  const g=artillery.includes(plan)?pair(read("Pool-1"),plan,seed):
    ["Pool-1","Pool-2"].map(model=>({model,...match(read(model),null,[plan,seed,1],field.turn)}));
  fs.writeFileSync(file(id),JSON.stringify(g),{flag:"wx"});
  console.log(id,g.map(x=>x.result??x.winner));
}else if(task==="audit"){
  const rows=[];
  for(const seed of seeds)for(const plan of artillery){
    const old=read(seeds.indexOf(seed)<2?"baseline_"+plan+"_"+seed:"extra_"+plan+"_"+seed);
    const current=read("holdout_Pool-2_"+plan+"_"+seed);
    for(const side of [0,1]){
      const row={seed,plan,side};
      for(const [i,p] of [old,current].entries()){
        const g=p[side],model="Pool-"+(i+1);
        assert.equal(g.teams[side].name,model);assert.equal(g.teams[1-side].name,plan);assert.equal(g.seed,seed);
        row[model]=g.winner===side?"W":g.winner===1-side?"L":"-";
      }
      rows.push(row);
    }
  }
  for(const seed of seeds.slice(2))for(const plan of extra){
    const row={seed,plan,side:1};
    for(const g of read("extra_"+plan+"_"+seed)){
      assert(g.seed===seed&&g.kind===plan&&g.side===1);
      row[g.model]=g.result===1?"W":g.result===-1?"L":"-";
    }
    assert(row["Pool-1"]&&row["Pool-2"]);rows.push(row);
  }
  console.table(rows);
  fs.writeFileSync(file("comparison"),JSON.stringify(rows,null,2));
}else throw Error("Unknown comparison");
