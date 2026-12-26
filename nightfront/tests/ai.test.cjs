const test = require("node:test");
const assert = require("node:assert/strict");

require("../app/src/main/assets/tactics.js");
require("../app/src/main/assets/sim.js");
const { Sim: sim, Tactics: tactics } = globalThis;
const names = ["简单", "中等", "困难", "精英", "噩梦"];
const match = (difficulty, ai = true) => sim.create({ difficulty, ai, seed: 84 });

test("five AI levels start with the same bases, budgets and troops as LAN players", () => {
  assert.deepEqual(sim.difficulties.map(d => d.name), names);
  assert(sim.difficulties.every(d => d.hint.trim()));
  const lan = match(1, false);
  for (const difficulty of names.keys()) {
    const s = match(difficulty);
    assert.equal(s.difficulty, difficulty);
    assert(s.ai);
    assert.deepEqual(s.teams, lan.teams);
    assert.deepEqual(s.units, lan.units);
    assert.deepEqual(s.supplyPlan, lan.supplyPlan);
  }
});

test("LAN disables purchases, attacks and tactical orders regardless of selected difficulty", () => {
  for (const difficulty of names.keys()) {
    const s = match(difficulty, false);
    const initial = s.units.map(u => [u.uid, u.x]);
    sim.step(s, 60);
    assert.equal(s.ai, null);
    assert.deepEqual(s.units.map(u => [u.uid, u.x]), initial);
    assert(s.units.every(u => u.line || u.holding));
    for (const team of s.teams) {
      assert.equal(team.gold, 500 + 60 * 12);
      assert.equal(team.energy, 60);
      assert.equal(team.queue.length, 0);
      assert.deepEqual(team.buyReady, {});
    }
  }
});

test("AI cannot read hidden garrisons, only nightmare considers the public economy", () => {
  for (const difficulty of names.keys()) {
    const ground = match(difficulty), air = match(difficulty);
    if (difficulty < 4) {
      air.teams[0].gold += 1500;
      air.teams[0].income = 200;
    }
    for (const u of air.units.filter(u => !u.side && !u.line)) {
      const d = sim.catalog.heli;
      Object.assign(u, { id: d.id, hp: d.hp, maxHp: d.hp, y: d.altitude });
    }
    for (let i = 0; i < 12; i++) {
      for (const s of [ground, air]) {
        sim.step(s, 1);
        assert(s.units.every(u => u.side || !sim.visible(s, 1, u)), "Fixture revealed enemy troops");
      }
      assert.deepEqual(air.ai, ground.ai, names[difficulty]);
      assert.deepEqual({ ...sim.playerView(air, 1), economy: null },
        { ...sim.playerView(ground, 1), economy: null }, names[difficulty]);
    }
    assert(Object.keys(ground.teams[1].buyReady).length > 0, "Expected purchase decisions under fog");
  }
});

test("higher levels can react to a scouted helicopter before it fires", () => {
  for (const difficulty of [2, 3, 4]) {
    const orders = spotted => {
      const s = match(difficulty);
      // Leave a short observation window before the fixed SAM opens fire.
      for (const u of s.units) u.cooldown = 10;
      const scout = s.units.find(u => !u.side && !u.line), d = sim.catalog.heli;
      Object.assign(scout, { id: d.id, hp: d.hp, maxHp: d.hp, y: d.altitude, cooldown: 99 });
      if (spotted) scout.x = sim.WIDTH - sim.LINES[0] - 100;
      sim.updateVision(s);
      assert.equal(sim.visible(s, 1, scout), spotted);
      sim.step(s, 6);
      return Object.keys(s.teams[1].buyReady);
    };
    const hidden = orders(false);
    assert(orders(true).some(id => !hidden.includes(id) && (sim.catalog[id].airOnly || sim.catalog[id].air > 1)),
      "Scouting aircraft did not trigger an air defense purchase");
  }
});

function contact(s,id,distance=250) {
  const d=sim.catalog[id];
  const u={uid:s.nextUid++,side:0,id,x:sim.WIDTH-sim.LINES[0]-distance,y:d.altitude,
    hp:d.hp,maxHp:d.hp,cooldown:100,holding:false,guard:true,moving:false};
  s.units.push(u);
  return u;
}

