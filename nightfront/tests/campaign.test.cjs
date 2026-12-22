const test = require("node:test");
const assert = require("node:assert/strict");
require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");

const {Sim} = globalThis;
const {WIDTH,SCREEN,LINES,catalog,step,command} = Sim;
const at = (side,x) => side ? WIDTH-x : x;
const frame = 1/30;
const match = () => Sim.create({ai:false,seed:182});

test("three mirrored mixed batteries protect both headquarters in order", () => {
  const s = match();
  assert.equal(WIDTH,15*SCREEN);
  assert.deepEqual(LINES.map(x=>Math.floor(x/SCREEN)),[5,3,1]);
  assert.equal(Sim.MAX_ARMY,120);
  for (const side of [0,1]) {
    const own = s.units.filter(u => u.side===side);
    assert.equal(s.teams[side].hp,7600);
    assert.equal(Sim.front(s,side),at(side,LINES[0]));
    assert.ok(own.filter(u=>!u.line).every(u=>at(side,u.x)>Math.floor(LINES[0]/SCREEN)*SCREEN));
    assert.ok(s.teams[side].sightBands.every(b=>Number.isFinite(b.left+b.right)));
    for (let i=0;i<3;i++) {
      const row = own.filter(u=>u.line===i+1);
      assert.equal(row.length,i+3);
      assert.ok(row.some(u=>catalog[u.id].airOnly));
      assert.ok(row.some(u=>!catalog[u.id].airOnly));
      for(const u of row) {
        assert.equal(u.hp,[3000,4100,5800][i]);
        if(!catalog[u.id].airOnly)assert.equal(u.power,[1.1,1.2,1.35][i]);
        if(catalog[u.id].air)assert.equal(u.airPower??u.power,[1.2,1.53,1.96][i]);
      }
      assert.ok(command(s,side,{type:"sell",uid:row[0].uid}));
      if(i) assert.equal(LINES[i-1]-LINES[i],2*SCREEN);
    }
  }
  const hq=s.teams[1];
  const shot = u => s.shots.push({id:"rifle", side:0, sourceUid:1, uid:u.uid,
    x:u.x, y:0, air:false, power:100, due:s.time+frame});
  for(let line=1;line<=3;line++) {
    shot(hq);
    const next=s.units.find(u=>u.side===1&&u.line===line+1);
    if(next)shot(next);
    for(const u of s.units) if(u.side===1&&u.line===line)u.hp=0;
    step(s,frame);
    assert.equal(hq.line,line+1);
    assert.equal(hq.hp,hq.maxHp);
    if(next)assert.equal(next.hp,next.maxHp);
    assert.ok(s.supply);
    const gap=Sim.GAPS[line-1];
    assert.equal(s.supply.x,gap ? (gap.left+gap.right)/2 : at(1,SCREEN*.4));
  }
  shot(hq);
  step(s,frame);
  assert.ok(hq.hp<hq.maxHp);
});

test("the enlarged final line fits more guns than either forward battery even with rear industry",()=>{
  const s=match();
  for (const side of [0,1]) for (const id of ["mine","factory"])
    assert.equal(command(s,side,{type:"buy",id}),"");
  step(s,catalog.mine.time+catalog.factory.time);
  const capacity=(side,i)=>{
    const front=LINES[i], end=front+(Sim.BUILD_MAX-LINES[0]);
    const start=i===2 ? Sim.BUILD_MIN : Sim.sectorAt(front)*SCREEN;
    let count=0;
    for (let x=start;x<=end;) {
      if (Sim.reason(s,side,"tower",x)) x++;
      else {
        count++;
        x+=Sim.spacing("tower","tower");
      }
    }
    return count;
  };
  for (const side of [0,1]) {
    for (const id of ["mine","factory"])
      assert.ok(s.units.some(u=>u.side===side && u.id===id && u.slot<SCREEN));
    const slots=LINES.map((_,i)=>capacity(side,i));
    assert.ok(slots[2]>Math.max(slots[0],slots[1]));
    for (const u of s.units) if (u.side===side && u.line<3) u.hp=0;
    step(s,frame);
    assert.equal(s.teams[side].line,3);
    assert.equal(capacity(side,2),slots[2]);
  }
});

