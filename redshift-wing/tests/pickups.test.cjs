const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const scripts = [...fs.readFileSync(path.join(root, "index.html"), "utf8")
  .matchAll(/<script src="([^"]+)"/g)].map(m => fs.readFileSync(path.join(root, m[1]), "utf8"));

function game(modelIndex, kills) {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, {addEventListener(){}, replaceChildren(){}, append(){}, firstChild:{focus(){}}, getContext(){return {};}});
      return elements.get(id);
    },
    querySelectorAll(){return [];}, addEventListener(){}
  };
  const context = vm.createContext({document, window:{addEventListener(){}}, performance,
    requestAnimationFrame(){}, assert, modelIndex, kills});
  // The headless harness uses the real simulation, input mapping and pickup collision.
  context.document.createElement = () => ({getContext(){return {}}});
  const run = code => vm.runInContext(code, context);
  for (const code of scripts) {
    if (code.includes("const Art =")) run("const Art={colors:['red','blue']};");
    else if (code.includes("const Sound =")) run("const Sound={effect(){},music(){},wake(){}};");
    else run(code);
  }
  run(`
    keyboardCount=2; selectedFrames[1]=modelIndex; start(); bossKills=kills;
    const p=players[1], other=players[0], dt=.001;
    function target(x,y){
      return {x,y,stationY:y,onScreen:0,base:x,phase:0,age:0,fire:999,r:12,hp:500,pattern:["aim"],volley:0};
    }
    function pickup(kind){
      const d={kind,x:p.x,y:p.y,base:p.x,age:0};
      drops.push(d);update(dt,[]);
      assert(!drops.includes(d));assert.equal(Object.keys(other.ammo).length,0);
    }`);
  return run;
}

const types = ["overdrive","spread","lance","seeker","repair","core","mine","arc","powerModule","supportModule"];
for (const modelIndex of [0,1,2]) for (const kills of [0,2]) {
  for (const kind of types) test(`modelIndex ${modelIndex+1}, equipment level ${kills+1}: ${kind}`, () => {
    const run = game(modelIndex,kills);
    if (types.indexOf(kind)<4) {
      run(`upgrades.lanes=1;upgrades.power=2;upgrades.rate=15;
        const kind="${kind}";pickup(kind);
        assert.equal(p.ammo[kind].time,9);shots=[];
        update(dt,[]);const salvo=shots.filter(s=>s.x>450);
        const ammo=ammoPods[kind],base=guns[modelIndex];
        const counts={overdrive:[3,4,6],spread:[3,5,7],lance:[2,2,3],seeker:[2,3,5]};
        assert.equal(salvo.length,counts[kind][modelIndex]+1);
        assert.equal(salvo[0].damage,base.damage+2+ammo.power+kills);
        assert.equal(p.ammo[kind].fire,frames[modelIndex].interval/(1+(15+ammo.rate+5*kills)/100));
        const expected=kind==="spread"||kind==="overdrive"?base.kind:kind;
        assert(salvo.every(s=>s.kind===expected));
        if(kind==="lance"){
          const shot=salvo[0], victims=[18,42].map(d=>target(shot.x,shot.y-d));
          enemies=victims;advanceShot(shot,.09);
          assert(victims.every(e=>e.hp===500-shot.damage));enemies=[];
        }else if(kind==="seeker"){
          const shot=salvo[0],vx=shot.vx;enemies=[target(shot.x+110,shot.y-70)];
          advanceShot(shot,.04);assert.notEqual(shot.vx,vx);enemies=[];
        }else if(kind==="spread"){
          assert(salvo[0].vx<0&&salvo[counts.spread[modelIndex]-1].vx>0);
        }
        pickup(kind);assert.equal(p.ammo[kind].time,9);p.ammo[kind].time=.0001;update(dt,[]);
        assert.equal(Object.keys(p.ammo).length,0);`);
    } else if(kind==="repair") {
      run(`p.hp=1;pickup("repair");assert.equal(p.hp,Math.min(p.maxHp,3+kills));
        p.hp=p.maxHp;p.armor=0;pickup("repair");assert.equal(p.armor,Math.min(frames[modelIndex].armor,1+kills));`);
    } else if(kind==="core") {
      run(`p.signatureCd=4;pickup("core");
        assert(p.shield);assert.equal(p.signatureCd,0);
        p.guard=0;hit(p,6);assert(!p.shield);assert.equal(p.hp,p.maxHp);
        assert.equal(p.armor,frames[modelIndex].armor);assert.equal(p.guard,.7+.25*Math.log2(1+kills));`);
    } else if(kind==="mine") {
      run(`pickup("mine");assert.equal(devices.length,0);
        enemies=[target(250,100),target(60,100)];update(dt,[]);
        const d=devices.find(d=>d.kind==="mine");assert.equal(d.target,enemies[0]);
        enemies[0].x+=120;advanceDevices(.79);assert.equal(d.x,enemies[0].x);
        assert.equal(enemies[0].hp,500);advanceDevices(.02);
        assert.equal(enemies[0].hp,482-kills);assert.equal(enemies[1].hp,500);`);
    } else if(kind==="powerModule") {
      run(`enemies=[target(p.x,p.y-100)];pickup("powerModule");
        if(modelIndex===0){assert.equal(p.phase,2+.2*Math.log2(1+kills));assert(p.guard>=p.phase);}
        if(modelIndex===1)assert.equal(enemies[0].hp,492-kills);
        if(modelIndex===2){const missiles=shots.filter(s=>s.kind==="seeker");
          assert.equal(missiles.length,6);assert(missiles.every(s=>s.damage===5+kills));}
        assert.equal(p.signatureCd,0);`);
    } else if(kind==="supportModule") {
      run(`keys.add("ArrowRight");p.armor=0;pickup("supportModule");
        if(modelIndex===0){assert(p.dash>0);assert.equal(p.dashX,1);assert.equal(p.dashY,0);}
        if(modelIndex===1)assert.equal(p.armor,1+kills);
        if(modelIndex===2){const rails=shots.filter(s=>s.kind==="lance");
          assert.equal(rails.length,3);assert(rails.every(s=>s.damage===7+kills));}
        assert.equal(p.signatureCd,0);`);
    } else {
      run(`enemies=[50,140,235,330].map(offset=>target(p.x,p.y-offset));pickup("arc");
        assert(devices.some(d=>d.kind==="arc"));
        [10,8,6,4].forEach((damage,i)=>assert.equal(enemies[i].hp,500-damage-kills));`);
    }
  });
  test(`modelIndex ${modelIndex+1}, equipment level ${kills+1}: signature`,()=>{
    game(modelIndex,kills)(`keys.add("Comma");movePlayer(p,dt,[]);assert(p.signatureCd>0);
      const cooldown=p.signatureCd;movePlayer(p,dt,[]);assert(p.signatureCd<cooldown);
      if(modelIndex===2){
        assert.equal(fronts.length,2);assert(fronts.every(f=>f.kind==="sweepWall"));
        enemies=[target(p.x+22,p.y-90),target(p.x-22,p.y+90),target(p.x+22,p.y-108)];
        hazards=[{x:p.x+22,y:p.y+90},{x:p.x-22,y:p.y-100}];advanceFronts(.05);
        assert.equal(enemies[0].hp,492-kills);assert.equal(enemies[1].hp,492-kills);
        assert.equal(enemies[2].hp,500);assert.equal(hazards.length,1);
      }else if(modelIndex===1){
        assert.equal(p.emitter.kind,"vburst");for(let i=0;i<70;i++)advanceEmitters(.01);
        assert.equal(fronts.length,3);
        enemies=[target(p.x,p.y-114),target(p.x-176,p.y-22),target(p.x+196,p.y-22)];
        hazards=[{x:p.x+176,y:p.y-22},{x:p.x+190,y:p.y-22}];advanceFronts(.001);
        assert.equal(enemies[0].hp,500-3*(5+kills));assert.equal(enemies[1].hp,enemies[0].hp);
        assert.equal(enemies[2].hp,500);assert.equal(hazards.length,1);
      }else{
        assert.equal(p.emitter.kind,"sunbeam");enemies=[target(p.x-66,100),target(p.x+66,100),target(p.x+80,100)];
        for(let i=0;i<241;i++)advanceEmitters(1/60);
        assert.equal(enemies[0].hp,500-100-16*kills);assert.equal(enemies[1].hp,enemies[0].hp);
        assert.equal(enemies[2].hp,500);assert(!p.emitter);
      }`);
  });
}

test("shield blocks a whole hit, armor reduces hull damage before wear and repairs restore mitigation",()=>{
  game(2,0)(`
    p.guard=0;p.shield=true;hit(p,100);
    assert(!p.shield);assert.equal(p.hp,10);assert.equal(p.armor,6);
    hit(p,100);assert.equal(p.hp,10);assert.equal(p.armor,6);
    p.guard=0;hit(p,5);assert.equal(p.hp,8);assert.equal(p.armor,5);
    p.guard=0;hit(p,1);assert.equal(p.hp,7.5);assert.equal(p.armor,4);
    p.regen=6.99;movePlayer(p,.02,[]);assert.equal(p.armor,5);
    p.guard=0;hit(p,1);assert.equal(p.hp,7);
    p.armor=0;p.guard=0;hit(p,7);assert.equal(p.hp,0);assert.equal(p.armor,0);
  `);
});