test("only nightmare anticipates expansion, all levels can identify a visible mixed column",()=>{
  for(const level of names.keys()){
    const s=match(level);
    s.teams[0].income=140;
    s.ai.buyAt=0;
    sim.step(s,1/30);
    assert.equal(s.ai.pressureUntil>s.time,level===4);
    const seen=match(level);
    seen.tick=60*30;
    seen.time=60;
    contact(seen,"carrier",100);
    contact(seen,"maus",100);
    sim.updateVision(seen);
    sim.step(seen,1/30);
    assert.ok(seen.ai.pressureUntil>seen.time,names[level]);
  }
});

test("nightmare rebuilds a depleted wave only on evidence of sustained production",()=>{
  for(const level of [3,4])for(const factories of [0,6]){
    const s=match(level);
    s.teams[0].income=100;
    for(let i=0;i<factories;i++)s.units.push({side:0,id:"factory",uid:s.nextUid++,
      x:310+i*80,y:0,stacks:1,hp:330,maxHp:330,cooldown:0});
    s.ai.buyAt=s.ai.waveAt=0;
    sim.step(s,1/30);
    const rebuild=level===4 && factories>0;
    assert.equal(s.ai.depthUntil>s.time,rebuild);
    if(rebuild){
      assert.ok(s.ai.reformUntil>s.time && s.ai.reformUntil<=s.time+70);
      assert.equal(s.ai.waveAt,s.time+2);
    }
  }
});

test("nightmare sustains a heavy column against rapid public expansion",()=>{
  const s=match(4);
  for(let i=0;i<120;i++){
    sim.command(s,0,{type:"buy",id:"mine"});
    sim.step(s,1);
  }
  const orders=s.teams[1].stats.orders;
  assert.ok(orders.mine>=19 && orders.factory>=10);
  assert.ok(orders.apocalypse && orders.maus && orders.carrier);
  assert.ok(sim.armyCount(s,1)>=15);
});

test("a single five-person squad does not trigger a mass response, two nearby squads do",()=>{
  const s=match(2);
  const group=s.nextUid;
  for(let i=0;i<5;i++)contact(s,"rifle",190+i*25).squadId=group;
  s.ai.buyAt=0;
  sim.step(s,1/30);
  assert.equal(s.ai.intel.mass,undefined);
  for(let i=0;i<4;i++)contact(s,"heavy",230+i*27).squadId=group+7;
  s.ai.buyAt=0;
  sim.step(s,1/30);
  assert.ok(s.ai.intel.mass>s.time);
});

test("a threatened line buys affordable infantry instead of waiting for a tank",()=>{
  for(const [gold,id] of [[55,"rifle"],[135,"rocket"]]) {
    const s=match(2);
    s.teams[1].gold=gold;
    contact(s,"tank",150);
    s.ai.buyAt=0;
    sim.step(s,1/30);
    assert.equal(s.teams[1].queue[0].id,id);
    assert.equal(s.teams[1].gold,gold-sim.catalog[id].cost);
    assert.ok(s.ai.reliefAt>s.time);
  }
});

test("the lower four commanders revisit their plans, drop stale territory and respond to a breach",()=>{
  const periods=[];
  for (const level of [0,1,2,3]) {
    const s=match(level);
    s.ai.buyAt=0;
    sim.step(s,1/30);
    periods.push(s.ai.reviewAt);
    assert.equal(s.ai.plan,level===0?"patrol":"combined");
    s.ai.advanceAt=-100;
    s.ai.reviewAt=s.ai.buyAt=0;
    sim.step(s,1/30);
    assert.equal(s.ai.plan,level===0?"combined":"siege");
    s.ai.progress=sim.WIDTH-sim.LINES[0];
    for(const u of s.units.filter(u=>u.side&&u.line===1))u.hp=0;
    sim.step(s,2);
    assert.equal(s.ai.line,2);
    assert.ok(s.ai.holdUntil>s.time && s.ai.advanceAt>0 && s.ai.progress<sim.LINES[0]);
    assert.equal(s.ai.plan,level===0?"patrol":level===1?"combined":"disrupt");
    assert.equal(s.ai.market,undefined);
  }
  assert.ok(periods.slice(1).every((p,i)=>p<periods[i]));
});

test("a due wave leaves a supply runner and a returning guard their orders",()=>{
  const s=match(2);
  const [guard,runner]=s.units.filter(u=>u.side && !u.line);
  const supply=sim.WIDTH/2;
  const order=(unit,position)=>sim.command(s,1,{type:"move",ids:[unit.uid],position});
  assert.equal(order(guard,sim.LINES[0]-400),"");
  assert.equal(order(runner,supply),"");
  s.supply={start:0,x:supply,y:0,kind:"gold",landAt:0,expiresAt:30,side:null,progress:0};
  Object.assign(s.ai,{buyAt:0,waveAt:-10,runnerKey:runner.uid,supplyOrder:0});
  sim.step(s,.1);
  assert.equal(runner.destination,supply);
  assert.ok(Number.isFinite(guard.destination));
  assert.ok(s.units.some(u=>u.side && !u.line && !u.holding && u.destination==null));
});