test("a mixed fixed gun retains its air envelope without hitting a tank at the same distance",()=>{
  for(const side of [0,1]) {
    const s=match(), other=1-side;
    const gun=s.units.find(u=>u.side===side && u.line===1 && u.id==="tower");
    const targets=["tank","fortress"].map(id=>({
      uid:s.nextUid++,id,side:other,x:at(side,gun.slot+330),y:catalog[id].altitude,
      hp:1000,maxHp:1000,guard:true,holding:false,cooldown:100
    }));
    s.units=s.units.filter(u=>u.line && (u.line!==1 || u.side!==side || u===gun));
    s.units.push(...targets);
    step(s,.5);
    assert.equal(targets[0].hp,1000);
    assert.ok(targets[1].hp<1000);
    targets[0].x=at(side,gun.slot+295);
    step(s,.6);
    assert.ok(targets[0].hp<1000);
    assert.equal(gun.tankLock,targets[0].uid);
  }
});

test("automatic consolidation moves to free rear ground and never double-counts income or refunds", () => {
  const s = match();
  for(const team of s.teams) team.gold=30000;
  for(const id of ["mine","factory"]) {
    for(let n=1;n<=16;n++) {
      for(const side of [0,1]) {
        const position=Sim.previewSite(s,side,id,LINES[0]-120);
        assert.equal(command(s,side,{type:"buy",id,position}),"");
      }
      step(s,Math.max(catalog[id].cooldown,catalog[id].time));
      for(const side of [0,1]) {
        const assets=s.units.filter(u=>u.side===side && u.id===id);
        const levels=assets.map(u=>u.level).sort();
        const expected=[0,1,2].filter(level=>n & (1<<level));
        for(let j=0;j<Math.floor(n/8);j++)expected.push(3);
        assert.deepEqual(levels,expected);
        assert.equal(assets.reduce((total,u)=>total+u.stacks,0),n);
        assert.ok(assets.every(u=>u.stacks===2**u.level && u.maxHp===u.stacks*catalog[id].hp &&
          u.hp===u.maxHp && u.x===at(side,u.slot)));
        if(id==="factory")assert.ok(Math.abs(assets.reduce((sum,u)=>sum+u.rateBonus,1)-Sim.rateFor(n))<1e-8);
        assert.equal(s.teams[side].income,Sim.incomeFor(id==="mine"?n:16,id==="factory"?n:0));
        assert.equal(Sim.productionRate(s,side),Sim.rateFor(id==="factory"?n:0));
      }
    }
  }
  const [mine,plant]=["mine","factory"].map(id=>s.units.find(u=>!u.side&&u.id===id));
  assert.ok(mine.slot<=300&&plant.slot<=400);
  assert.ok(Math.abs(mine.slot-plant.slot)>=Sim.spacing("mine","factory"));
  const before=s.teams[0].gold;
  assert.equal(command(s,0,{type:"sell",uid:mine.uid}),"");
  assert.equal(s.teams[0].gold,before+4*catalog.mine.cost);
  assert.equal(s.teams[0].income,Sim.incomeFor(8,16));
  assert.ok(command(s,0,{type:"sell",uid:mine.uid}));
  plant.hp=0;
  step(s,frame);
  assert.equal(s.teams[0].income,Sim.incomeFor(8,8));
  assert.equal(Sim.productionRate(s,0),Sim.rateFor(8));
  assert.equal(Sim.report(s).teams[0].merged,28);
  assert.equal(Sim.report(s).teams[0].lostValueByUnit.factory,8*catalog.factory.cost);
});