test("main guns keep distinct opening and full-lane firepower against bosses and groups",()=>{
  for(const lanes of [0,9]){
    const results=[0,1,2].map(frame=>game(frame,0)(`
      upgrades.lanes=${lanes};p.x=450;p.y=470;
      function measure(offsets,r){
        shots=[];p.fire=0;
        enemies=offsets.map(dx=>({...target(450+dx,100),r,hp:100000}));
        // Fire for 18 seconds, then let rounds in flight reach the targets.
        for(let tick=0;tick<1200;tick++){
          if(tick<1080)movePlayer(p,1/60,[]);
          shots=shots.filter(s=>advanceShot(s,1/60));
        }
        return enemies.reduce((total,e)=>total+100000-e.hp,0);
      }
      [measure([0],58),measure([-100,-50,0,50,100],24)];
    `));
    const [light,medium,heavy]=results;
    assert(medium[0]>light[0]*1.2);
    assert(heavy[0]>medium[0]*1.2);
    assert(medium[1]>Math.max(light[1],heavy[1]));
  }
});

test("Falcon threads a narrow gap and Kite fragments damage neighboring aircraft",()=>{
  game(0,0)(`
    fireWeapon(p);assert.equal(shots.length,1);assert.equal(shots[0].vx,0);
    p.guard=0;const original=p.hp;
    const orb={kind:"bossOrb",x:p.x+6,y:p.y,vx:0,vy:0};
    assert(advanceHostile(orb,0));assert.equal(p.hp,original);
    p.frame=1;assert(!advanceHostile(orb,0));assert(p.hp<original);
    shots=[];fireWeapon(p);assert.equal(shots.length,2);
    const s=shots[0];enemies=[target(s.x,s.y-15),target(s.x+65,s.y-15),target(s.x+100,s.y-15)];
    s.damage=5;advanceShot(s,.04);
    assert.deepEqual(enemies.map(e=>e.hp),[495,497,500]);
  `);
});

test("Kite lances hit both targets on the far centerline", () => {
  game(1,0)(`
    p.y=510;pickup("lance");update(dt,[]);
    const volley=shots.filter(s=>s.kind==="lance");
    assert.equal(volley.length,2);
    enemies=[target(p.x,310),target(p.x,40)];
    for(let i=0;i<80;i++)volley.forEach(s=>advanceShot(s,1/120));
    assert(enemies.every(e=>e.hp===494));
  `);
});

for(const frame of [0,1,2])test("rank 27 signature damage and coverage: "+frame,()=>{
  game(frame,9)(`
    mission="endless";prepareLevel(26);activateBarrage(p);
    const foe=target(p.x,p.y-150);foe.hp=2000;enemies=[foe];
    if(modelIndex===0){
      foe.x+=95;
      for(let i=0;i<331;i++)advanceEmitters(1/60);
      assert.equal(foe.hp,2000-1384);assert.equal(p.emitter,null);
    }else{
      foe.x+=modelIndex===1?235:60;
      hazards=[{x:foe.x,y:foe.y}];
      for(let i=0;i<120;i++){advanceEmitters(1/60);advanceFronts(1/60);}
      assert.equal(foe.hp,2000-(modelIndex===1?168:119));
      assert.equal(hazards.length,0);
    }
  `);
});

test("stored arcs ignore offscreen and distant targets, then discharge once each",()=>{
  game(1,0)(`
    pickup("arc");pickup("arc");
    enemies=[target(p.x,-50),target(40,40)];update(dt,[]);
    assert.equal(devices.length,0);assert.equal(p.pendingWeapons.length,2);
    const foe=target(p.x+90,p.y-100);enemies.push(foe);update(dt,[]);
    assert.equal(foe.hp,480);assert.equal(p.pendingWeapons.length,0);
    update(dt,[]);assert.equal(foe.hp,480);
  `);
});

test("field weapons scale with the release rank and allocate distinct live targets",()=>{
  game(1,0)(`
    for(const [modeName,rank,tier] of [
      ["campaign",1,0],["campaign",2,1],["campaign",3,2],
      ["endless",3,0],["endless",4,1],["endless",9,1],["endless",10,2],["endless",22,3]
    ]){
      mission=modeName;prepareLevel(rank-1);devices=[];
      enemies=Array.from({length:12},(_,i)=>target(30+i*60,100));p.x=30;p.y=405;
      pickup("mine");
      assert.equal(new Set(devices.map(d=>d.target)).size,1+tier);
      assert.equal(devices.length,1+tier);
      p.y=350;pickup("arc");
      assert.equal(enemies.filter(e=>e.hp<500).length,Math.min(12,4+2*tier+tier*(tier-1)));
    }
    mission="endless";prepareLevel(0);enemies=[];devices=[];
    p.x=100;p.y=470;pickup("arc");prepareLevel(3);
    enemies=[target(100,170),target(275,170)];update(dt,[]);
    assert.equal(enemies[0].hp,480);assert.equal(enemies[1].hp,484);
    enemies=[target(300,100)];devices=[];pickup("mine");assert.equal(devices.length,1);
  `);
});

test("rank 63 arc branches recursively, and a lone boss takes one field hit",()=>{
  game(2,20)(`
    mission="endless";prepareLevel(62);upgrades.power=44;upgrades.lanes=35;
    p.x=450;p.y=470;
    const hub=target(450,250);
    enemies=[hub,target(250,250),target(650,250),target(450,50),target(320,150),target(580,150),target(80,250)];
    pickup("arc");
    const links=devices.find(d=>d.kind==="arc").segments;
    assert.equal(links.filter(link=>link.from===links[0].to).length,5);
    assert(links.some(link=>link.to.depth===3));
    assert.equal(enemies[6].hp,370);assert.equal(hub.hp,350);assert(enemies.slice(1,6).every(e=>e.hp===360));
    enemies=[hub];pickup("mine");advanceDevices(.81);
    assert.equal(hub.hp,8);
  `);
});

for(const frame of [0,1,2])test("rank 21 moves seeker drops to a three-second signature magazine: "+frame,()=>{
  game(frame,6)(`
    mission="endless";prepareLevel(19);ammoBag=["seeker"];dropAmmo(20,30);
    assert.equal(drops.pop().kind,"seeker");activateBarrage(p);assert.equal(shots.length,0);
    ammoBag=["seeker"];prepareLevel(20);
    for(let i=0;i<18;i++)dropAmmo(20,30);
    assert(drops.every(d=>d.kind!=="seeker"));
    p.emitter=null;p.signatureCd=0;upgrades.lanes=4;upgrades.power=7;
    activateBarrage(p);activateBarrage(p);
    assert.equal(p.ammo.seeker.time,3);movePlayer(p,dt,[]);
    assert.equal(shots.length,[2,3,5][modelIndex]+4);
    assert(shots.every(s=>s.kind==="seeker"&&s.damage===guns[modelIndex].damage+14));
    assert(modelIndex===2?fronts.length>0:p.emitter.kind===signatureKinds[modelIndex]);
    shots=[];equipMagazine(p,"lance");
    for(let i=0;i<179;i++)movePlayer(p,1/60,[]);
    assert(shots.filter(s=>s.kind==="seeker").length>9);
    assert(shots.some(s=>s.kind==="lance"));assert(p.ammo.seeker);
    movePlayer(p,1/60,[]);assert(!p.ammo.seeker);
  `);
});

for(const frame of [0,1,2])test("seeker cooldown survives core resets and is per pilot: "+frame,()=>{
  game(frame,6)(`
    mission="endless";prepareLevel(20);
    function tick(seconds){
      for(let i=0;i<seconds*60;i++){movePlayer(p,1/60,[]);movePlayer(other,1/60,[]);advanceEmitters(1/60);}
    }
    activateBarrage(p);
    assert.equal(p.seekerCd,18);
    tick(2);pickup("core");
    assert.equal(p.signatureCd,0);assert(p.ammo.seeker.time<1.01);
    tick(2);assert(!p.ammo.seeker);tick(4);activateBarrage(p);assert(!p.ammo.seeker);tick(2);
    tick(7);pickup("core");activateBarrage(p);
    assert(p.signatureCd>0);assert(p.seekerCd>0);assert(!p.ammo.seeker);
    activateBarrage(other);assert.equal(other.ammo.seeker.time,3);
    tick(1);assert.equal(p.seekerCd,0);assert(!p.ammo.seeker);
    tick(9);pickup("core");activateBarrage(p);
    assert.equal(p.ammo.seeker.time,3);assert.equal(p.seekerCd,18);
  `);
});

for(const [type,lastRank] of [["endless",9],["campaign",5]]){
  test(type+" lane reward odds, final eligible rank and cumulative cap",()=>{
    game(1,2)(`
      mission="${type}";prepareLevel(${lastRank}-1);
      Math.random=()=>.3;offerUpgrades();assert(!offers.some(o=>o.key==="lanes"));
      Math.random=()=>.299;upgrades.lanes=8;offerUpgrades();
      assert.equal(offers[0].key,"lanes");assert.equal(offers[0].value,1);
      selectUpgrade(0);assert.equal(upgrades.lanes,9);
      prepareLevel(${lastRank}-1);offerUpgrades();assert(!offers.some(o=>o.key==="lanes"));
      upgrades.lanes=2;prepareLevel(${lastRank});Math.random=()=>0;offerUpgrades();
      assert.equal(new Set(offers.map(o=>o.key)).size,3);
      assert(!offers.some(o=>o.key==="lanes"));assert.equal(upgrades.lanes,2);
    `);
  });
}