test("a scheduled attack leaves bombers on standby until ground contact",()=>{
  for (const level of names.keys()) {
    const s=match(level);
    const bomber=contact(s,"bomber",-150);
    Object.assign(bomber,{side:1,holding:true,guard:false});
    s.ai.buyAt=s.ai.waveAt=0;
    sim.step(s,.5);
    assert.equal(bomber.holding,true,names[level]);
    contact(s,"tank",250);
    sim.updateVision(s);
    s.ai.buyAt=0;
    sim.step(s,1/30);
    assert.equal(bomber.holding,false,names[level]);
  }
});

test("demolition squads follow a lead tank until it engages; distant reserves wait",()=>{
  const s=match(3);
  const tank=s.units.find(u=>u.side && u.id==="tank");
  const hold=(id,x)=>{
    const u=contact(s,id,0);
    Object.assign(u,{side:1,x,guard:false,holding:true});
    return u;
  };
  const infantry=hold("sapper",tank.x+440);
  const car=hold("ram",tank.x+530);
  s.ai.buyAt=0;
  s.ai.waveAt=300;
  s.teams[1].gold=0;
  const home=tank.x;
  for(let i=0;i<90;i++) {
    sim.step(s,.1);
    assert.ok(tank.x < infantry.x && tank.x < car.x);
  }
  assert.ok(tank.x < home-300 && infantry.x < home+200);
  const rear=hold("ram",tank.x+1500);
  const enemy=contact(s,"tank",0);
  enemy.x=tank.x-225;
  sim.step(s,.7);
  for(const u of [infantry,car]) {
    assert.ok(u.hp>0 && !u.holding && !u.guard && u.destination===undefined && u.moving);
  }
  assert.ok(rear.holding);
});

test("veteran AI counts scouted squads once and orders specialised counters before expansion",()=>{
  for(const [id,response] of [["sapper","prismTank"],["ram","hunter"]]) {
    const s=match(4);
    for(const u of s.units) u.cooldown=10;
    for(let n=0;n<2;n++) {
      const key=s.nextUid;
      for(let i=0;i<(sim.catalog[id].squad||1);i++) contact(s,id,180+n*80+i*12).squadId=key;
    }
    s.ai.buyAt=0;
    sim.step(s,.2);
    assert.equal(Object.keys(s.ai.raids).length,2);
    assert.equal(s.teams[1].queue[0].id,response);
    for(const u of s.units) if (!u.side && u.id===id) u.x=500;
    s.ai.buyAt=s.ai.waveAt=0;
    sim.step(s,.1);
    assert.equal(Object.keys(s.ai.raids).length,2);
    sim.step(s,50);
    assert.equal(Object.keys(s.ai.raids).length,0);
  }
});

test("losing part of an infantry squad does not count as a lost formation",()=>{
  const s=match(3);
  const group=s.nextUid;
  const squad=Array.from({length:5},(_,i)=>{
    const u=contact(s,"rifle",-200-i*30);
    Object.assign(u,{side:1,squadId:group});
    return u;
  });
  for (let i=0;i<4;i++) squad[i].hp=0;
  sim.step(s,1/30);
  assert.equal(s.ai.lostGroups||0,0);
  squad[4].hp=0;
  sim.step(s,1/30);
  assert.equal(s.ai.lostGroups,1);
});

test("AI tanks receive the same damage and reload on the same clock as human tanks", () => {
  function exchange(s) {
    s.units = s.units.filter(u => u.id === "tank");
    for (const u of s.units) u.x = sim.WIDTH / 2 + (u.side ? 90 : -90);
    sim.step(s, 1);
    return s.units.filter(u => u.id === "tank").map(u => [u.hp, u.cooldown]);
  }
  const human = exchange(match(1, false));
  assert(human[0][0] < sim.catalog.tank.hp && human[0][1] > 0);
  assert.deepEqual(human[0], human[1]);
  for (const difficulty of names.keys()) assert.deepEqual(exchange(match(difficulty)), human);
});