test("a full chain sums damaged buildings exactly and the next group has its own site",()=>{
  for(const id of ["mine","factory"]) {
    const s=match(), team=s.teams[0];
    team.gold=50000;
    const sites=()=>s.units.filter(u=>u.id===id && u.side===0);
    const buy=()=>{
      assert.equal(command(s,0,{type:"buy",id}),"");
      step(s,Math.max(catalog[id].time,catalog[id].cooldown));
    };
    for(let n=0;n<7;n++)buy();
    assert.deepEqual(sites().map(u=>u.stacks).sort(),[1,2,4]);
    for(const u of sites())u.hp-=37;
    const retained=sites().reduce((sum,u)=>sum+u.hp,0);
    buy();
    const [full]=sites();
    assert.equal(sites().length,1);
    assert.equal(full.level,3);
    assert.equal(full.stacks,8);
    assert.equal(full.maxHp,catalog[id].hp*8);
    assert.equal(full.hp,retained+catalog[id].hp);
    for(let n=9;n<=33;n++)buy();
    assert.deepEqual(sites().map(u=>u.stacks).sort(),[1,8,8,8,8]);
    assert.equal(new Set(sites().map(u=>u.slot)).size,5);
    assert.equal(full.maxHp-full.hp,111);
    assert.equal(team.income,Sim.incomeFor(id==="mine"?33:0,id==="factory"?33:0));
    assert.equal(Sim.productionRate(s,0),Sim.rateFor(id==="factory"?33:0));
  }
});

test("high economies retain positive marginal income and production even after matching the screenshots", () => {
  assert.equal(Sim.incomeFor(4,2),60);
  assert.equal(Sim.incomeFor(16,11),142);
  assert.equal(Sim.incomeFor(18,14),154);
  assert.equal(Sim.incomeFor(32,20),208);
  for(let n=20;n<=100;n++) {
    assert.equal(Sim.incomeFor(n+1,n)-Sim.incomeFor(n,n),3);
    assert.equal(Sim.incomeFor(n,n+1)-Sim.incomeFor(n,n),2);
    assert.ok(Math.abs(Sim.rateFor(n+1)-Sim.rateFor(n)-.1)<1e-10);
  }
});

for (const id of ["fighter","bomber"]) for (const side of [0,1]) {
  test(id+" disengages one screen after first contact, including missiles in flight, side "+side,()=>{
    const s=Sim.create({ai:false,sandbox:true});
    s.units=[];
    const enemy=1-side;
    const put=(id,x,team)=>{
      const d=catalog[id];
      const unit={uid:s.nextUid++,id,side:team,x:at(side,x),y:d.altitude,hp:5000,maxHp:5000,cooldown:0,
        holding:false,moving:false,guard:!d.speed};
      s.units.push(unit);
      return unit;
    };
    const jet=put(id,6050,side);
    const sam=put("sam",6350,enemy);
    const rear=put("sam",7700,enemy);
    step(s,frame);
    assert.equal(jet.passEnd,6050+SCREEN);
    assert.ok(s.shots.some(p=>p.uid===jet.uid&&p.sourceUid===sam.uid));
    while(!jet.returning && s.time<5)step(s,frame);
    assert.ok(jet.returning && jet.hp<jet.maxHp);
    assert.equal(jet.x,at(side,6050+SCREEN));
    const hp=jet.hp;
    s.shots.push({sourceUid:rear.uid,uid:jet.uid,id:"sam",x:jet.x,y:jet.y,power:100,air:true,side:enemy,due:s.time+frame});
    step(s,.6);
    assert.equal(jet.hp,hp);
    assert.equal(rear.firedUntil,undefined);
    assert.ok(!Sim.playerView(s,enemy).units.some(u=>u.uid===jet.uid));
    step(s,jet.returnAt-s.time+frame);
    assert.equal(jet.returning,false);
    assert.equal(jet.hp,Math.min(jet.maxHp,hp+Math.round(.2*jet.maxHp)));
    assert.equal(jet.passEnd,undefined);
    assert.ok(at(side,jet.x)<100);
  });
}

test("both fast aircraft survive the first line twice but interceptors remain lethal",()=>{
  for (const id of ["fighter","bomber"]) for (const contested of [false,true]) {
    const s=match();
    assert.equal(command(s,0,{type:"buy",id}),"");
    step(s,catalog[id].time);
    const jet=s.units.find(u=>u.id===id);
    assert.equal(command(s,0,{type:"attack",ids:[jet.uid]}),"");
    if (contested) {
      for (const ahead of [100,175]) {
        const d=catalog.fighter;
        s.units.push({uid:s.nextUid++,id:"fighter",side:1,x:at(1,LINES[0]+ahead),y:d.altitude,
          hp:d.hp,maxHp:d.hp,cooldown:0,holding:false,moving:true});
      }
    }
    let returns=0;
    while(s.time<55 && jet.hp>0 && returns<2) {
      const prev=jet.returning;
      step(s,.1);
      if(jet.returning && !prev) returns++;
    }
    // A lone jet can escape once from the two interceptors, but cannot
    // complete two passes as it can against a bare first line.
    if (contested) assert.ok(returns<2,id);
    else assert.equal(returns,2,id);
    assert.equal(jet.hp>0,!contested,id);
  }
});