test("complete supply bags give the intended item shares",()=>{
  game(0,0)(`
    for(let i=0;i<100;i++)strike({...target(450,100),hp:1,heavy:true},1);
    const count=kind=>drops.filter(d=>d.kind===kind).length;
    assert.equal(drops.length,100);assert.equal(count("seeker"),4);
    assert.equal(count("arc"),15);assert.equal(count("mine"),15);
    drops=[];for(let i=0;i<10;i++)dropAmmo(300,100);
    assert.equal(count("seeker"),1);
    for(const kind of ["spread","lance","overdrive"])assert.equal(count(kind),2);
    for(const kind of Object.keys(elements))assert.equal(count(kind),1);
  `);
});

test("late endless ranks increase ordinary fighter durability and actual hit damage",()=>{
  game(0,0)(`
    mission="endless";
    for(const [rank,hp,damage] of [[25,54,3],[30,91,5],[40,164,8],[60,327,12]]){
      prepareLevel(rank-1);assert.equal(enemyMaxHp(false,false),hp);
      p.guard=0;p.armor=0;p.hp=20;incomingHit(p);assert.equal(p.hp,20-damage);
    }
  `);
});

test("endless bosses rotate opening skills, telegraph, fire each wave and recover",()=>{
  game(2,0)(`
    mission="endless";
    for(const [rank,kind,count] of [[3,"chevron",50],[6,"spiral",90],[9,"gate",80],[12,"chevron",50],[21,"chevron",220],[24,"spiral",360],[27,"gate",240]]){
      prepareLevel(rank-1);enemies=[];hazards=[];deploy(true);
      const boss=enemies[0];boss.y=100;enemyVolley(boss,p);
      assert.equal(boss.sustained.kind,kind);
      const spec=boss.sustained.spec;
      advanceSustained(boss,spec.windup-.01);assert.equal(hazards.length,0);
      advanceSustained(boss,.02);assert.equal(hazards.length,count/spec.rounds);
      advanceSustained(boss,spec.duration);assert.equal(hazards.length,count);
      assert(!boss.sustained);assert.equal(boss.fire,spec.recovery);
    }
    prepareLevel(59);p.guard=0;p.armor=6;p.hp=20;
    incomingHit(p);assert.equal(p.hp,15.2);assert.equal(p.armor,5);
  `);
});

test("boss barrages overlap on screen and cycle despite the escort fire budget",()=>{
  for(const rank of [21,24,27]){
    const peak=game(2,0)(`
      mission="endless";prepareLevel(${rank}-1);spawnIn=99;deploy(true);
      const boss=enemies[0];boss.y=100;boss.hp=boss.max=1e7;
      players.forEach(p=>p.guard=99);
      volleyDelay=99;
      let peakVisible=0;
      for(let frame=0;frame<720;frame++){
        update(1/60,[]);
        const visible=hazards.filter(b=>b.kind==="bossOrb"&&b.x>=0&&b.x<=900&&b.y>=0&&b.y<=600);
        peakVisible=Math.max(peakVisible,visible.length);
      }
      assert(boss.volley>=3);assert(peakVisible>=70);peakVisible;
    `);
    console.log("rank",rank,"peak visible boss orbs",peak);
  }
});

test("patrols and sentries hold, then charge a fixed point and explode without loot",()=>{
  for(const heavy of [false,true])game(2,0)(`
    mission="endless";wave=2;deploy();
    const foe=enemies.find(e=>e.heavy===${heavy});enemies=[foe];spawnIn=999;
    for(let i=0;i<1800;i++)flyEnemy(foe,1/60);
    assert.equal(foe.y,foe.stationY);
    p.x=foe.x;p.y=450;other.hp=0;p.guard=0;p.armor=0;
    foe.onScreen=29.8;foe.fire=99;update(.1,[]);assert(!foe.combo);
    update(.11,[]);assert(foe.combo.dive);
    const origin=foe.y;advanceCombo(foe,.5);assert.equal(foe.y,origin);
    const before=p.hp,points=score,loot=drops.length;
    for(let i=0;i<240&&foe.hp>0;i++)advanceCombo(foe,1/60);
    assert.equal(foe.hp,0);assert.equal(p.hp,before-.6);
    assert.equal(score,points);assert.equal(drops.length,loot);
  `);
});
test("living boss holds endless rank beyond the timer and never self-destructs",()=>{
  game(2,0)(`
    mission="endless";prepareLevel(2);deploy(true);
    const boss=enemies[0];boss.y=100;boss.hp=boss.max=1e7;
    players.forEach(p=>p.guard=99);spawnIn=999;
    for(let i=0;i<2100;i++)update(1/60,[]);
    assert(enemies.includes(boss));assert.equal(level,2);assert(!boss.combo?.dive);
    assert(boss.volley>1);
  `);
});

test("sustained boss hits punish trading while shields and armor still work",()=>{
  game(2,9)(`
    mission="endless";prepareLevel(26);players=[p];deploy(true);
    const boss=enemies[0];boss.y=100;boss.pattern=["spiral"];
    enemyVolley(boss,p);advanceSustained(boss,1.21);
    const orb=hazards[0];assert(orb.boss);
    function impact(){advanceHostile({...orb,x:p.x,y:p.y},0);}
    p.guard=0;p.shield=true;p.maxHp=p.hp=78;
    impact();assert.equal(p.hp,78);assert.equal(p.armor,6);assert(!p.shield);
    p.guard=0;
    for(let tick=0;tick<360;tick++){
      movePlayer(p,1/60,[]);
      if(tick%12===0)impact();
    }
    assert.equal(p.hp,30.8);assert.equal(p.armor,0);
    for(const pattern of ["missile","fan","wheel"]){
      hazards=[];boss.pattern=[pattern];enemyVolley(boss,p);
      assert(hazards.length&&hazards.every(b=>b.boss));
    }
    p.hp=78;p.guard=0;boss.pattern=["laser"];enemyVolley(boss,p);
    advanceBeam(boss,1.05);assert.equal(p.hp,70);assert.equal(p.guard,.75);
  `);
});

test("challenge bosses respect the approach time and still arrive without kills",()=>{
  for(let rank=1;rank<=10;rank++)for(const fastClear of [false,true])game(2,0)(`
    prepareLevel(${rank}-1);spawnIn=90;sectorKills=${fastClear}?10+level*2:0;
    if(level===9){
      elapsed=8;update(.01,[]);assert.equal(bossArrival,null);
      sectorKills=${fastClear}?100:0;
      elapsed=35.9;update(.05,[]);assert.equal(bossArrival,null);
      if(!${fastClear}){
        elapsed=45.9;update(.05,[]);assert.equal(bossArrival,null);
      }
      elapsed=${fastClear}?36:46;
    }else elapsed=${fastClear}?8:20+1.5*level;
    update(.01,[]);assert(!bossSent);
    assert.equal(bossArrival,elapsed+4);spawnIn=0;
    for(let i=0;i<79;i++)update(.05,[]);
    assert(!bossSent);assert.equal(enemies.length,0);
    update(.051,[]);update(.01,[]);assert(bossSent);
    assert.equal(enemies.filter(e=>e.boss).length,level===9?2:1);
  `);
});

test("final challenge keeps deploying supply carriers until the warning",()=>{
  game(0,9)(`
    mission="campaign";prepareLevel(9);wave=2;sectorKills=59;
    elapsed=38;spawnIn=0;update(.01,[]);
    assert.equal(bossArrival,null);
    const carrier=enemies.find(e=>e.heavy);
    assert(carrier);
    lootBag=["core"];strike(carrier,carrier.hp);
    assert(drops.some(d=>d.kind==="core"));
    update(.01,[]);assert.equal(bossArrival,elapsed+4);
  `);
});

test("both modes deploy pulse and sweeping lasers, missile bursts and hostile mines",()=>{
  game(1,0)(`
    for(const m of ["campaign","endless"]){
      mission=m;prepareLevel(m==="endless"?20:7);enemies=[];deploy(true);
      const boss=enemies[0];boss.x=p.x;boss.y=80;p.armor=0;p.hp=100;p.guard=0;
      for(const k of ["pulseLaser","spinLaser","missileBurst"])assert(boss.pattern.includes(k));
      boss.pattern=["pulseLaser"];enemyVolley(boss,p);
      advanceBeam(boss,.99);assert.equal(p.hp,100);
      const x=p.x;
      assert(boss.beam.rays.length>=11);
      for(let n=0;n<4;n++){
        p.x=x+(n%2)*41;
        p.guard=0;advanceBeam(boss,n===0?.02:.24);assert(boss.beam.active);assert(p.hp<100);assert(boss.beam.rays.some(r=>r.x===p.x));
        if(n<3){p.guard=0;const hp=p.hp;advanceBeam(boss,.26);assert(!boss.beam.active);assert.equal(p.hp,hp);}
      }
      advanceBeam(boss,.4);assert(!boss.beam);
      p.x=x;boss.pattern=["spinLaser"];enemyVolley(boss,p);assert.equal(boss.beam.rays.length,5);
      const center=boss.beam.rays[2],startX=center.dx;
      p.guard=0;const hp=p.hp;advanceBeam(boss,1);assert.equal(p.hp,hp);
      advanceBeam(boss,1.2);assert(p.hp<hp);assert(Math.abs(startX-center.dx)>.5);
      advanceBeam(boss,1.21);assert(!boss.beam);
      hazards=[];boss.pattern=["missileBurst"];enemyVolley(boss,p);advanceSustained(boss,.99);
      assert.equal(hazards.length,0);advanceSustained(boss,2.02);
      assert.equal(hazards.length,32);assert(hazards.every(b=>b.kind==="missile"&&b.tracking&&b.boss));
      boss.pattern=["laser"];enemyVolley(boss,p);assert.equal(boss.beam.rays.length,11);
      const outer=boss.beam.rays[3];p.x=outer.x+outer.dx*300;p.y=outer.y+outer.dy*300;
      const beforeFan=p.hp;p.guard=0;advanceBeam(boss,1.01);assert(p.hp<beforeFan);
      wave=2;deploy();const sentry=enemies.find(e=>e.heavy);assert(sentry.pattern.includes("minefield"));
      sentry.pattern=["minefield"];enemyVolley(sentry,p);const mine=hazards.at(-1);
      p.guard=0;other.guard=0;other.x=p.x+5;other.y=p.y;p.x+=80;
      const before=p.hp,allyBefore=other.hp;
      assert(advanceHostile(mine,1.49));assert.equal(other.hp,allyBefore);
      assert(!advanceHostile(mine,.02));assert.equal(p.hp,before);assert(other.hp<allyBefore);
    }
  `);
});