// Track payments and cooldowns through the public queue, without consulting AI plans.
function audit(s) {
  const team = s.teams[1];
  const paid = new Set(), cooldowns = {}, skills = {};
  let gold = team.gold;
  return function advance() {
    const previous = s.seq, income = team.income;
    const head = team.queue[0], remaining = head?.left;
    const rate = sim.productionRate(s, 1);
    sim.step(s, 1 / 30);
    if (s.tick % 30 === 0) gold += income;
    for (const e of s.events) {
      if (e.seq <= previous || e.side !== 1) continue;
      if (e.type === "sell" || (e.type === "supply" && e.kind === "gold")) gold += e.amount;
    }
    const orders = team.queue.filter(q => !paid.has(q));
    for (const order of orders) {
      paid.add(order);
      const d = sim.catalog[order.id];
      assert((cooldowns[d.id] || 0) <= s.time, "AI bought a card before its cooldown ended");
      assert.equal(order.time, d.time);
      gold -= d.cost;
      cooldowns[d.id] = team.buyReady[d.id];
      assert(Math.abs(cooldowns[d.id] - s.time - d.cooldown) < 1e-8);
    }
    assert.equal(team.gold, gold, names[s.difficulty] + " gold at " + s.time);
    assert(gold >= 0);
    assert.deepEqual(team.buyReady, cooldowns);
    if (remaining > rate / 30 + 1e-8) {
      assert.equal(team.queue[0]?.id, head.id);
      assert(Math.abs(team.queue[0].left - remaining + rate / 30) < 1e-8);
    }
    for (const [id, d] of Object.entries(tactics.skills)) {
      const ready = id === "strike" ? team.strikeReadyAt : team.skillReadyAt[id];
      if (ready === (skills[id] || 0)) continue;
      assert((skills[id] || 0) <= s.time, "AI cast a skill on cooldown");
      assert(Math.abs(ready - s.time - d.cooldown) < 1e-8);
      skills[id] = ready;
    }
    let mines = 0, factories = 0;
    for (const u of s.units) {
      if (u.side !== 1) continue;
      const d = sim.catalog[u.id];
      if (!u.line && !(u.stacks > 1)) assert.equal(u.maxHp, d.hp);
      assert(u.hp <= u.maxHp);
      if (u.empUntil > s.time) continue;
      if (u.id === "mine") mines += u.stacks;
      if (u.id === "factory") factories += u.stacks;
    }
    assert.equal(team.income, sim.incomeFor(mines, factories));
    assert.equal(sim.productionRate(s, 1), sim.rateFor(factories));
    return orders;
  };
}

function observe(difficulty) {
  const s = match(difficulty), advance = audit(s);
  const seen = new Set(), advancing = new Set(), fresh = new Set(), deployments = [];
  let firstAttack, recruits = 0;
  while (s.winner == null && s.time < 120) {
    const orders = advance();
    if (firstAttack) recruits += orders.filter(q => sim.catalog[q.id].speed).length;
    // One runner taking a supply crate is not an assault. Count whole squads once.
    for (const u of s.units) {
      if (!u.side || !sim.catalog[u.id].speed) continue;
      const key = sim.unitKey(u);
      if (firstAttack && !seen.has(key) && u.holding) fresh.add(key);
      seen.add(key);
      if (u.holding || u.guard || u.destination != null || advancing.has(key)) continue;
      advancing.add(key);
      deployments.push([s.time, u.id]);
    }
    if (!firstAttack && advancing.size >= 2) firstAttack = s.time;
  }
  const replay = match(difficulty);
  sim.step(replay, s.time);
  assert.deepEqual(replay, s, "Same seed produced a different match at " + names[difficulty]);
  const reinforced = [...fresh].some(key => advancing.has(key));
  return { firstAttack, deployments, recruits, reinforced };
}

test("five seeded AI strategies respect the normal economy and reinforce their assaults", () => {
  const results = names.map((_, difficulty) => observe(difficulty));
  assert(results.every(r => r.firstAttack));
  const strategies = results.map(r => JSON.stringify(r.deployments));
  assert.equal(new Set(strategies).size, names.length);
  const waves = results.map(r => new Set(r.deployments.map(([time]) => time)).size);
  assert(waves[4] > waves[0], "Nightmare should send more waves than beginner");
  for (const r of results.slice(2)) {
    assert(r.recruits >= 2, "High difficulty stopped recruiting after the opening assault");
    assert(r.reinforced, "Newly recruited units never joined the assault");
  }
});