test("a pure air opening cannot strip even the unattended first line in three minutes",()=>{
  const run=require("./air-rush.cjs");
  for (const plan of ["rush","economy","escort"]) {
    const result=run(plan,"idle");
    assert.ok(result.built>=10);
    assert.equal(result.first,0);
    assert.ok(result.remaining>3000 && result.remaining<9000);
    assert.equal(result.base,7600);
  }
});

for (const side of [0,1]) {
  test("paratroopers take AA fire while descending, preserve damage and count as one squad, side "+side,()=>{
    for (const [defenses,expected] of [[["tank"],5],[["sam"],2],[["flakTower"],1],[["sam","flakTower"],0]]) {
      const s=Sim.create({ai:false,sandbox:true});
      const anchor=s.units.find(u=>u.side===side);
      s.units=[anchor];
      anchor.x=at(side,6100);
      anchor.cooldown=999;
      s.teams[side].energy=100;
      assert.equal(command(s,side,{type:"skill",id:"drop"}),"");
      const drop=s.teams[side].drop;
      assert.equal(Sim.armyCount(s,side),2);
      assert.equal(drop.units.length,5);
      assert.ok(drop.units.every(u=>Sim.targetClass(u)==="air"));
      const ids=new Set(drop.units.map(u=>u.uid));
      for (const [i,id] of defenses.entries()) {
        const d=catalog[id];
        s.units.push({ uid:s.nextUid++, id, side:1-side, x:at(side,6490+i*65), y:0,
          hp:d.hp,maxHp:d.hp,cooldown:0,holding:false,guard:true,moving:false });
      }
      step(s,drop.landAt-frame);
      assert.ok(!s.events.some(e=>e.type==="shot" && ids.has(e.uid)));
      assert.ok(!s.units.some(u=>u.squadId));
      assert.equal(Sim.front(s,side),anchor.x);
      const copy=JSON.parse(JSON.stringify(s));
      step(copy,frame);
      const landed=copy.units.filter(u=>u.squadId);
      assert.equal(landed.length,expected);
      assert.equal(copy.teams[side].drop,null);
      assert.equal(copy.teams[side].stats.losses,5-expected);
      assert.equal(copy.teams[1-side].kills,5-expected);
      assert.equal(Sim.armyCount(copy,side),expected ? 2 : 1);
      assert.ok(landed.every(u=>!ids.has(u.uid) && Sim.targetClass(u)==="inf" && !u.holding));
      if (expected===1) assert.ok(landed[0].hp>0 && landed[0].hp<landed[0].maxHp);
      assert.ok(Sim.report(copy).events.some(e=>e.text.includes(expected+"/5")));
    }
  });
}

test("a guest sees public balances but receives the complete time series and private orders only at the end",()=>{
  const s=match();
  assert.equal(command(s,0,{type:"buy",id:"mine",position:Sim.BUILD_MIN}),"");
  step(s,31);
  const guest=Sim.playerView(s,1);
  assert.equal(guest.economy[0].income,22);
  assert.equal(guest.economy[0].earned,31*12+27*10);
  assert.equal(guest.report,undefined);
  assert.equal(guest.teams[0].stats,undefined);
  s.teams[1].hp=0;
  step(s,frame);
  const result=Sim.playerView(s,1).report;
  assert.deepEqual(result.history.map(item=>item.time),[0,5,10,15,20,25,30,s.time]);
  assert.equal(result.teams[0].orders.mine,1);
  assert.equal(result.teams[0].spent,190);
  assert.equal(result.teams[0].earned,result.teams[0].gold+190-500);
});