test("boss escorts screen ordinary shots while a lance pierces both ranks and the leader",()=>{
  for(const modeName of ["campaign","endless"])game(1,0)(`
    mission="${modeName}";prepareLevel(8);deploy(true);
    const [boss,rear]=enemies;const front=enemies.at(-1);boss.y=100;
    for(const escort of enemies.slice(1))flyEnemy(escort,4);
    assert.equal(enemies.length,11);
    function shoot(kind){
      const shot={kind,x:boss.x,y:400,vx:0,vy:-700,damage:1,life:2,hit:new Set()};
      for(let i=0;i<40&&advanceShot(shot,1/60);i++){}
    }
    shoot("normal");assert.equal(front.hp,front.max-1);assert.equal(boss.hp,boss.max);
    shoot("lance");assert.equal(front.hp,front.max-2);assert.equal(rear.hp,rear.max-1);
    assert.equal(boss.hp,boss.max-1);
    boss.hp=boss.max/2;
    for(const escort of enemies.slice(1))escort.hp=0;
    update(.01,[]);assert.equal(enemies.filter(e=>e.leader===boss).length,0);
    advanceEscortCall(boss,4);assert.equal(enemies.filter(e=>e.leader===boss).length,4);
    advanceEscortCall(boss,3);assert.equal(enemies.filter(e=>e.leader===boss).length,8);
    advanceEscortCall(boss,3);assert.equal(enemies.filter(e=>e.leader===boss).length,10);
    assert.equal(new Set(enemies.filter(e=>e.leader===boss).map(e=>e.slot)).size,10);
    const reserve=boss.reserves;advanceEscortCall(boss,20);assert.equal(boss.reserves,reserve);
  `);
});

test("bosses launch four dense mine rows with connected gaps in both modes",()=>{
  for(const type of ["campaign","endless"])game(1,0)(`
    mission="${type}";prepareLevel(mission==="endless"?20:7);deploy(true);
    const boss=enemies[0];boss.y=100;boss.hp=boss.max/2;other.hp=0;
    advanceMineCurtain(boss,3.9);assert.equal(hazards.length,0);
    advanceMineCurtain(boss,.11);
    for(let i=1;i<4;i++)advanceMineCurtain(boss,.36);
    assert.equal(hazards.length,52);assert.equal(boss.mineDelay,7);
    for(let i=0;i<4;i++){
      const row=hazards.slice(i*13,(i+1)*13);
      const gapX=(boss.gap+i*boss.gapStep+1)*60;
      assert(row.every(m=>Math.abs(m.endX-gapX)>m.radius));
      assert(row.every(m=>m.endY===boss.mineTop+i*48));
    }
    const m=hazards[0];p.x=m.endX;p.y=m.endY;p.guard=0;const before=p.hp;
    assert.equal(m.x,boss.x);assert(advanceHostile(m,.7));assert.equal(m.x,m.endX);
    assert(advanceHostile(m,.79));assert.equal(p.hp,before);
    assert(!advanceHostile(m,.02));assert(p.hp<before);
  `);
});

for(const frame of [0,1,2])test("starter can escape the live mesh vertically: "+frame,()=>{
  game(frame,0)(`
    prepareLevel(0);spawnIn=99;other.hp=0;p.x=450;p.y=260;p.guard=0;
    const left=target(378,230),right=target(522,230);
    enemies=[left,right];linkGridPair(left,right);
    gridPair.charge=1.9;update(.01,[]);assert.equal(p.hp,p.maxHp);
    gridPair.charge=2;update(.01,[]);assert(p.hp<p.maxHp);
    keys.add("ArrowDown");
    for(let i=0;i<30;i++)update(1/60,[]);
    assert(energizedGrid());assert(p.y-left.y>gridHalfHeight);
    const hp=p.hp;p.guard=0;update(.01,[]);assert.equal(p.hp,hp);
  `);
});

test("entry relays chase, retarget, shock inside the live mesh and break on interception",()=>{
  game(2,0)(`
    prepareLevel(4);spawnIn=0;update(.01,[]);
    assert(gridPair);const {left,right}=gridPair;
    assert(Math.abs(right.x-left.x-144)<1e-8);assert(!energizedGrid());
    p.x=650;p.y=450;other.hp=0;
    for(let i=0;i<350;i++)advanceGridPair(.02);
    assert(energizedGrid());assert(Math.abs((left.x+right.x)/2-p.x)<.1);
    p.x=300;for(let i=0;i<150;i++)advanceGridPair(.02);
    assert(Math.abs((left.x+right.x)/2-p.x)<.1);
    p.guard=0;p.armor=0;update(.01,[]);assert(p.hp<p.maxHp);
    other.hp=other.maxHp;other.x=750;other.y=270;p.hp=0;
    for(let i=0;i<200;i++)advanceGridPair(.02);
    assert(Math.abs(left.y-other.y)<.1);
    const wall={kind:"sweepWall",dir:1,x:left.x-10,y:left.y+115,halfHeight:90,damage:1,hit:new Set()};
    fronts=[wall];advanceFronts(.1);assert.equal(fronts.length,0);
    strike(right,right.hp);assert(!energizedGrid());
    fronts=[{...wall,x:left.x-10}];advanceFronts(.1);assert.equal(fronts.length,1);
    mission="endless";prepareLevel(3);assert(!gridPending);assert(!gridPair);
  `);
});

test("rank 54 point defense punishes staying in front and drops individual locks on exit",()=>{
  game(0,17)(`
    mission="endless";prepareLevel(53);deploy(true);
    const boss=enemies[0];boss.y=100;p.x=boss.x;p.y=220;
    p.hp=p.maxHp=176;p.armor=3;p.guard=9;p.shield=true;
    other.x=boss.x;other.y=90;
    advancePointDefense(boss,.99);assert(p.shield);assert(!boss.pointDefense.has(other));
    advancePointDefense(boss,.01);assert(!p.shield);assert.equal(p.hp,176);
    advancePointDefense(boss,.99);assert.equal(p.hp,176);
    advancePointDefense(boss,.01);assert.equal(p.hp,132);assert.equal(p.armor,3);
    other.y=200;advancePointDefense(boss,.75);p.x+=61;advancePointDefense(boss,.1);
    assert(!boss.pointDefense.has(p));assert(boss.pointDefense.has(other));
    p.x=boss.x;advancePointDefense(boss,.9);assert.equal(p.hp,132);
    advancePointDefense(boss,.1);assert.equal(p.hp,88);
    p.y=boss.y+161;advancePointDefense(boss,1.25);assert.equal(p.hp,88);
    for(const [m,index,active] of [["campaign",6,false],["campaign",7,true],["endless",19,false],["endless",20,true]]){
      enemies=[];mission=m;prepareLevel(index);deploy(true);assert.equal(Boolean(enemies[0].pointDefense),active);
    }
  `);
});

test("entry immunity and timed boss shields cycle independently of pilot position",()=>{
  for(const type of ["campaign","endless"])game(0,0)(`
    mission="${type}";prepareLevel(0);Math.random=()=>.29;deploy(true);
    const boss=enemies[0];enemies=[boss];
    strike(boss,10000);assert.equal(boss.hp,boss.max);
    for(let i=0;i<150;i++)update(1/60,[]);
    assert(enteringBoss(boss));assert.equal(boss.hp,boss.max);assert.equal(boss.volley,0);
    assert.equal(boss.shieldCooldown,8);
    for(let i=0;i<8;i++)update(1/60,[]);
    assert(!enteringBoss(boss));assert.equal(boss.shieldTime,0);
    boss.x=p.x;p.y=450;
    advanceBossShield(boss,boss.shieldCooldown-.01);assert.equal(boss.shieldTime,0);
    advanceBossShield(boss,.01);assert(Math.abs(boss.shieldTime-3)<1e-6);
    const before=boss.hp;
    for(const ammo of [null,"lance"]){
      shots=[];fireWeapon(p,ammo);
      for(const s of shots)advanceShot(s,.6);
    }
    activateBarrage(p);advanceEmitters(1);assert.equal(boss.hp,before);
    advanceBossShield(boss,2.99);strike(boss,10000);assert.equal(boss.hp,before);
    advanceBossShield(boss,.01);assert.equal(boss.shieldTime,0);
    advanceEmitters(.25);assert(boss.hp<before);
    p.y=boss.y+120;advanceBossShield(boss,7.99);assert.equal(boss.shieldTime,0);
    advanceBossShield(boss,.01);assert(Math.abs(boss.shieldTime-3)<1e-6);
  `);
});