test("nightmare samples the best current plan with 90% probability, otherwise the runner-up", () => {
  let best = 0;
  for (let i = 1; i <= 1000; i++) {
    const s = sim.create({ difficulty:4, seed: Math.imul(i,0x9e3779b9) >>> 0 });
    s.ai.buyAt = 0;
    sim.step(s,1/30);
    const { scores, plan } = s.ai;
    const sorted = Object.keys(scores).sort((x,y) => scores[y] - scores[x]);
    assert.equal(sorted[0],s.ai.best);
    if (plan === sorted[0]) best++;
    else assert.equal(plan, sorted[1]);
  }
  assert.ok(best >= 870 && best <= 930, "unexpected top decision count: " + best);
});

test("nightmare reviews income deficits, scouted formations and a lost defensive line", () => {
  const s = match(4);
  const assess = () => {
    s.ai.reviewAt = s.ai.buyAt = 0;
    sim.step(s,1/30);
    return s.ai.scores;
  };
  const normal = assess();
  s.teams[0].income += 80;
  assert.ok(assess().combined > normal.combined);
  s.teams[0].income -= 80;
  const scout = s.units.find(u => !u.side && !u.line);
  Object.assign(scout, { id:"carrier", y:sim.catalog.carrier.altitude, cooldown:30,
    x:sim.WIDTH-sim.LINES[0]-120 });
  const air = assess();
  assert.ok(air.wings > normal.wings);
  assert.equal(s.ai.best,"wings");
  const before = s.ai.reviewAt;
  for (const u of s.units) if (u.side && u.line === 1) u.hp = 0;
  sim.step(s,1);
  assert.equal(s.teams[1].line, 2);
  assert.ok(s.ai.reviewAt > before, "falling back requires an immediate review");
  assert.equal(s.ai.best, "disrupt");
});

test("a cash surplus funds merged production without starving the mobile army", () => {
  for (const level of [3, 4]) {
    const s = match(level);
    // Stress the surplus, idle queue and full-army branches with excess cash.
    s.teams[1].gold += 10000;
    const advance = audit(s);
    const ordered = { mine: 0, factory: 0 };
    let troops = 0;
    while (s.time < 90 && s.winner === null) {
      for (const { id } of advance()) {
        if (id in ordered) ordered[id]++;
        if (sim.catalog[id].speed) troops++;
      }
      for (const id of Object.keys(ordered)) {
        const built = s.units.filter(u => u.side && u.id === id).reduce((n,u) => n + u.stacks, 0);
        assert.equal(built + s.teams[1].queue.filter(q => q.id === id).length, ordered[id]);
      }
    }
    assert.ok(ordered.mine >= 5 && ordered.factory >= 3 && s.teams[1].stats.merged >= 4);
    assert.ok(troops >= 6);
  }
});

for (const level of [3, 4]) {
  test(names[level] + " keeps a reserve and recovers from a lost attack and damaged industry", () => {
    const s = match(level);
    const own = () => s.units.filter(u => u.side === 1);
    const advancing = u => sim.catalog[u.id].speed && !u.holding && !u.guard &&
      u.destination == null && !u.returning;
    const tank = { ...s.units.find(u => !u.side && u.id === "tank") };
    sim.step(s, 42);
    assert(own().some(u => u.id === "factory"));
    assert(own().some(u => !sim.catalog[u.id].speed && sim.catalog[u.id].damage));
    assert(own().some(advancing));
    assert(own().some(u => sim.catalog[u.id].speed && !advancing(u) &&
      Math.abs(u.x - (sim.WIDTH - sim.LINES[0])) < 740));

    // Destroy the attack, front line and finished industry in one tick.
    // Keep reserves, outstanding orders, remaining funds and normal income.
    for (const u of own()) if (u.line === 1 || (!u.line && !sim.catalog[u.id].speed) || advancing(u)) u.hp = 0;
    const raider = { ...tank, uid: s.nextUid++, x: sim.WIDTH-sim.LINES[1]-170, guard: true, holding: false, cooldown: 8 };
    s.units.push(raider);
    const existing = new Set(s.units);
    sim.step(s, 1);
    assert.equal(s.teams[1].line, 2);
    assert(s.teams[1].income <= 22);
    assert(own().every(u => !advancing(u)));
    let renewed = false;
    for (let i = 0; i < 70 && s.winner === null; i++) {
      sim.step(s, 1);
      if (raider.hp <= 0 && own().some(u => !existing.has(u) && advancing(u))) renewed = true;
    }
    assert(raider.hp <= 0 && s.teams[1].hp > 0, "Raid should be repelled");
    assert(own().some(u => u.id === "mine") && own().some(u => u.id === "factory"));
    assert(renewed, "New troops must resume attacking after the emergency");
  });
}
