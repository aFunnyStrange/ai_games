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

for(const frame of [0,1,2])test("rank 21 moves seeker drops to a single signature volley: "+frame,()=>{
  game(frame,6)(`
    mission="endless";prepareLevel(19);ammoBag=["seeker"];dropAmmo(20,30);
    assert.equal(drops.pop().kind,"seeker");activateBarrage(p);assert.equal(shots.length,0);
    ammoBag=["seeker"];prepareLevel(20);
    for(let i=0;i<18;i++)dropAmmo(20,30);
    assert(drops.every(d=>d.kind!=="seeker"));
    p.emitter=null;p.signatureCd=0;upgrades.lanes=4;upgrades.power=7;
    activateBarrage(p);activateBarrage(p);
    assert.equal(shots.length,[2,3,5][modelIndex]+4);
    assert(shots.every(s=>s.kind==="seeker"&&s.damage===guns[modelIndex].damage+14));
    assert(!p.ammo.seeker);
    assert(modelIndex===2?fronts.length>0:p.emitter.kind===signatureKinds[modelIndex]);
  `);
});

test("complete supply bags give the intended item shares",()=>{
  game(0,0)(`
    for(let i=0;i<100;i++)strike({...target(450,100),hp:1,heavy:true},1);
    const count=kind=>drops.filter(d=>d.kind===kind).length;
    assert.equal(drops.length,100);assert.equal(count("seeker"),4);
    assert.equal(count("arc"),15);assert.equal(count("mine"),15);
    drops=[];for(let i=0;i<10;i++)dropAmmo(300,100);
    assert.equal(count("seeker"),1);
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
    for(const [rank,kind,count] of [[3,"chevron",220],[6,"spiral",360],[9,"gate",240],[12,"chevron",220]]){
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
  for(const rank of [3,6,9]){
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
    assert.equal(foe.hp,0);assert.equal(p.hp,before-1);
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
    elapsed=${fastClear}?8:20+1.5*level;update(.01,[]);assert(!bossSent);
    assert.equal(bossArrival,elapsed+4);spawnIn=0;
    for(let i=0;i<79;i++)update(.05,[]);
    assert(!bossSent);assert.equal(enemies.length,0);
    update(.051,[]);update(.01,[]);assert(bossSent);
    assert.equal(enemies.filter(e=>e.boss).length,1);
  `);
});