test("ten challenge bosses give nine choices, finish immediately and record active time",()=>{
  game(2,0)(`
    for(let i=0;i<10;i++){
      assert.equal(level,i);assert(Number.isFinite(pressure.speed));
      deploy(true);for(const boss of enemies.filter(e=>e.boss)){boss.y=100;strike(boss,2*boss.hp);}
      update(.02,[]);
      if(i<9){assert.equal(mode,"reward");assert.equal(offers.length,3);selectUpgrade(0);}
    }
    assert.equal(mode,"win");assert.equal(bossKills,9);assert.equal(challengeRecords.wins,1);
    assert(Math.abs(challengeRecords.fastest-.2)<1e-8);
  `);
});
test("challenge intercepts pay a quarter after the dive warning; endless pays full",()=>{
  game(2,0)(`
    for(const type of ["campaign","endless"]){
      mission=type;prepareLevel(3);score=0;
      strike({...target(450,100),hp:1,heavy:true,combo:{dive:true}},1);
      assert.equal(score,type==="campaign"?300:1200);
    }
  `);
});

test("one combat action per seat, shared aliases in solo",()=>{
  game(0,0)(`
    ["KeyF","KeyG","Slash","Period"].forEach(k=>keys.add(k));
    assert.equal(controls(p,[])[2],false);assert.equal(controls(other,[])[2],false);
    keys.add("KeyH");assert.equal(controls(other,[])[2],true);assert.equal(controls(p,[])[2],false);
    keys.clear();keys.add("Comma");assert.equal(controls(p,[])[2],true);
    keyboardCount=1;assert.equal(controls(other,[])[2],true);keys.clear();
    const pad={axes:[0,0],buttons:Array.from({length:16},()=>({pressed:false}))};
    pad.buttons[0].pressed=pad.buttons[2].pressed=true;assert.equal(controls(other,[pad])[2],false);
    pad.buttons[3].pressed=true;assert.equal(controls(other,[pad])[2],true);
  `);
});

for(const modelIndex of [0,1,2])test("all four magazines overlap and expire separately: "+modelIndex,()=>{
  game(modelIndex,0)(`
    for(const kind of Object.keys(ammoPods))pickup(kind);
    const left=p.ammo.seeker.time=2;
    pickup("lance");assert(p.ammo.seeker.time<left);assert.equal(p.ammo.lance.time,9);
    for(const slot of Object.values(p.ammo))slot.fire=0;
    shots=[];update(dt,[]);
    const rounds=shots.filter(s=>s.x>450);
    assert.equal(rounds.length,[10,14,21][modelIndex]);
    assert(rounds.some(s=>s.kind==="lance")&&rounds.some(s=>s.kind==="seeker"));
    p.ammo.spread.time=.0001;update(dt,[]);
    assert(!p.ammo.spread&&p.ammo.lance&&p.ammo.overdrive&&p.ammo.seeker);
  `);
});

test("one drop per medium kill, boss reward instead of loot, logistics timer reset",()=>{
  game(0,0)(`
    drops=[];let ammo=0,core=0,field=0;
    for(let i=0;i<5;i++){
      const count=drops.length;supplyIn=1;strike({...target(300,160),hp:1,heavy:true},1);
      assert.equal(drops.length,count+1);
      const kind=drops.at(-1).kind;
      if(ammoPods[kind]||elements[kind]){ammo++;assert(supplyIn>=75&&supplyIn<=90);}
      else if(kind==="core")core++;
      else if(barragePods[kind])field++;
    }
    assert.equal(ammo,2);assert.equal(core,1);assert.equal(field,2);
    strike({...target(450,100),hp:1,boss:true},1);assert.equal(drops.length,5);
  `);
});

test("endless rank 27 withstands late-game stacked seeker and lance fire",()=>{
  game(2,9)(`
    mission="endless";players=[p];prepareLevel(26);
    upgrades.lanes=28;upgrades.rate=90;deploy(true);
    const boss=enemies[0];boss.x=450;boss.y=100;p.x=450;p.y=470;
    p.ammo={lance:{time:9,fire:0},seeker:{time:9,fire:0}};
    // Stationary centerline benchmark, including projectile travel and box expiry.
    let ticks=0;
    while(boss.hp>0&&ticks<60*9){
      movePlayer(p,1/60,[]);shots=shots.filter(s=>advanceShot(s,1/60));ticks++;
    }
    assert(boss.hp>boss.max*.50&&boss.hp<boss.max*.60);
    upgrades.lanes=0;upgrades.rate=0;assert.equal(enemyMaxHp(true,false),boss.max);
  `);
});

test("endless durability grows by encounter and crew size; campaign baseline is preserved",()=>{
  game(2,0)(`
    mission="endless";players=[p];prepareLevel(2);
    assert.equal(enemyMaxHp(true,false),143);
    prepareLevel(5);assert.equal(enemyMaxHp(true,false),362);
    assert(difficulty<3); // One point of incoming damage through the second boss.
    prepareLevel(26);assert.equal(enemyMaxHp(true,false),23699);
    let priorHp=[0,0,0];
    for(const rank of [3,6,12,27,60,120]){
      prepareLevel(rank-1);
      const hp=[enemyMaxHp(false,false),enemyMaxHp(false,true),enemyMaxHp(true,false)];
      assert(hp.every((n,i)=>n>priorHp[i]));priorHp=hp;
    }
    players.push(other);assert(enemyMaxHp(true,false)>priorHp[2]);
    mission="campaign";players=[p];prepareLevel(2);assert.equal(enemyMaxHp(true,false),194);
  `);
});


for(const frame of [0,1,2])test("element cores replace each other across all magazines: "+frame,()=>{
  game(frame,4)(`
    let prior=null;
    for(const element of ["flame","frost","shock","flame"]){
      pickup(element);
      assert.equal(p.element,element);assert.equal(other.element,null);
      if(prior)assert.notEqual(prior.element,element);
      for(const ammo of [null,...Object.keys(ammoPods)]){
        shots=[];upgrades.lanes=2;fireWeapon(p,ammo);
        assert(shots.length>=3);
        assert(shots.every(s=>s.element===element&&s.ammo===ammo&&s.c===elements[element].color));
        prior=shots[0];
      }
    }
    assert.deepEqual(Object.keys(p.ammo),[]);
  `);
});

test("fire ticks, frost reload delay, lightning transfer and shield immunity",()=>{
  game(0,0)(`
    const a=target(300,100),b=target(390,100),c=target(550,100);
    enemies=[a,b,c];
    impact(a,{damage:100,element:"flame"});
    advanceElements(a,.5);assert.equal(a.hp,362);
    advanceElements(a,.5);assert.equal(a.hp,344);assert(!a.burn);
    impact(a,{damage:100,element:"frost"});
    update(.1,[]);assert(Math.abs(a.fire-b.fire-.045)<1e-6);
    advanceElements(a,1.5);assert.equal(a.chill,0);
    impact(a,{damage:100,element:"shock"});
    assert.equal(b.hp,446);assert.equal(c.hp,500);
    a.shieldTime=2;
    for(const element of Object.keys(elements))impact(a,{element,damage:100});
    assert.equal(a.hp,104);assert.equal(b.hp,446);assert(!a.burn&&!a.chill);
  `);
});

test("boss gun and element multipliers combine only on projectiles",()=>{
  game(1,0)(`
    for(const missionType of ["campaign","endless"]){
      mission=missionType;
      for(bossKills=0;bossKills<3;bossKills++){
        prepareLevel(3*bossKills+2);enemies=[];deploy(true);const boss=enemies[0];
        assert.equal(boss.affinity,bossAffinities[bossKills]);
        for(const [ammo,percent] of [[null,100],["overdrive",80],["spread",80],["lance",75],["seeker",40]]){
          for(const element of [null,...Object.keys(elements)]){
            const ratio=element?({50:.6,15:1.02,"-10":1.32})[boss.affinity[element]]:1;
            assert(Math.abs(bulletDamage(boss,{ammo,element,damage:100})-percent*ratio)<1e-6);
          }
        }
        boss.y=100;strike(boss,10);assert.equal(boss.hp,boss.max-10);
      }
    }
  `);
});

test("isolated rank 45 Falcon benchmark against one unlinked boss",()=>{
  game(0,14)(`
    mission="endless";players=[p];prepareLevel(44);
    Object.assign(upgrades,{lanes:3,rate:330,power:39});
    Math.random=()=>.29;deploy(true,1);const boss=enemies[0];enemies=[boss];boss.y=100;p.x=boss.x;p.y=470;
    activateBarrage(p);
    let ticks=0;
    while(boss.hp>0&&ticks<60*20){
      advanceBossShield(boss,1/60);advanceElements(boss,1/60);
      if(ticks===240)equipMagazine(p,"overdrive");
      if(ticks===300)equipMagazine(p,"lance");
      movePlayer(p,1/60,[]);advanceEmitters(1/60);
      shots=shots.filter(s=>advanceShot(s,1/60));ticks++;
    }
    assert(ticks>11*60&&boss.hp<=0);
  `);
});

