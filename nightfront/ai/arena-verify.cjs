"use strict";
const path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict");
const {validate}=require("./check-field.cjs");
const dir=process.argv[2];
const read=n=>JSON.parse(fs.readFileSync(path.join(dir,n+".json"),"utf8"));
const protocol=read("protocol"),second=read("protocol2");
const subsets=[protocol.baseline,protocol.test,protocol.holdout,second.tournament,second.holdout];
assert.equal(new Set(subsets.flat()).size,subsets.flat().length);
for(const name of ["Field-1","Right-1","League-1","League-2"]){
  assert.equal(validate(read(name)).name,name);
  if(name.startsWith("League")){
    const m=read(name);
    assert.deepEqual(m,{...read(m.source),name,source:m.source});
  }
}
const csv=fs.readFileSync(path.join(dir,"all-games.csv"),"utf8").trim().split(/\r?\n/).slice(1);
const unique=new Set(csv);
assert.equal(csv.length,74);
assert.equal(unique.size,csv.length);
for(const [index,phase] of ["baseline","train","validation","mutual","final"].entries()){
  const files=fs.readdirSync(dir).filter(f=>f.startsWith(phase+"_"));
  assert.equal(files.length,[8,5,12,4,8][index]);
  const pairs=files.map(f=>read(f.slice(0,-5)));
  for(const pair of pairs){
    assert.equal(pair.length,2);
    const [a,b]=pair;
    assert(subsets[index].includes(a.seed));
    assert.equal(a.seed,b.seed);
    assert.deepEqual(a.teams.map(t=>t.name),b.teams.map(t=>t.name).reverse());
    for(const g of pair){
      const [l,r]=g.teams;
      assert(unique.has([phase,g.seed,l.name,r.name,g.teams[g.winner]?.name||"open",g.seconds,l.peak,r.peak,l.damage,r.damage].join(",")));
      if(g.winner===0||g.winner===1)assert.equal(g.teams[1-g.winner].hp,0);
    }
  }
  console.log(phase,pairs.length*2,"games verified");
}
