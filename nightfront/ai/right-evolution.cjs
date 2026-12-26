"use strict";
// PC only. Evaluate the same policy that would occupy the right-hand player seat.
const fs=require("node:fs"),path=require("node:path");
const {mutate}=require("./train.cjs");
const {validate}=require("./check-field.cjs");
const [directory,phase]=process.argv.slice(2);
const file=id=>path.join(directory,id+".json");
const read=id=>JSON.parse(fs.readFileSync(file(id),"utf8"));
const save=(id,obj)=>fs.writeFileSync(file(id),JSON.stringify(obj)+"\n",{flag:"wx"});
const plans=["shell","rockets","pierce"],seed=147311;
const names=["Field-1","Right-A","Right-B","Right-C"];
if(phase==="train"){
  const parent=validate(read("Field-1"));
  const presets=[
    // A: transfer the player's artillery screen; B: accumulate before launching;
    // C: create early air pressure and protect stand-off guns.
    [[3.9,61,5,14,174],{apocalypse:1.2,maus:3.5,howitzer:3.9,volley:2.9,breaker:3.5,prismTank:1.4,carrier:3.6,bastion:3.6,fighter:3.1}],
    [[3.2,69,9,16,218],{apocalypse:2.4,maus:3.4,howitzer:3.7,volley:3.9,breaker:3.4,prismTank:1.6,carrier:3.5,bastion:3.3,fighter:2.8}],
    [[4.2,60,4,11,125],{apocalypse:1.6,maus:3.2,howitzer:3.6,volley:2.8,breaker:3.2,prismTank:2.0,carrier:4.1,bastion:3.9,fighter:3.8,bomber:3.2,veil:3.2}]
  ];
  presets.forEach(([[pace,capacity,wave,fortify,timing],bias],i)=>{
    const child=mutate(parent,816345+i,true);
    child.name=names[i+1];child.source=parent.name;
    child.policy={...parent.policy,pace,capacity,wave,fortify,timing,card:{...parent.policy.card,...bias}};
    save(child.name,validate(child));
  });
}
if(phase==="select"){
  const rows=names.map(name=>{
    const games=plans.map(plan=>read(name+"-"+plan+"-"+seed));
    const wins=games.filter(g=>g.winner===1).length;
    const score=games.reduce((n,g)=>n+(g.winner===1?1:g.winner===0?-1:0)*(2-g.seconds/1800),0);
    return {name,wins,score};
  }).sort((a,b)=>b.wins-a.wins||b.score-a.score);
  const picked=rows[0].name;
  save("selection",rows);
  save("Right-1",{...validate(read(picked)),name:"Right-1",source:picked});
  console.table(rows);
}