for(const missionType of ["campaign","endless"])test(missionType+" echo rounds use individual three-second refunds",()=>{
  game(2,0)(`
    mission="${missionType}";prepareLevel(mission==="endless"?20:7);deploy(true);const boss=enemies[0];boss.y=100;
    for(const kind of ["chevron","spiral","gate","missileBurst"]){
      hazards=[];boss.pattern=[kind];enemyVolley(boss,p);
      advanceSustained(boss,6);
      assert.equal(hazards.some(b=>b.echo),kind!=="missileBurst");
      assert(hazards.some(b=>!b.echo));
    }
    boss.pattern=["gate"];enemyVolley(boss,p);advanceSustained(boss,6);
    const echo=hazards.find(b=>b.echo);
    function collide(){assert(!advanceHostile({...echo,x:p.x,y:p.y},0));}
    p.hp=p.maxHp=134;p.guard=10;p.shield=true;
    collide();assert(!p.shield);assert.equal(p.hp,134);assert.equal(p.echoHeals.length,0);
    collide();assert.equal(p.hp,120.6);assert.equal(p.armor,6);
    movePlayer(p,1,[]);collide();assert.equal(p.hp,107.2);
    p.maxHp+=12;
    movePlayer(p,1.99,[]);assert.equal(p.hp,107.2);
    movePlayer(p,.01,[]);assert.equal(p.hp,117.92);
    movePlayer(p,1,[]);assert.equal(p.hp,128.64);
    assert.equal(p.echoHeals.length,0);assert.equal(other.echoHeals.length,0);
  `);
});

test("echo refunds cap at full health and never survive a pilot loss",()=>{
  game(0,0)(`
    hitEcho(p);assert.equal(p.hp,5.4);
    for(let i=0;i<180;i++)movePlayer(p,1/60,[]);
    assert.equal(p.hp,5.88);
    hitEcho(p);p.hp=6;movePlayer(p,3,[]);assert.equal(p.hp,6);
    for(let i=0;i<10;i++)hitEcho(p);
    assert.equal(p.hp,0);assert.equal(p.echoHeals.length,0);
    p.hp=3;movePlayer(p,4,[]);assert.equal(p.hp,3);
  `);
});

for(const type of ["campaign","endless"])test(type+" heavy pilot has time to react to early pulse switches",()=>{
  game(2,0)(`
    mission="${type}";players=[p];
    const full=mission==="endless"?6:7;
    for(let i=0;i<=full;i++){
      prepareLevel(mission==="endless"?3*i+2:i);
      const timing=laserTiming(true);
      assert.equal(timing.damage,i<full?.75:1);
      if(i===full){assert.equal(timing.warning,1);assert.equal(timing.pulsePeriod,.5);}
    }
    prepareLevel(mission==="endless"?2:0);deploy(true);
    const boss=enemies[0];boss.y=100;boss.x=p.x;boss.pattern=["pulseLaser"];
    p.guard=0;p.armor=0;p.maxHp=p.hp=100;enemyVolley(boss,p);
    const afterHit=mission==="endless"?99.1:98.5;
    advanceBeam(boss,1.49);assert.equal(p.hp,100);
    advanceBeam(boss,.02);assert.equal(p.hp,afterHit);
    p.guard=0;p.x+=41;
    // Wait 300 ms after each lane switch, then steer with the starter heavy fighter.
    for(let i=0;i<2;i++){
      advanceBeam(boss,.26);
      assert(!boss.beam.active);assert(boss.beam.rays.some(ray=>Math.abs(ray.x-p.x)<=1));
      advanceBeam(boss,.30);
      const key=i%2?"ArrowRight":"ArrowLeft";keys.add(key);
      for(let j=0;j<10;j++){movePlayer(p,1/60,[]);advanceBeam(boss,1/60);}
      keys.delete(key);advanceBeam(boss,.30-10/60);
      assert(boss.beam.active);assert.equal(p.hp,afterHit);
    }
    boss.pattern=["spinLaser"];enemyVolley(boss,p);
    const timing=boss.beam.timing;
    assert(timing.arc/timing.spinTime*465<frames[2].speed);
    assert.equal(timing.spinTime,3.2);
  `);
});

test("early endless damage ramps gradually and rejoins normal damage at rank 21",()=>{
  game(0,0)(`
    mission="endless";
    function damage(boss){
      p.hp=100;p.guard=p.armor=0;incomingHit(p,boss);
      return Math.round((100-p.hp)*10)/10;
    }
    let prior=0;
    for(let i=0;i<=20;i++){
      prepareLevel(i);
      const base=damage(false);
      if(i===0)assert.equal(base,.6);
      else assert(base>=prior&&base-prior<=.21);
      assert.equal(p.guard,1.6);prior=base;
      const heavy=damage(true);
      if(i<20){assert(heavy<(i<10?2:4));assert(p.guard>.75);}
      else {assert.equal(heavy,4);assert.equal(p.guard,.75);}
    }
    mission="campaign";prepareLevel(2);assert.equal(damage(true),6);assert.equal(p.guard,.75);
  `);
});

test("both modes switch all boss barrages at the intended boundary",()=>{
  game(0,0)(`
    for(const [type,rank,early] of [["endless",18,true],["endless",19,false],["endless",21,false],["campaign",7,true],["campaign",8,false]]){
      mission=type;prepareLevel(rank-1);enemies=[];deploy(true);
      const boss=enemies[0];boss.y=100;
      for(const [kind,light,dense] of [["chevron",50,220],["spiral",90,360],["gate",80,240],["missileBurst",12,32]]){
        hazards=[];boss.pattern=[kind];enemyVolley(boss,p);advanceSustained(boss,6);
        assert.equal(hazards.length,early?light:dense);
        assert.equal(hazards.some(b=>b.echo),!early&&kind!=="missileBurst");
        if(kind==="spiral")assert.equal(hazards.filter(b=>b.echo).length,early?0:40);
      }
      for(const [kind,light,dense] of [["spinLaser",3,5],["laser",5,11]]){
        boss.pattern=[kind];enemyVolley(boss,p);
        assert.equal(boss.beam.rays.length,early?light:dense);
      }
      boss.pattern=["pulseLaser"];enemyVolley(boss,p);
      const rays=boss.beam.rays;
      assert.equal(rays[1].x-rays[0].x,early?144:82);
      let pulses=0,active=false;
      while(boss.beam){
        advanceBeam(boss,.01);
        if(boss.beam?.active&&!active)pulses++;
        active=boss.beam?.active;
      }
      assert.equal(pulses,early?3:4);
      hazards=[];advanceMineCurtain(boss,4);
      assert.equal(hazards.length,early?11:13);
      advanceMineCurtain(boss,.65);
      assert.equal(boss.mineRound,early?0:2);
    }
  `);
});

for(const type of ["campaign","endless"])test(type+" radar predicts fixed resistances in three-rank rotations",()=>{
  game(0,0)(`
    mission="${type}";
    for(let i=0;i<(mission==="endless"?90:10);i++){
      prepareLevel(i);enemies=[];
      const group=Math.floor(i/3),signal=bossSignal();
      assert.equal(signal.rank,mission==="endless"?3*(group+1):i+1);
      assert.equal(signal.strong,["flame","frost","shock"][group%3]);
      assert.equal(signal.weak,["frost","shock","flame"][group%3]);
      assert.equal(signal.affinity[signal.strong],50);
      assert.equal(signal.affinity[signal.weak],-10);
      assert(Object.values(signal.affinity).includes(15));
      if(mission==="endless"&&i%3!==2)continue;
      deploy(true);const boss=enemies[0];
      assert.equal(boss.affinity,signal.affinity);
      assert.equal(bulletDamage(boss,{damage:100,element:signal.strong}),60);
      bossKills++;
      if(mission==="endless"){
        assert.equal(bossSignal().rank,i+4);
        assert.notEqual(bossSignal().strong,signal.strong);
      }
    }
  `);
});

test("shield cores store five seconds and protect even against echo and point defense",()=>{
  game(2,0)(`
    pickup("core");assert(p.shield);assert.equal(p.shieldBank,0);
    for(let i=1;i<=7;i++){pickup("core");assert.equal(p.shieldBank,Math.min(5,i));}
    p.guard=0;hitEcho(p);assert(!p.shield);assert.equal(p.invincible,5);
    assert.equal(other.invincible,0);assert.equal(p.shieldBank,0);
    movePlayer(p,1.5,[]);collectShield(p);assert.equal(p.invincible,4.5);
    movePlayer(p,4.49,[]);hit(p,9);hitEcho(p);hit(p,2,.3,true);
    assert.equal(p.hp,p.maxHp);assert(!p.echoHeals.length);
    movePlayer(p,.01,[]);hitEcho(p);assert.equal(p.hp,9);
  `);
});