test("both modes deploy pulse and sweeping lasers, missile bursts and hostile mines",()=>{
  game(1,0)(`
    for(const m of ["campaign","endless"]){
      mission=m;prepareLevel(m==="endless"?2:0);enemies=[];deploy(true);
      const boss=enemies[0];boss.x=p.x;boss.y=80;p.armor=0;p.hp=100;p.guard=0;
      for(const k of ["pulseLaser","spinLaser","missileBurst"])assert(boss.pattern.includes(k));
      boss.pattern=["pulseLaser"];enemyVolley(boss,p);
      advanceBeam(boss,.99);assert.equal(p.hp,100);
      for(let n=0;n<4;n++){
        p.guard=0;advanceBeam(boss,n===0?.02:.24);assert(boss.beam.active);assert(p.hp<100);
        if(n<3){p.guard=0;const hp=p.hp;advanceBeam(boss,.26);assert(!boss.beam.active);assert.equal(p.hp,hp);}
      }
      advanceBeam(boss,.4);assert(!boss.beam);
      boss.pattern=["spinLaser"];enemyVolley(boss,p);const startX=boss.beam.dx;
      p.guard=0;const hp=p.hp;advanceBeam(boss,1);assert.equal(p.hp,hp);
      advanceBeam(boss,1.2);assert(p.hp<hp);assert(Math.abs(startX-boss.beam.dx)>.5);
      advanceBeam(boss,1.21);assert(!boss.beam);
      hazards=[];boss.pattern=["missileBurst"];enemyVolley(boss,p);advanceSustained(boss,.99);
      assert.equal(hazards.length,0);advanceSustained(boss,2.02);
      assert.equal(hazards.length,8);assert(hazards.every(b=>b.kind==="missile"&&b.tracking&&b.boss));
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
    mission="${type}";prepareLevel(2);deploy(true);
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

test("entry relays chase, retarget, shock only on the live link and break on interception",()=>{
  game(2,0)(`
    prepareLevel(4);spawnIn=0;update(.01,[]);
    assert(gridPair);const {left,right}=gridPair;
    assert(Math.abs(right.x-left.x-144)<1e-8);assert(!energizedGrid());
    p.x=650;p.y=450;other.hp=0;
    for(let i=0;i<230;i++)advanceGridPair(.02);
    assert(energizedGrid());assert(Math.abs((left.x+right.x)/2-p.x)<.1);
    p.x=300;for(let i=0;i<120;i++)advanceGridPair(.02);
    assert(Math.abs((left.x+right.x)/2-p.x)<.1);
    p.guard=0;p.armor=0;update(.01,[]);assert(p.hp<p.maxHp);
    other.hp=other.maxHp;other.x=750;other.y=270;p.hp=0;
    for(let i=0;i<150;i++)advanceGridPair(.02);
    assert(Math.abs(left.y-other.y)<.1);
    const wall={kind:"sweepWall",dir:1,x:left.x-10,y:left.y,halfHeight:90,damage:1,hit:new Set()};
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

test("boss shield blanks cannon, lance and signature hits for three seconds, then cools for twenty",()=>{
  for(const type of ["campaign","endless"])game(0,0)(`
    mission="${type}";prepareLevel(0);deploy(true);
    const boss=enemies[0];enemies=[boss];boss.x=p.x;boss.y=110;
    advanceBossShield(boss,60);assert.equal(boss.shieldTime,0);
    p.y=boss.y+150;
    advanceBossShield(boss,.011);assert.equal(boss.shieldTime,3);
    p.x=boss.x+61;advanceBossShield(boss,3);advanceBossShield(boss,25);
    assert.equal(boss.shieldTime,0);assert.equal(boss.shieldCooldown,0);
    p.x=boss.x;advanceBossShield(boss,.01);assert.equal(boss.shieldTime,3);
    for(const ammo of [null,"lance"]){
      shots=[];fireWeapon(p,ammo);
      for(const s of shots)advanceShot(s,.6);
      assert.equal(boss.hp,boss.max);
    }
    activateBarrage(p);advanceEmitters(1);assert.equal(boss.hp,boss.max);
    advanceBossShield(boss,2.99);strike(boss,10000);assert.equal(boss.hp,boss.max);
    advanceBossShield(boss,.011);assert.equal(boss.shieldCooldown,20);
    advanceEmitters(.25);assert(boss.hp<boss.max);
    p.x=boss.x+100;advanceBossShield(boss,10);p.x=boss.x;
    advanceBossShield(boss,9.99);assert.equal(boss.shieldTime,0);
    advanceBossShield(boss,.011);assert.equal(boss.shieldTime,3);
    p.x=boss.x+61;advanceBossShield(boss,3);advanceBossShield(boss,25);
    assert.equal(boss.shieldTime,0);assert.equal(boss.shieldCooldown,0);
    p.x=boss.x;advanceBossShield(boss,.01);assert.equal(boss.shieldTime,3);
  `);
});

test("ten challenge bosses give nine choices, finish immediately and record active time",()=>{
  game(2,0)(`
    for(let i=0;i<10;i++){
      assert.equal(level,i);assert(Number.isFinite(pressure.speed));
      deploy(true);const boss=enemies.find(e=>e.boss);strike(boss,boss.hp);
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
      if(ammoPods[kind]){ammo++;assert(supplyIn>=75&&supplyIn<=90);}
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
    while(boss.hp>0&&ticks<60*30){
      movePlayer(p,1/60,[]);shots=shots.filter(s=>advanceShot(s,1/60));ticks++;
    }
    assert(boss.hp<=0);assert(ticks>=8*60&&ticks<=25*60);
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