test("random wings have distinct roles, staggered shields and independent firing lanes",()=>{
  game(0,0)(`
    for(const [type,rank,count] of [["campaign",9,1],["campaign",10,2],["endless",27,1],["endless",30,2],["endless",42,2],["endless",45,3],["endless",99,3]]){
      enemies=[];mission=type;prepareLevel(rank-1);deploy(true);
      const bosses=enemies.filter(e=>e.boss);
      assert.equal(bosses.length,count);
      if(count===1)continue;
      assert.equal(new Set(bosses.map(e=>e.role.key)).size,count);
      assert(bosses.every(e=>!!e.heal===(e.role.key==="repair")));
      const timers=bosses.map(e=>e.shieldCooldown).filter(t=>t!=null);
      assert.equal(new Set(timers).size,timers.length);
      for(let i=0;i<300;i++){
        for(const b of bosses)flyEnemy(b,1/30);
        for(let j=1;j<count;j++)assert(bosses[j].x-bosses[j-1].x>=199);
      }
      const [a,b]=bosses;
      assert(!supportVolley(a,p));enemyVolley(a,p);assert(supportVolley(b,p));
      assert(hazards.some(h=>h.boss));
    }
  `);
});

test("final challenge can interrupt transfusion and wins only on full elimination",()=>{
  game(1,9)(`
    mission="campaign";prepareLevel(9);deploy(true);
    const [a,b]=enemies;a.y=b.y=100;b.shieldTime=2;
    strike(a,a.max*2);update(.01,[]);
    assert.equal(mode,"play");assert(a.wing.revive);assert.equal(b.shieldTime,0);
    b.hp=b.max*.35;update(.01,[]);assert(!a.wing.revive);
    assert.equal(b.phaseLevel,2);assert(wingPower(b)>=1.15);
    b.hp=b.max*.25;update(.01,[]);assert.equal(b.phaseLevel,3);
    strike(b,b.max);update(.01,[]);assert.equal(mode,"win");
  `);
});

test("three bosses share one revive, one score per target and one upgrade per encounter",()=>{
  game(2,14)(`
    mission="endless";prepareLevel(44);deploy(true);
    const [a,b,c]=enemies;
    for(const m of [a,b,c])m.y=100;
    const max=b.max;
    strike(a,2*max);update(.01,[]);
    assert.equal(mode,"play");assert.equal(a.wing.revive.donor,b);
    const points=score;advanceBossWing(a.wing,3);
    const gift=Math.ceil(max*.2);
    assert.equal(b.hp,max-gift);assert.equal(a.hp,gift);assert(enemies.includes(a));
    strike(a,2*max);update(.01,[]);assert.equal(score,points);assert(!a.wing.revive);
    strike(b,2*max);update(.01,[]);assert.equal(mode,"play");assert.equal(a.wing.losses,2);
    strike(c,2*max);update(.01,[]);
    assert.equal(mode,"reward");assert.equal(bossKills,15);assert.equal(score,points*3);
  `);
});

test("repair casts expose the boss, count post-mitigation damage and stop after two uses",()=>{
  game(0,0)(`
    mission="campaign";prepareLevel(3);deploy(true);
    const a=enemies[0];a.y=100;a.hp=500;a.max=1000;a.shieldCooldown=.2;
    advanceRepair(a,5);assert.equal(a.heal.left,3);assert(a.shieldCooldown>3);
    strike(a,59);assert.equal(a.heal.required,1);
    strike(a,1);assert.equal(a.heal.left,0);assert.equal(a.hp,440);
    advanceRepair(a,17);advanceRepair(a,3);assert.equal(a.hp,560);
    advanceRepair(a,60);assert.equal(a.heal.left,0);assert.equal(a.heal.uses,0);
    mission="endless";assert(canRepair(12)&&canRepair(24)&&!canRepair(9));
  `);
});

test("wing auras end on defeat and group repairs stay capped",()=>{
  game(0,0)(`
    Math.random=()=>0;mission="endless";prepareLevel(44);deploy(true);
    const [a,b,c]=enemies;for(const m of [a,b,c])m.y=100;
    assert(wingAura(c,"guard"));assert.equal(wingPower(c),1.12);assert.equal(wingTempo(c),1.25);
    strike(c,100);assert.equal(c.hp,c.max-85);
    strike(a,2*a.max);strike(c,100);assert.equal(c.hp,c.max-185);
    b.role=wingRoles[3];initRepair(b);b.hp=b.max*.5;
    advanceRepair(b,6);advanceRepair(b,3);
    assert.equal(c.hp,c.max);assert(a.hp<=0);
  `);
});

for(const frame of [0,1,2])test("speed increases ranged impact for every magazine without changing cadence: "+frame,()=>{
  game(frame,0)(`
    upgrades.lanes=2;
    for(const ammo of [null,...Object.keys(ammoPods)]){
      shots=[];upgrades.speed=0;
      const interval=fireWeapon(p,ammo),base=shots[0];
      shots=[];upgrades.speed=20;
      assert.equal(fireWeapon(p,ammo),interval);
      assert.equal(shots[0].speed,base.speed*1.2);
      for(const s of shots){
        assert.equal(s.speedBonus,20);
        for(const [range,ratio] of [[0,1],[150,1.06],[300,1.12],[430,1.12]]){
          const foe=target(s.originX,s.originY-range);
          impact(foe,s);
          assert(Math.abs(foe.hp-(500-s.damage*ratio))<1e-7);
        }
      }
    }
    assert(upgradeText("speed",100).includes("60%"));
  `);
});

test("fast piercing rounds gain damage per target, ordinary rounds stop at the front escort",()=>{
  game(0,0)(`
    const front=target(p.x,p.y-167),rear=target(p.x,p.y-367);
    enemies=[rear,front];
    projectile(p,"lance",0,0,2500,100,"lance",20);
    advanceShot(shots.pop(),.16);
    assert.equal(front.hp,394);assert.equal(rear.hp,388);
    projectile(p,"needle",0,0,2500,100,null,20);
    advanceShot(shots.pop(),.16);
    assert.equal(front.hp,288);assert.equal(rear.hp,388);
  `);
});

test("accelerated seekers keep their turn radius and fire from a fixed origin",()=>{
  game(0,0)(`
    enemies=[target(p.x+170,p.y-180)];
    fireWeapon(p,"seeker");const baseline=shots[0];
    shots=[];upgrades.speed=100;fireWeapon(p,"seeker");const fast=shots[0];
    advanceShot(baseline,.04);advanceShot(fast,.02);
    assert(Math.hypot(baseline.x-fast.x,baseline.y-fast.y)<1e-7);
    p.y=100;upgrades.speed=0;
    assert.equal(rangeMultiplier(fast,{x:fast.originX,y:fast.originY-300}),1.6);
  `);
});

for(const frame of [0,1,2])test("reinforcement raises team armor only on selection and resets on restart: "+frame,()=>{
  game(frame,0)(`
    function choose(key){
      offers=[{key,value:2,baseHp:2}];mode="reward";selectUpgrade(0);
    }
    const base=frames[modelIndex];
    choose("power");assert.equal(p.maxHp,base.hull+2);
    assert.equal(armorCapacity(p),base.armor);
    for(let n=1;n<=4;n++){
      choose("hull");
      assert.equal(p.maxHp,base.hull+2+4*n);
      assert.equal(p.armor,base.armor+n);
      assert.equal(other.armor,frames[other.frame].armor+n);
    }
    const reduction=[64,68,76][modelIndex];
    assert.equal(armorReductionPercent(p.armor),reduction);
    p.guard=0;hit(p,10);
    assert.equal(p.hp,p.maxHp-(100-reduction)/10);
    assert.equal(p.armor,base.armor+3);
    choose("hull");assert.equal(armorCapacity(p),base.armor+4);
    assert.equal(p.armor,armorCapacity(p));
    p.armor--;p.regen=6.99;movePlayer(p,.02,[]);assert.equal(p.armor,armorCapacity(p));
    p.hp=p.maxHp;p.armor--;pickup("repair");assert.equal(p.armor,armorCapacity(p));
    pickup("repair");assert.equal(p.armor,armorCapacity(p));
    start();assert.equal(armorCapacity(players[1]),base.armor);
  `);
});

test("reinforced capacity applies to ally repairs and does not revive downed pilots",()=>{
  game(1,3)(`
    other.hp=0;other.armor=0;
    offers=[{key:"hull",value:6,baseHp:6}];mode="reward";selectUpgrade(0);
    assert.equal(other.hp,0);assert.equal(other.armor,0);
    assert.equal(armorCapacity(other),frames[other.frame].armor+1);
    other.hp=1;other.x=p.x;other.armor=frames[other.frame].armor;
    triggerSupportModule(p,0,0);
    assert.equal(other.armor,armorCapacity(other));
  `);
});

test("unshielded bosses retain entry immunity but never gain a shield from repairs",()=>{
  game(0,0)(`
    Math.random=()=>.3;
    for(const type of ["campaign","endless"]){
      mission=type;prepareLevel(type==="campaign"?3:11);enemies=[];deploy(true);
      const boss=enemies[0];
      assert(protectedBoss(boss));assert.equal(boss.shieldCooldown,null);
      boss.y=100;boss.hp=boss.max/2;
      advanceRepair(boss,6);assert.equal(boss.heal.left,3);
      advanceRepair(boss,3);
      for(let i=0;i<60;i++){
        advanceBossShield(boss,1);assert(!protectedBoss(boss));
        assert.equal(bossShieldLabel(boss),"");
      }
    }
  `);
});

test("wing shield rolls are independent and survive transfusion without rerolling",()=>{
  game(0,14)(`
    mission="endless";prepareLevel(44);
    const rolls=[.5,.5,.8,.5,.1,.5,.15];
    Math.random=()=>rolls.shift()??.9;
    deploy(true);
    const [a,b,c]=enemies;
    assert.deepEqual([a,b,c].map(e=>e.shieldCooldown),[null,8,4.5]);
    for(const m of [a,b,c])m.y=100;
    strike(a,a.max*2);update(.01,[]);advanceBossWing(a.wing,3);
    assert(a.hp>0);assert.equal(a.shieldCooldown,null);
    assert.equal(bossShieldLabel(a),"");assert(bossShieldLabel(b).includes("开盾"));
  `);
});

test("keyboard pilots focus independently while moving and firing skills",()=>{
  game(0,0)(`
    for(const [left,right] of [["ShiftLeft","ShiftRight"],["KeyG","Period"]]){
      keys.clear();keys.add("KeyD");keys.add("ArrowRight");keys.add(left);
      const a=other.x,b=p.x;
      movePlayer(other,.1,[]);movePlayer(p,.1,[]);
      assert.equal(other.x-a,12);assert.equal(p.x-b,40);
      assert(other.focused&&!p.focused);
      keys.add(right);keys.add("Comma");keys.add("KeyH");
      movePlayer(other,.1,[]);movePlayer(p,.1,[]);
      assert(p.focused&&other.focused);assert.equal(p.x-b,56);
      assert(p.signatureCd>0&&other.signatureCd>0);
      keys.delete(left);movePlayer(other,.1,[]);movePlayer(p,.1,[]);
      assert(!other.focused&&p.focused);assert.equal(other.x-a,54);
      keys.delete(right);movePlayer(p,.1,[]);assert(!p.focused);
      assert.equal(p.x-b,112);
    }
  `);
});

test("solo focus aliases, controller LB and controller seat isolation",()=>{
  game(1,0)(`
    keyboardCount=1;
    for(const key of ["ShiftLeft","ShiftRight","KeyG","Period"]){
      keys.add(key);assert(controls(other,[])[3]);keys.clear();
    }
    const pad={axes:[1,1],buttons:Array.from({length:16},()=>({pressed:false}))};
    pad.buttons[4].pressed=true;
    assert(controls(other,[pad])[3]);
    padSlots.push(0);
    assert(!controls(other,[pad])[3]);
    const x=p.x,y=p.y;equipMagazine(p,"overdrive");movePlayer(p,.1,[pad]);
    assert(p.focused);
    assert(Math.abs(Math.hypot(p.x-x,p.y-y)-12*guns[1].boost.thrust)<1e-6);
    movePlayer(p,.1,[]);assert(!p.focused);
  `);
});

for(const frame of [0,1,2])test("focus shows a fixed collision radius for orbs and laser edges: "+frame,()=>{
  game(frame,0)(`
    for(const focus of [true,false]){
      keys.clear();if(focus)keys.add("ShiftRight");
      movePlayer(p,.01,[]);assert.equal(p.focused,focus);
      const r=modelIndex===0?3:5;assert.equal(hitRadius(p),r);
      p.hp=100;p.armor=p.guard=0;
      const orb={kind:"bossOrb",x:p.x+r+2.1,y:p.y,vx:0,vy:0};
      assert(advanceHostile(orb,0));orb.x-=.2;assert(!advanceHostile(orb,0));
      const e=target(p.x,100);e.pattern=["laser"];enemyVolley(e,p);
      const start=p.x;p.guard=0;p.x+=r+6.6;
      advanceBeam(e,1.51);assert.equal(p.hp,99);
      p.x-=.2;advanceBeam(e,.01);assert.equal(p.hp,98);p.x=start;
    }
  `);
});

for(const frame of [0,1,2])test("graze on exit only, once per bullet and pilot: "+frame,()=>{
  game(frame,0)(`
    p.guard=other.guard=0;other.x=p.x+100;
    p.signatureCd=4;other.signatureCd=5;p.seekerCd=17;
    const orb={kind:"bossOrb",x:p.x-40,y:p.y+13,vx:100,vy:0};
    assert(advanceHostile(orb,.4));assert.equal(score,0);
    assert(advanceHostile(orb,.4));assert.equal(p.grazes,1);assert.equal(score,10);
    assert.equal(p.signatureCd,3.9);assert.equal(p.seekerCd,17);assert.equal(other.signatureCd,5);
    other.focused=true;
    assert(advanceHostile(orb,1));assert.equal(other.grazes,1);assert.equal(score,20);
    orb.vx=-100;assert(advanceHostile(orb,1.8));assert.equal(score,20);
    assert.equal(other.signatureCd,4.9);assert.equal(p.hp,p.maxHp);
  `);
});

test("approaching, colliding, protected and distant bullets do not grant grazes",()=>{
  game(1,0)(`
    p.guard=0;
    function round(offset=0){return {kind:"bossOrb",x:p.x-40,y:p.y+offset,vx:200,vy:0};}
    const direct=round();
    advanceHostile(direct,.12);assert.equal(p.grazes,0);
    assert(!advanceHostile(direct,.08));assert(p.hp<p.maxHp);
    advanceHostile(round(15),.4);
    p.guard=0;p.invincible=2;advanceHostile(round(15),.4);
    p.invincible=0;advanceHostile(round(28),.4);
    p.shield=true;assert(!advanceHostile(round(),.4));assert(!p.shield);
    assert.equal(p.grazes,0);assert.equal(score,0);
    p.guard=0;const mine={kind:"hostileMine",x:p.x+15,y:p.y,radius:10,age:1.49};
    assert(!advanceHostile(mine,.02));assert.equal(score,0);
  `);
});

test("graze score updates records and results, per-cast cooldown savings are capped",()=>{
  game(2,0)(`
    mission="endless";prepareLevel(29);p.guard=0;p.fire=10;
    function pass(){return {kind:"bossOrb",x:p.x+15,y:p.y+23,vx:0,vy:200};}
    hazards=[pass()];update(.05,[]);
    assert.equal(p.grazes,1);assert.equal(score,300);assert.equal(best.endless,300);
    assert.equal(p.signatureCd,0);assert.equal(p.grazeSaved,0);
    activateBarrage(p);
    for(let i=0;i<60;i++)advanceHostile(pass(),.05);
    assert(Math.abs(p.signatureCd-6.3)<1e-7);assert.equal(p.grazes,61);
    assert.equal(p.seekerCd,18);
    p.signatureCd=0;activateBarrage(p);assert.equal(p.grazeUsed,0);
    advanceHostile(pass(),.05);assert.equal(p.signatureCd,8.9);
    finish(false);assert($("resultInfo").textContent.includes("擦弹 62 次"));
    start();assert.equal(players[1].grazes,0);assert.equal(score,0);
  `);
});

test("a moving pilot crossing a missile uses relative motion for both damage and graze",()=>{
  game(0,0)(`
    p.guard=0;p.x=400;p.prevX=340;p.prevY=p.y;
    const missile=y=>({kind:"missile",x:370,y,heading:0,initial:0,tracking:false,target:p});
    assert(advanceHostile(missile(p.y+16),.01));assert.equal(p.grazes,1);
    assert(!advanceHostile(missile(p.y),.01));assert(p.hp<p.maxHp);assert.equal(p.grazes,1);
  `);
});

test("graze chain refreshes through exactly three seconds and expires on combat time",()=>{
  game(0,0)(`
    mission="endless";prepareLevel(5);p.guard=0;
    awardGraze(p);assert.equal(score,60);
    for(let i=0;i<180;i++)movePlayer(p,1/60,[]);
    awardGraze(p);assert.equal(score,126);
    movePlayer(p,2.9,[]);awardGraze(p);
    assert.equal(p.grazeChain.count,3);assert.equal(p.grazeChain.points,198);
    movePlayer(p,3.01,[]);assert.equal(p.grazeChain,null);
    awardGraze(p);assert.equal(score,258);assert.equal(p.grazeChain.count,1);
    finish(false);assert($("resultInfo").textContent.includes("最高连擦 3"));
    start();assert.equal(players[1].bestGraze,0);assert(!players[1].grazeChain);
  `);
});

test("hits and shield blocks break only the affected pilot's chain",()=>{
  game(1,0)(`
    p.guard=other.guard=0;
    awardGraze(p);awardGraze(other);awardGraze(p);
    assert.equal(score,31);hit(p,1);assert(!p.grazeChain);assert.equal(p.bestGraze,2);
    awardGraze(other);assert.equal(other.grazeChain.count,2);assert.equal(score,42);
    other.shield=true;hit(other,1);assert(!other.grazeChain);
    p.guard=0;awardGraze(p);assert.equal(p.grazeChain.tenths,10);
    hitEcho(p);assert(!p.grazeChain);assert.equal(score,52);
  `);
});

test("graze multiplier caps at five and never multiplies cooldown savings",()=>{
  game(0,0)(`
    p.signatureCd=16;p.seekerCd=18;
    for(let i=0;i<42;i++)awardGraze(p);
    assert.equal(p.grazeChain.tenths,50);
    assert.equal(score,1280);assert.equal(p.grazeScore,score);
    assert(Math.abs(p.signatureCd-11.8)<1e-6);assert.equal(p.seekerCd,18);
    assert.equal(p.bestGraze,42);
  `);
});
