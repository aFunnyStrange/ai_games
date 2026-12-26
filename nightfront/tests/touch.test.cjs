const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scripts = ["tactics.js", "sim.js", "commander.js", "scout.js", "custom-ai.js", "mcp.js", "review.js", "tutorial.js", "game.js"].map(file =>
  new vm.Script(fs.readFileSync(path.join(__dirname, "../app/src/main/assets", file), "utf8"), { filename: file }));

// Run the real game handlers without a browser. Rendering and elapsed time are controlled
// here, but card generation, purchase checks, selection and game state belong to the game.
function battlefield(guest = false, { storage = new Map(), fresh = false, boxUnit = "tank", lobbyOnly = false, updateTest = false, mcpAt } = {}) {
  const nodes = new Map(), drag = [], zoom = [], logs = [];
  let now = 1000, hit, state, pointerId = 0, frame, view, offset = 50;
  const $ = key => {
    if (!nodes.has(key)) nodes.set(key, element());
    return nodes.get(key);
  };
  function element(tag) {
    const classes = new Set(), handlers = {}, attributes = new Map();
    return {
      hidden: true, dataset: {}, style: { setProperty() {} }, children: [], offsetWidth: 100,
      classList: { add: k => classes.add(k), remove: k => classes.delete(k),
        toggle: (k, on) => on ? classes.add(k) : classes.delete(k), contains: k => classes.has(k) },
      append(child) { this.children.push(child); child.parent = this; },
      replaceChildren() { this.children = []; },
      closest(selector) {
        if (selector === "button" && tag === "button") return this;
        if (selector === "[data-id]" && this.dataset.id) return this;
        return null;
      },
      contains(node) { return node === this; },
      querySelector: $, getBoundingClientRect: () => ({ left: 0, width: 100, height: 50 }),
      setPointerCapture() {}, setAttribute: (k, v) => attributes.set(k, v),
      getAttribute: k => attributes.get(k),
      insertAdjacentHTML(where,html) { if(where==="beforeend")this.innerHTML+=html; },
      addEventListener(type, handler) { (handlers[type] ??= []).push(handler); },
      fire(e) {
        this["on" + e.type]?.(e);
        for (const fn of handlers[e.type] || []) fn(e);
      },
    };
  }
  const field = $("#field");
  const chargeButton = element("button");
  chargeButton.dataset.action = "charge";
  nodes.set("#charge", chargeButton);
  const worldAt = x => x + offset;
  const pan = x => { offset = Math.max(0, Math.min(game.Sim.WIDTH - 1000, x)); };
  const hitSite = (id, position, x, y) =>
    Math.abs(position - worldAt(x)) <= game.Sim.catalog[id].width / 2 + 10 && y > 200;
  const pickBuildings = (s, side, x, y) => s.units.filter(u =>
    u.side === side && u.slot != null && hitSite(u.id, u.slot, x, y))
    .sort((a, b) => Math.abs(a.slot - worldAt(x)) - Math.abs(b.slot - worldAt(x)) || a.uid - b.uid);
  const document = Object.assign(element(), {
    createElement: element, elementFromPoint: () => hit,
    querySelector: sel => sel === "#minimap" ? null : sel === ".card.chosen"
      ? $("#cards").children.find(b => b.classList.contains("chosen")) : $(sel),
    querySelectorAll: sel => sel === ".card" ? $("#cards").children : sel === "[data-spell]" ? $("#spells").children : [],
  });
  const game = vm.createContext({
    document, innerWidth: 1000, innerHeight: 500, performance: { now: () => now },
    console: { error: console.error, info: message => logs.push(message) },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) },
    requestAnimationFrame(fn) { frame = fn; }, setTimeout() {}, clearTimeout() {},
    Sfx: { play() {}, combat() {}, unlock() {}, enabled: () => false },
    Renderer: {
      icon() {}, frame(s, side, t, selected, plan, squad, preview) {
        state = s; view = { state, side, selected, plan, squad, preview };
      },
      drag(dx) { drag.push(dx); pan(offset - dx); }, center: x => pan(x - 500),
      magnify: x => zoom.push(x), worldAt, hitSite, pickBuildings,
      inBox(s, side, box) {
        const unit = s.units.find(u => u.side === side && u.id === boxUnit);
        return unit && worldAt(box.x1) <= unit.x && worldAt(box.x2) >= unit.x && box.y1 < 220 && box.y2 > 220
          ? [unit.uid] : [];
      },
      pickUnit: () => null,
    },
  });
  game.window = game;
  if(updateTest){
    $("#buildVersion").textContent="v1.13.3";
    game.Locale={english:false};
    game.AbortController=AbortController;
    game.Room={checkRelease(){logs.push("check");},downloadUpdate(v){logs.push("download "+v);},
      cancelUpdate(){logs.push("cancel");},installUpdate(){logs.push("install");}};
    vm.runInContext(fs.readFileSync(path.join(__dirname,"../app/src/main/assets/updates.js"),"utf8"),game);
  }
  const mcp=mcpAt && mockMcp(game);
  for (const script of scripts) script.runInContext(game);
  // Small fixtures keep isolated building and gesture tests on an empty field.
  // Opening-screen and navigation tests use the complete, fortified battlefield.
  if (!fresh) {
    const create = game.Sim.create;
    game.Sim.create = options => create({ ...options, sandbox: true });
  }

  function touch(target, points, cancel = false) {
    pointerId++;
    // Captured events still bubble through the pressed card when released over the map.
    function send(type, [clientX, clientY]) {
      now += 12;
      hit = (target.dataset.id || target.dataset.spell) && clientY < 300 ? field : target;
      const e = { type, pointerId, target, clientX, clientY, isPrimary: true,
        buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0 };
      for (let node = target; node; node = node.parent) node.fire(e);
      document.fire(e);
    }
    send("pointerdown", points[0]);
    for (const p of points.slice(1)) send("pointermove", p);
    send(cancel ? "pointercancel" : "pointerup", points.at(-1));
  }
  function action(name, key) {
    const button = element("button");
    if (key === undefined) button.dataset.action = name;
    else button.dataset.key = key;
    touch(button, [[100, 450]]);
  }
  function control(dataset) {
    const button=element("button");
    Object.assign(button.dataset, dataset);
    touch(button, [[100, 450]]);
  }
  if(updateTest)return {game,$,action,logs};
  let room;
  if (guest === "host" || lobbyOnly) {
    const sent = [], address="192.168.4.1";
    let active=false, closed=0, created=0;
    const create=game.Sim.create;
    game.Sim.create=options=>{created++;return create(options);};
    game.Room = {
      ...game.Room,
      host(){ active=true; },
      join(ip){ assert.equal(ip,address);active=true; },
      close(){ if(active)closed++;active=false; },
      send(text){ sent.push(JSON.parse(text)); }
    };
    function open() {
      action("lan");
      if(guest==="host")action("host");
      else {
        action("join");
        if($("#ip").textContent!==address)for (const digit of address)action(null,digit);
        action("connect");
      }
      game.lanEvent("connected",address);
    }
    room={sent,open,event:game.lanEvent,receive(order){game.lanEvent("message",JSON.stringify(order));},
      drop(){game.lanEvent("closed","对方已离开或网络中断");},
      get closed(){return closed;},get created(){return created;}};
    if(mcpAt==="lan")action("lan");
    else if(mcpAt!=="map")open();
    if(lobbyOnly)return {$,action,room,back:game.goBack,sim:game.Sim,mcp,touch,control,field,drag,worldAt,
      get view(){return view;},
      wait(ms){frame(now+=ms);},get state(){return state;}};
    action("ready");
    room.receive({type:"ready",ready:true});
  } else if (guest) {
    room = joinFullMatch(game, action);
    frame(now+=17);
  }
  else {
    action("solo");
    if (!fresh) {
      assert.equal(game.Sim.command(state, 0, { type: "buy", id: "wall", position: 350 }), "");
      game.Sim.step(state, game.Sim.catalog.wall.time);
    }
  }
  assert.equal($("#match").hidden, false, $("#reason").textContent);
  if (!fresh) pan(50);
  zoom.length = 0;
  const mine = $("#cards").children.find(b => b.dataset.id === "mine");
  const bunker = $("#cards").children.find(b => b.dataset.id === "bunker");
  const read = () => { frame(now += 17); return view; };
  function holdInfo(id) {
    control({tab:game.Sim.catalog[id].group});
    const target = $("#cards").children.find(b=>b.dataset.id===id);
    const pointer = {target,pointerId:++pointerId,clientX:400,clientY:410,isPrimary:true};
    const previous = game.setTimeout;
    let show;
    game.setTimeout = (fn,ms)=>{ if(ms===360) show=fn; };
    try {
      $("#cards").fire({...pointer,type:"pointerdown"});
      assert.ok(show,"missing hold timer for "+id);
      show();
      assert.equal($("#info").hidden,false);
      return $("#info").innerHTML;
    } finally {
      game.setTimeout=previous;
      document.fire({...pointer,type:"pointerup"});
      assert.equal($("#info").hidden,true);
    }
  }
  return { document, mcp, $, drag, zoom, touch, action, control, field, mine, bunker, room, logs, sim:game.Sim, tutorial:game.Tutorial, queue: state.teams[0].queue, back: game.goBack,
    holdInfo,
    read, worldAt, advance: seconds => game.Sim.step(state, seconds), difficulties: game.Sim.difficulties,
    troops: state.units.slice(0, 3), wall: state.units.find(u => u.id === "wall") };
}

test("solo modifiers persist across launches and appear only on results even after disabling",()=>{
  const storage=new Map();
  const b=battlefield(false,{storage,fresh:true});
  b.action("home");
  b.action("settings");
  assert.equal(b.$("#dialog").innerHTML.match(/aria-checked="false"/g).length,5);
  assert.match(b.$("#dialog").innerHTML,/无限兵力.*卡死.*崩溃/);
  b.control({mod:"gold"});
  b.control({mod:"cooldown"});
  b.back();
  assert.equal(b.$("#overlay").hidden,true);
  const c=battlefield(false,{storage,fresh:true});
  const {$,action,control,read,back}=c;
  c.touch($("#difficulties").children[4],[[340,140]]);
  const {state}=read();
  assert.equal(state.difficulty,4);
  assert.equal($("#gold").textContent,"∞");
  assert.equal($("#modBadge").hidden,false);
  action("compareEconomy");
  assert.equal($("#ownGold").textContent,"∞");
  assert.equal($("#foeGold").textContent,500);
  control({tab:"elite"});
  const card=$("#cards").children.find(b=>b.dataset.id==="apocalypse");
  for(let i=0;i<3;i++)c.touch(card,[[25,430]]);
  assert.deepEqual(Array.from(state.teams[0].queue,q=>q.id),Array(3).fill("apocalypse"));
  action("pause");action("settings");control({mod:"gold"});
  assert.equal($("#gold").textContent,500);
  assert.equal($("#modBadge").hidden,false);
  control({mod:"cooldown"});
  assert.equal($("#modBadge").hidden,true);
  action("settingsDone");
  assert.match($("#dialog").innerHTML,/战斗暂停/);
  assert.equal(c.sim.buyCooldown(state,0,"apocalypse"),30);
  back();
  state.teams[1].hp=0;
  state.winner=0;
  read();
  assert.match($("#dialog").innerHTML,/战斗胜利.*噩梦.*不保存复盘.*已使用修改器.*无限金币.*生产无冷却/);
  assert.doesNotMatch($("#dialog").innerHTML,/瞬间生产|无限能量|无修改通关|data-action="review"/);
  assert.equal(storage.has("nightfront.reports.v1"),false);
});

test("instant production clears a full queue, unlimited skills ignore energy, all four are disclosed together",()=>{
  const storage=new Map([["nightfront.freeGold","1"],["nightfront.noCooldown","1"]]);
  const b=battlefield(false,{storage,fresh:true});
  const {$,action,control,read,back}=b;
  const {state}=read(), team=state.teams[0];
  control({tab:"elite"});
  const tank=$("#cards").children.find(card=>card.dataset.id==="apocalypse");
  for(let i=0;i<b.sim.MAX_QUEUE;i++)b.touch(tank,[[30,420]]);
  assert.equal(team.queue.length,b.sim.MAX_QUEUE);
  action("pause");action("settings");
  control({mod:"instant"});
  assert.equal(team.queue.length,0);
  assert.equal($("#productionRate").textContent,"即时");
  assert.equal(team.stats.trained,b.sim.MAX_QUEUE);
  assert.equal($("#strike b").textContent,"0/100");
  control({mod:"skills"});
  assert.equal($("#strike b").textContent,"∞");
  assert.equal($("#energyHelp").hidden,true);
  assert.equal($("#freeSkillHelp").hidden,false);
  back();back();
  b.touch(tank,[[30,420]]);
  assert.equal(team.stats.trained,b.sim.MAX_QUEUE+1);
  action("skills");
  control({spell:"haste"});control({spell:"haste"});
  assert.equal(team.stats.skills.haste,2);
  assert.equal(team.energy,0);
  state.teams[0].hp=0;
  state.winner=1;
  read();
  assert.match($("#dialog").innerHTML,/基地陷落.*无限金币.*生产无冷却.*瞬间生产.*技能无限能量、无冷却/);
  assert.doesNotMatch($("#dialog").innerHTML,/data-action="review"|无修改通关/);
  assert.equal(storage.has("nightfront.reports.v1"),false);
  const next=battlefield(false,{storage,fresh:true});
  assert.equal(next.$("#strike b").textContent,"∞");
  assert.equal(next.$("#productionRate").textContent,"即时");
});

for(const [mod,label] of [["gold","无限金币"],["cooldown","生产无冷却"],["instant","瞬间生产"],["skills","技能无限能量、无冷却"],["army","无限兵力"]])
test("using only "+mod+" preserves the previous debrief and does not mark the next game",()=>{
  const storage=new Map(), b=battlefield(false,{storage,fresh:true});
  const {$,action,control,back,read}=b;
  const win=()=>{
    action("attack");
    const {state}=read();
    state.teams[1].hp=0;state.winner=0;
    read();
    return $("#dialog").innerHTML;
  };
  assert.match(win(),/无修改通关.*data-action="review"/);
  const saved=storage.get("nightfront.reports.v1");
  assert.equal(JSON.parse(saved).length,1);
  action("solo");action("pause");action("settings");
  control({mod});control({mod});back();back();
  b.touch($("#difficulties").children[4],[[340,140]]);
  const marked=win();
  assert.ok(marked.includes(label));
  assert.equal(marked.match(/<span>/g).length,1);
  assert.doesNotMatch(marked,/无修改通关|data-action="review"/);
  assert.equal(storage.get("nightfront.reports.v1"),saved);
  action("home");action("review");
  assert.match($("#dialog").innerHTML,/1 \/ 1/);
  back();action("solo");
  assert.match(win(),/无修改通关.*data-action="review"/);
  assert.equal(JSON.parse(storage.get("nightfront.reports.v1")).length,2);
});

test("unlimited army has a local warning, persists and restores the cap without removing deployed units",()=>{
  const storage=new Map([["nightfront.freeGold","1"],["nightfront.noCooldown","1"],["nightfront.instant","1"]]);
  const b=battlefield(false,{storage,fresh:true});
  b.action("pause");b.action("settings");b.control({mod:"army"});
  assert.equal(b.$("#armyCount").textContent,"3/∞");
  const c=battlefield(false,{storage,fresh:true});
  c.control({tab:"elite"});
  const tank=c.$("#cards").children.find(card=>card.dataset.id==="apocalypse");
  for(let i=0;i<120;i++)c.touch(tank,[[30,420]]);
  assert.equal(c.$("#armyCount").textContent,"123/∞");
  c.action("pause");c.action("settings");c.control({mod:"army"});
  assert.equal(c.$("#armyCount").textContent,"123/120");
  c.back();c.back();c.touch(tank,[[30,420]]);
  assert.equal(c.$("#armyCount").textContent,"123/120");
  assert.match(c.$("#toast").textContent,/兵力/);
});

test("saved solo preferences never reach a LAN room or its menu",()=>{
  for(const guest of [true,"host"]){
    const storage=new Map([["nightfront.freeGold","1"],["nightfront.noCooldown","1"],["nightfront.freeSkills","1"],["nightfront.instant","1"],["nightfront.unlimitedArmy","1"]]);
    const b=battlefield(guest,{storage,fresh:guest==="host"});
    b.action("pause");
    assert.doesNotMatch(b.$("#dialog").innerHTML,/data-action="settings"/);
    b.action("settings");b.control({mod:"gold"});
    const {state}=b.read();
    assert.equal(state.modifiers,undefined);
    assert.notEqual(b.$("#gold").textContent,"∞");
    assert.notEqual(b.$("#strike b").textContent,"∞");
    assert.notEqual(b.$("#productionRate").textContent,"即时");
    assert.match(b.$("#armyCount").textContent,/\/120$/);
    assert.equal(b.$("#modBadge").hidden,true);
    if(guest===true){
      b.room.finish();
      assert.match(b.$("#dialog").innerHTML,/data-action="review"/);
      assert.doesNotMatch(b.$("#dialog").innerHTML,/已使用修改器|无修改通关/);
      assert.equal(JSON.parse(storage.get("nightfront.reports.v1")).length,1);
    }
  }
});

test("formation shortcut shows the complete build list and resumes the selected lesson",()=>{
  const b=battlefield(false,{fresh:true}),{$,action,tutorial}=b;
  const frames=[];
  tutorial.create=()=> (index,time,list=false)=>frames.push([index,list]);
  action("home");action("tutorial");action("lessonNext");
  action("lessonTactics");
  const first=tutorial.tacticsStart;
  assert.equal(tutorial.steps.length-first,6);
  assert.equal($(".lessonProgress strong").textContent,"01 / 06");
  action("lessonRoster");
  assert.deepEqual(frames.at(-1),[first,true]);
  action("lessonRoster");
  assert.deepEqual(frames.at(-1),[first,false]);
  action("lessonNext");action("lessonBasics");
  assert.deepEqual(frames.at(-1),[1,false]);
  action("lessonTactics");
  assert.deepEqual(frames.at(-1),[first+1,false]);
  action("back");
  assert.equal($("#overlay").hidden,true);
});

test("tutorial steps loop independently, exit at any step and return to a fresh menu",()=>{
  const b=battlefield(false,{fresh:true}), {$,action,read,tutorial}=b;
  const frames=[];
  tutorial.create=canvas=>{
    assert.equal(canvas,$("#demo"));
    return (index,time)=>frames.push({index,time});
  };
  action("home");
  action("tutorial");
  assert.equal($('[data-action="lessonPrev"]').disabled,true);
  action("lessonNext");
  read();
  assert.equal(frames.at(-1).index,1);
  assert.ok(frames.at(-1).time>0);
  action("lessonPrev");
  assert.equal(frames.at(-1).index,0);
  action("lessonNext");
  b.back();
  const count=frames.length;
  read();
  assert.equal(frames.length,count);
  assert.equal($("#overlay").hidden,true);
  assert.equal($("#home").hidden,false);
  action("tutorial");
  action("back");
  assert.equal($("#overlay").hidden,true);
  action("tutorial");
  for (const [index,step] of tutorial.steps.entries()) {
    assert.equal($("#match").hidden,true);
    assert.equal(frames.at(-1).index,index);
    assert.equal($(".lessonText h3").textContent,step.title);
    assert.equal($(".lessonText p").textContent,step.action);
    assert.equal($('[data-action="lessonNext"]').textContent,index===tutorial.steps.length-1?"完成教程":"下一步");
    action("lessonNext");
  }
  assert.equal($("#overlay").hidden,true);
  action("solo");
  assert.equal(read().state.time,0);
});

test("each open sector is directly accessible from the battlefield menu",()=>{
  const b=battlefield(false,{fresh:true});
  for (const i of b.sim.OPEN_SECTORS) {
    b.action("navigate");
    b.control({sector:i===7?"middle":"gap"+i});
    assert.equal(b.worldAt(500),(i+.5)*b.sim.SCREEN);
  }
});

const enterRoom=role=>battlefield(role,{fresh:true,lobbyOnly:true});
const transfer=(from,to)=>from.room.sent.splice(0).forEach(m=>to.room.receive(m));
const readyButton='[data-action="ready"]';

// Simulate the local HTTP bridge. JSON-RPC parsing, seat ownership, UI
// dispatch and the two LAN endpoints are the actual production handlers.
function mockMcp(game) {
  let opened=0,closed=0,id=0;
  const replies=new Map();
  game.Room={
    close(){},mcpOpen(){opened++;game.mcpEvent("port","38262");},
    mcpClose(){closed++;},
    mcpReply(requestId,json){replies.set(requestId,JSON.parse(json));}
  };
  return {
    get opened(){return opened;},get closed(){return closed;},
    async call(name,args={}) {
      const requestId="http-"+(++id);
      const msg={jsonrpc:"2.0",method:"tools/call",id,params:{name,arguments:args}};
      await game.mcpEvent("request",requestId,JSON.stringify(msg));
      const reply=replies.get(requestId);
      if(!reply)return;
      assert.equal(reply.id,msg.id);
      if(reply.error)throw Error(reply.error.message);
      const result=reply.result;
      if(result.isError)throw Error(result.content[0].text);
      return JSON.parse(result.content[0].text);
    }
  };
}
const delegateButton='[data-action="delegate"]';
const localSeat=(role,mcpAt)=>battlefield(role,{fresh:true,lobbyOnly:true,mcpAt});
function delegate(b) {
  assert.match(b.$("#dialog").innerHTML,/data-action="delegate"/);
  b.action("delegate");
  assert.equal(b.$(delegateButton).getAttribute("aria-checked"),"true");
  assert.equal(b.$("#mcpAddress").textContent,"http://127.0.0.1:38262/mcp");
  assert.equal(b.$("#match").classList.contains("observing"),true);
}

test("two game MCP endpoints can host and join from LAN, ready independently and play on separate sides",async()=>{
  const h=localSeat("host","lan"),g=localSeat(true,"lan");
  for(const b of [h,g]) {
    delegate(b);
    assert.equal((await b.mcp.call("observe")).phase,"disconnected");
    await assert.rejects(b.mcp.call("act",{op:"main"}),/No active PvP/);
    b.action("host"); // disabled locally while delegated
    assert.equal((await b.mcp.call("observe")).phase,"disconnected");
  }
  const address="192.168.4.1";
  assert.equal((await h.mcp.call("host")).phase,"hosting");
  h.room.event("hosting",address);
  assert.deepEqual((await h.mcp.call("observe")).addresses,[address]);
  assert.equal((await g.mcp.call("join",{address})).phase,"connecting");
  h.room.event("connected",address);
  g.room.event("connected",address);
  transfer(h,g);transfer(g,h);
  for(const b of [h,g]) {
    assert.equal(b.$("#hostRole").textContent,"MCP 代理");
    assert.equal(b.$("#guestRole").textContent,"MCP 代理");
    assert.equal(b.$(readyButton).disabled,true);
    b.action("ready");
    assert.equal((await b.mcp.call("observe")).youReady,false);
  }
  assert.equal((await h.mcp.call("ready",{ready:true})).youReady,true);
  transfer(h,g);
  const lobby=await g.mcp.call("observe");
  assert.ok(lobby.hostReady && !lobby.youReady);
  assert.equal(h.room.created,0);
  await g.mcp.call("ready",{ready:true});
  transfer(g,h);transfer(h,g);
  assert.equal(h.room.created,1);
  for(const b of [h,g]) {
    b.wait(50);
    assert.equal((await b.mcp.call("observe")).phase,"battle");
    assert.deepEqual((await b.mcp.call("observe",{center:b.sim.WIDTH})).units,[]);
    assert.equal(b.$("#modBadge").textContent,"MCP 观战");
    b.action("attack");
    b.action("select");
    b.control({spell:"drop"});
    b.touch(b.$("#cards").children.find(c=>c.dataset.id==="mine"),[[100,420]]);
    b.touch(b.field,[[40,120],[240,270]]);
    b.wait(50);
    assert.deepEqual(b.drag,[200]);
    assert.ok(!b.view.squad && !b.view.plan && !b.view.preview);
    const x=b.worldAt(500);
    const obs=await b.mcp.call("observe");
    assert.equal(b.worldAt(500),x);
    assert.equal(obs.energy,0);
    assert.deepEqual(obs.queue,[]);
  }
  assert.deepEqual(g.room.sent,[]);
  assert.ok((await h.mcp.call("act",{op:"buy",id:"mine"})).sent);
  assert.ok((await g.mcp.call("act",{op:"buy",id:"rifle"})).sent);
  transfer(g,h);
  h.wait(100);transfer(h,g);
  assert.deepEqual((await h.mcp.call("observe")).queue.map(o=>o.id),["mine"]);
  assert.deepEqual((await g.mcp.call("observe")).queue.map(o=>o.id),["rifle"]);
  for(const b of [h,g])await assert.rejects(b.mcp.call("act",{op:"main",side:1}),/Invalid arguments/);

  h.action("pause");
  h.action("delegate");
  assert.equal(h.mcp.closed,1);
  assert.equal(h.$("#match").classList.contains("observing"),false);
  assert.equal(await h.mcp.call("act",{op:"main"}),undefined);
  h.back();
  h.action("attack");
  assert.ok(h.state.teams[0].energy>0);
  assert.equal(g.mcp.closed,0);
  assert.ok((await g.mcp.call("act",{op:"main"})).sent);
  transfer(g,h);
  assert.ok(h.state.teams[1].energy>0);
  h.state.teams[1].hp=0;
  h.state.winner=0;
  h.wait(110);
  transfer(h,g);
  for(const b of [h,g]){
    assert.match(b.$("#dialog").innerHTML,/本局已开启 MCP.*data-action="review"/);
    b.action("review");
    assert.match(b.$("#dialog").innerHTML,/联机 · MCP/);
  }
});

test("delegation in a joined lobby only replaces its own player and can be revoked before ready",async()=>{
  const h=enterRoom("host"),g=localSeat(true,"lobby");
  transfer(h,g);
  delegate(g);
  transfer(g,h);
  assert.equal(h.$("#guestRole").textContent,"MCP 代理");
  assert.equal(h.$(readyButton).disabled,false);
  assert.equal(g.$(readyButton).disabled,true);
  await g.mcp.call("ready",{ready:true});
  transfer(g,h);transfer(h,g);
  assert.equal(h.$("#hostReady").textContent,"未准备");
  assert.equal((await g.mcp.call("observe")).youReady,true);
  g.action("delegate");
  transfer(g,h);
  assert.equal(h.$("#guestRole").textContent,"来宾");
  assert.equal(g.$(readyButton).disabled,false);
  g.action("ready");
  transfer(g,h);transfer(h,g);
  assert.equal(h.$("#guestReady").textContent,"未准备");
  assert.equal(g.room.closed,0);
});

test("the live PvP menu delegates the current army and leaving clears it before a new room",async()=>{
  const h=localSeat("host","lobby");
  h.action("ready");
  h.room.receive({type:"ready",ready:true});
  h.action("pause");
  delegate(h);
  const before=await h.mcp.call("observe");
  assert.equal(before.phase,"battle");
  const tank=before.units.find(u=>u.own && u.id==="tank");
  assert.ok((await h.mcp.call("act",{op:"move",units:[tank.ref],x:5100})).sent);
  assert.equal(h.state.units.find(u=>u.side===0 && u.id==="tank").destination,5100);
  assert.equal((await h.mcp.call("leave")).phase,"disconnected");
  assert.equal(h.room.closed,1);
  assert.equal(h.mcp.closed,0);
  await h.mcp.call("host");
  h.room.event("connected","192.168.4.1");
  await h.mcp.call("ready",{ready:true});
  h.room.receive({type:"ready",ready:true});
  const next=await h.mcp.call("observe");
  assert.equal(next.phase,"battle");
  assert.ok(next.units.every(u=>u.ref!==tank.ref));
  await assert.rejects(h.mcp.call("act",{op:"advance",units:[tank.ref]}),/vision/);
});

test("leaving LAN closes that endpoint before a separate solo delegation",async()=>{
  const b=localSeat("host","lan");
  delegate(b);
  b.back();
  assert.equal(b.mcp.closed,1);
  b.action("solo");
  assert.equal(await b.mcp.call("act",{op:"buy",id:"mine"}),undefined);
  b.action("soloMcp");
  delegate(b);
  assert.equal(b.mcp.opened,2);
  assert.equal((await b.mcp.call("observe")).mode,"solo");
});

test("solo MCP starts clean, respects scouting, locks cheats and persists a marked report",async()=>{
  const storage=new Map([["nightfront.freeGold","1"],["nightfront.noCooldown","1"]]);
  const b=battlefield(false,{storage,fresh:true,mcpAt:"solo"});
  b.action("soloMcp");
  delegate(b);
  const call=b.mcp.call;
  for(const name of ["host","join","leave","assist","autoToggle"])await assert.rejects(call(name),/Unknown tool/);
  assert.equal((await call("observe")).phase,"lobby");
  await assert.rejects(call("act",{op:"main"}),/not running/);
  assert.equal((await call("ready",{ready:true})).phase,"battle");
  const state=b.read().state;
  assert.ok(!state.usedModifiers && !state.modifiers);
  assert.equal(b.$("#assist").disabled,true);
  assert.deepEqual((await call("observe",{center:b.sim.WIDTH})).units,[]);
  b.touch(b.mine,[[110,420]]);
  b.touch(b.field,[[50,140],[250,140]]);
  assert.deepEqual(b.drag,[200]);
  assert.equal(state.teams[0].queue.length,0);
  await call("act",{op:"buy",id:"mine"});
  assert.equal(state.teams[0].queue.length,1);
  assert.ok(state.teams[0].gold<500);
  b.action("pause");
  b.action("delegate");
  b.action("settings");
  b.control({mod:"gold"});
  assert.ok(!state.usedModifiers);
  b.back();
  state.teams[1].hp=0;
  state.winner=0;
  b.read();
  assert.match(b.$("#dialog").innerHTML,/未使用修改器 · 本局已开启 MCP.*data-action="review"/);
  assert.doesNotMatch(b.$("#dialog").innerHTML,/无修改通关/);
  assert.equal(JSON.parse(storage.get("nightfront.reports.v1"))[0].mcp,true);
  b.action("solo");
  assert.equal(b.read().state.modifiers.gold,true);
});

test("live solo handover preserves the current fight and remains observable through the result",async()=>{
  const b=battlefield(false,{fresh:true,mcpAt:"solo"});
  b.touch(b.mine,[[110,420]]);
  const state=b.read().state;
  assert.ok(state.ai);
  b.action("pause");
  delegate(b);
  assert.equal((await b.mcp.call("observe")).phase,"battle");
  assert.equal((await b.mcp.call("observe")).queue[0].id,"mine");
  await b.mcp.call("act",{op:"buy",id:"rifle"});
  b.back();
  assert.equal(b.read().state,state);
  state.teams[0].hp=0;
  state.winner=1;
  b.read();
  assert.equal((await b.mcp.call("observe")).outcome,"loss");
  b.action("review");
  assert.match(b.$("#dialog").innerHTML,/中等 · MCP/);
  b.back();
  b.action("solo");
  assert.equal(b.mcp.closed,1);
});

test("modified battles cannot switch to MCP after issuing orders",()=>{
  const b=battlefield(false,{fresh:true,mcpAt:"solo",storage:new Map([["nightfront.freeGold","1"]])});
  b.touch(b.mine,[[110,420]]);
  b.action("pause");
  b.action("settings");
  b.control({mod:"gold"});
  b.back();
  b.action("delegate");
  assert.equal(b.mcp.opened,0);
});

test("LAN waits without starting either simulation, supports cancellation and starts on host frame zero",()=>{
  const h=enterRoom("host"), g=enterRoom(true);
  assert.deepEqual(h.room.sent,[{type:"lobby",ready:[false,false]}]);
  transfer(h,g);
  for(const b of [h,g]){
    b.wait(60_000);
    assert.equal(b.room.closed,0);
    assert.equal(b.room.created,0);
    assert.equal(b.state,null);
    assert.equal(b.$("#match").hidden,true);
    assert.equal(b.$(readyButton).textContent,"准备");
  }
  h.action("ready");
  transfer(h,g);
  assert.equal(g.$("#hostReady").textContent,"已准备");
  h.action("ready");
  transfer(h,g);
  assert.equal(g.$("#hostReady").textContent,"未准备");
  g.action("ready");
  g.action("ready"); // no double submission while waiting for the host's reply
  assert.equal(g.$(readyButton).disabled,true);
  assert.deepEqual(g.room.sent,[{type:"wingCodec",version:1},{type:"ready",ready:true}]);
  transfer(g,h);
  transfer(h,g);
  assert.equal(g.$(readyButton).textContent,"取消准备");
  assert.equal(h.$("#guestReady").textContent,"已准备");
  g.wait(60_000);
  assert.equal(g.room.closed,0);
  g.action("ready");
  transfer(g,h);
  transfer(h,g);
  assert.equal(h.$("#guestReady").textContent,"未准备");
  assert.equal(h.room.created,0);
  g.action("ready");
  transfer(g,h);
  transfer(h,g);
  h.action("ready");
  assert.equal(h.room.created,1);
  assert.deepEqual(h.room.sent[0],{type:"lobby",ready:[true,true]});
  g.room.receive(h.room.sent.shift());
  assert.equal(g.$("#match").hidden,true);
  assert.equal(h.room.sent.length,1);
  assert.equal(h.room.sent[0].type,"state");
  transfer(h,g);
  assert.equal(g.room.created,0);
  for(const b of [h,g]){
    assert.equal(b.$("#match").hidden,false,b.$("#reason").textContent);
    assert.equal(b.state.time,0);
    assert.equal(b.state.tick,0);
  }
  h.wait(100);
  transfer(h,g);
  g.wait(100);
  assert.ok(h.state.time>0);
  assert.equal(g.state.time,h.state.time);
});

test("negotiated wing snapshots round-trip full coordinates, health, bank and heading",()=>{
  const h=enterRoom("host"), g=enterRoom(true);
  transfer(h,g);
  g.action("ready");
  transfer(g,h);
  h.action("ready");
  transfer(h,g);
  const {sim}=h;
  const rows=[[{id:"carrier",count:4,x:155}],[{id:"carrier",count:4,x:155}]];
  const ships=sim.training(rows).units;
  h.state.units=ships.map(u=>({...u,uid:h.state.nextUid++,cooldown:0}));
  h.wait(100);
  const packet=h.room.sent.at(-1);
  assert.equal(packet.s.wingCodec,1);
  assert.equal(packet.s.wings.length,80);
  assert(packet.s.wings.every(w=>Array.isArray(w) && w.length===8));
  transfer(h,g);
  g.wait(100);
  assert.equal(g.room.closed,0);
  assert.deepEqual(JSON.parse(JSON.stringify(g.state.wings)),JSON.parse(JSON.stringify(sim.playerView(h.state,1).wings)));
  packet.s.wings[0][1]="invalid";
  g.room.receive(packet);
  assert.equal(g.room.closed,1);
});

test("host ignores early commands, invalid ready flags and late lobby packets including from an MCP guest",()=>{
  const h=enterRoom("host");
  h.room.receive({type:"player",kind:"mcp"});
  assert.equal(h.$("#guestRole").textContent,"MCP 代理");
  h.action("ready");
  h.room.sent.length=0;
  for(const m of [{type:"buy",id:"mine"},{type:"lobby",ready:[true,true]},
    {type:"ready",ready:true,side:0},{type:"ready",ready:1},{type:"ready",ready:[true,true]}]){
    h.room.receive(m);
  }
  assert.equal(h.room.created,0);
  assert.deepEqual(h.room.sent,[]);
  h.room.receive({type:"ready",ready:true});
  assert.deepEqual(h.room.sent.map(m=>m.type),["lobby","state"]);
  assert.equal(h.state.teams[1].queue.length,0);
  h.room.sent.length=0;
  h.room.receive({type:"ready",ready:false});
  h.room.receive({type:"buy",id:"mine"});
  assert.equal(h.state.teams[1].queue.length,1);
  assert.deepEqual(h.room.sent,[]);
  h.room.receive({type:"buy",id:"mine"});
  assert.equal(h.room.sent[0].type,"error");
  assert.equal(h.room.created,1);
});

test("leaving, back and disconnection reset lobby state on both sides",()=>{
  const h=enterRoom("host"),g=enterRoom(true);
  transfer(h,g);
  h.room.receive({type:"player",kind:"mcp"});
  h.action("ready");
  h.action("leaveLobby");
  g.back();
  for(const b of [h,g]){
    b.room.receive({type:"ready",ready:true});
    b.wait(10_000);
    assert.equal(b.room.closed,1);
    assert.equal(b.room.created,0);
    b.room.sent.length=0;
    b.room.open();
  }
  transfer(h,g);
  for(const b of [h,g]){
    assert.equal(b.$("#guestRole").textContent,"来宾");
    assert.equal(b.$("#hostReady").textContent,"未准备");
    assert.equal(b.$("#guestReady").textContent,"未准备");
    b.room.drop();
    assert.match(b.$("#reason").textContent,/对方已离开/);
    assert.equal(b.room.closed,2);
  }
});

test("guest rejects unrequested readiness, premature state, nonzero first frame and unresponsive host",()=>{
  const h=enterRoom("host");
  h.action("ready");
  h.room.receive({type:"ready",ready:true});
  const firstFrame=h.room.sent.at(-1);
  for(const m of [{type:"lobby",ready:[false,true]},{type:"lobby",ready:[false,0]},firstFrame]){
    const g=enterRoom(true);
    g.room.receive({type:"lobby",ready:[false,false]});
    g.room.receive(m);
    assert.equal(g.room.closed,1);
    assert.equal(g.$("#match").hidden,true);
  }
  const g=enterRoom(true);
  g.room.receive({type:"lobby",ready:[true,false]});
  g.action("ready");
  g.room.receive({type:"lobby",ready:[true,true]});
  g.room.receive({...firstFrame,s:{...firstFrame.s,time:0.1}});
  assert.equal(g.room.closed,1);
  for(const pending of [false,true]){
    const b=enterRoom(true);
    if(pending){
      b.room.receive({type:"lobby",ready:[false,false]});
      b.action("ready");
    }
    b.wait(8000);
    assert.match(b.$("#reason").textContent,/超时/);
    assert.equal(b.room.closed,1);
  }
});

function joinFullMatch(game, action) {
  const sim = game.Sim, host = sim.create({ ai: false, seed: 45 });
  const rifle = host.units.find(u => u.id === "rifle");
  host.units = [];
  const mine = sim.catalog.mine;
  for (const team of host.teams) team.gold = 10000;
  for (let i = 0; i < 9; i++) {
    const position = sim.BUILD_MIN + i * sim.spacing("mine", "mine");
    for (const side of [0, 1]) assert.equal(sim.command(host, side, { type: "buy", id: "mine", position }), "");
    sim.step(host, Math.max(mine.time, mine.cooldown));
  }
  // Both armies fill every slot. Their firing arcs span the expanded map.
  const squadSize = sim.catalog.rifle.squad;
  const soldiers = sim.MAX_ARMY * squadSize;
  for (const team of host.teams) {
    team.cooldown = 999;
    for (let i = 0; i < sim.MAX_ARMY; i++) {
      const squadId = host.nextUid;
      for (let j = 0; j < squadSize; j++) host.units.push({
        ...rifle, uid: host.nextUid++, squadId, side: team.side,
        x: 160 + (i * squadSize + j) * (sim.WIDTH - 320) / (soldiers - 1),
        cooldown: 999, guard: true, holding: false,
      });
    }
    assert.equal(sim.armyCount(host, team.side), sim.MAX_ARMY);
  }
  sim.updateVision(host);
  const fullCount = 2 * (soldiers + 9);
  assert.equal(sim.playerView(host, 1).units.length, fullCount);
  const sent = [], address = "192.168.4.1";
  const sync = () => {
    const message = JSON.stringify({ type: "state", s: sim.playerView(host, 1) });
    assert.ok(Buffer.byteLength(message) <= 1024 * 1024, "LAN frame exceeds 1 MiB");
    game.lanEvent("message", message);
  };
  game.Room = {
    close() {}, join(ip) { assert.equal(ip, address); },
    send(text) {
      const order = JSON.parse(text);
      if(order.type==="wingCodec"){assert.equal(order.version,1);return;}
      if(order.type==="ready") {
        assert.equal(order.ready,true);
        game.lanEvent("message",JSON.stringify({type:"lobby",ready:[true,true]}));
        game.lanEvent("message",JSON.stringify({type:"state",s:sim.playerView(sim.create({ai:false}),1)}));
        return;
      }
      sent.push(order);
      assert.equal(sim.command(host, 1, order), "");
    },
  };
  action("lan");
  action("join");
  for (const digit of address) action(null, digit);
  action("connect");
  game.lanEvent("connected", address);
  game.lanEvent("message",JSON.stringify({type:"lobby",ready:[true,false]}));
  action("ready");
  sync();
  return { host, sent, sync, fullCount, complete() { sim.step(host, mine.time); sync(); },
    finish() { host.teams[0].hp = 0; host.winner = 1; sync(); },
    lose(uid) { host.units = host.units.filter(u => u.uid !== uid); sync(); } };
}

function repairPanel(battle) {
  const team = battle.read().state.teams[battle.room ? 1 : 0];
  team.energy = 90;
  battle.action("skills");
  const button = battle.$("#spells").children.find(b => b.dataset.spell === "repair");
  return { team, button };
}

test("tap repair, then drag on the battlefield to select only allies inside the final box", () => {
  const b = battlefield();
  const { button, team } = repairPanel(b);
  b.touch(button, [[615, 450]]);
  assert.equal(b.read().preview.id, "repair");
  assert.equal(team.energy, 90);
  assert.equal(team.repair, null);
  const x = 630 - b.worldAt(0);
  b.touch(b.field, [[230, 200], [x, 220]]);
  assert.deepEqual(b.drag, []);
  assert.equal(b.read().preview, null);
  assert.equal(b.$("#repairAim").hidden, true);
  assert.equal(team.energy, 50);
  assert.deepEqual(Array.from(team.repair.ids), Array.from(b.troops.slice(1), u => u.uid));
});

test("dragging repair directly from the button also selects a building, cancelling costs nothing", () => {
  const b = battlefield();
  const { button, team } = repairPanel(b);
  b.touch(button, [[615, 450], [220, 210]], true);
  b.touch(button, [[615, 450], [220, 210], [615, 450]]);
  b.touch(button, [[615, 450], [950, 210]]);
  assert.equal(b.read().preview, null);
  assert.equal(team.repair, null);
  assert.equal(team.energy, 90);
  b.touch(button, [[615, 450], [220, 210]]);
  assert.ok(team.repair.ids.includes(b.wall.uid));
  assert.equal(team.energy, 50);
  assert.equal(b.$("#repairAim").hidden, true);
});

test("guest repair sends the mirrored local position once and leaves selection to the host", () => {
  const b = battlefield(true);
  const { button } = repairPanel(b);
  b.touch(button, [[615, 450]]);
  const position = b.read().preview.position;
  b.touch(b.field, [[position - b.worldAt(0), 220]]);
  assert.deepEqual(b.room.sent, [{ type: "skill", id: "repair", position }]);
  b.room.sync();
  assert.ok(b.read().state.teams[1].repair.ids.length);
});

test("all seven skills are available and shield can be dragged without issuing an attack", () => {
  const b = battlefield();
  const { team } = repairPanel(b);
  const panel = b.$("#spells").children;
  assert.deepEqual(panel.map(x => x.dataset.spell), ["strike", "drop", "repair", "shield", "emp", "haste", "cruise"]);
  const shield = panel.find(x => x.dataset.spell === "shield");
  b.touch(shield, [[640, 430], [210, 214]]);
  assert.equal(team.energy, 25);
  assert.ok(team.shield.ids.includes(b.wall.uid));
  assert.ok(b.troops[0].shieldHp > 0);
  assert.ok(b.troops.every(u => u.holding));
  assert.equal(b.read().preview, null);
  assert.equal(b.$("#repairAim").hidden, true);
});

test("EMP requires scouted enemies, then locks a visible tank without affecting infantry", () => {
  const b = battlefield();
  const { state } = b.read();
  const { team } = repairPanel(b);
  const emp = b.$("#spells").children.find(x => x.dataset.spell === "emp");
  b.touch(emp, [[720, 420]]);
  assert.equal(b.read().preview, null);
  assert.equal(team.energy, 90);
  const enemy = state.units.filter(u => u.side === 1);
  for (const u of enemy) u.x = 650;
  b.sim.updateVision(state);
  b.touch(emp, [[720, 420]]);
  const { preview } = b.read();
  assert.equal(preview.id, "emp");
  assert.equal(preview.valid, true);
  b.touch(b.field, [[650 - b.worldAt(0), 220]]);
  const tank = enemy.find(u => u.id === "tank");
  assert.equal(team.energy, 20);
  assert.deepEqual([...team.emp.ids], [tank.uid]);
  assert.ok(tank.empUntil > state.time);
  assert.equal(b.$("#repairAim").hidden, true);
});

test("camera starts at the first fort, can visit each side's three lines and follows relocated supply", () => {
  const b = battlefield(false,{fresh:true});
  const { state } = b.read();
  const center = () => b.worldAt(500);
  assert.equal(center(),b.sim.LINES[0]);
  assert.equal(b.$("#armyCount").textContent,"3/120");
  b.touch(b.field,[[500,220]]);
  assert.match(b.$("#inspect strong").textContent,/一线固定塔/);
  assert.equal(b.$("#inspect .gold").hidden,true);
  b.back();
  for (const sector of ["1","2","3","-1","-2","-3"]) {
    b.action("navigate");
    assert.equal(b.$("#sectors").hidden,false);
    b.control({sector});
    const anchor=b.sim.LINES[Math.abs(Number(sector))-1];
    assert.equal(center(),Number(sector)>0?anchor:b.sim.WIDTH-anchor);
    assert.equal(b.$("#sectors").hidden,true);
  }
  b.action("navigate");
  b.back();
  assert.equal(b.$("#sectors").hidden,true);
  b.control({sector:"middle"});
  assert.equal(center(),b.sim.WIDTH/2);
  state.supply={x:3950,kind:"gold",blockedSide:null};
  b.action("supply");
  assert.equal(center(),3950);
});

test("two tapped mines build at the rear and expose consolidated yield, health and sale value", () => {
  const b = battlefield(false,{fresh:true});
  const { state } = b.read();
  for(let i=0;i<2;i++) {
    const view=b.worldAt(0);
    b.touch(b.mine,[[210,435]]);
    assert.equal(b.queue[0].position,b.sim.BUILD_MIN+i*b.sim.spacing("mine","mine"));
    assert.equal(b.read().plan,null);
    assert.equal(b.worldAt(0),view);
    b.advance(6);
  }
  const mine=state.units.find(u=>u.id==="mine" && !u.side);
  assert.equal(mine.level,1);
  b.control({sector:"home"});
  b.touch(b.field,[[mine.x-b.worldAt(0),220]]);
  assert.match(b.$("#inspect strong").textContent,/1 级 ×2/);
  assert.match(b.$("#inspect small").textContent,/耐久 600\/600/);
  assert.match(b.$("#inspect small").textContent,/\+20 金\/秒/);
  assert.equal(b.$("#inspect .gold").textContent,"拆除 +190");
});

for(const id of ["mine","factory"]) test(id+" only orders on release inside the card and never drags the camera",()=>{
  const b=battlefield(false,{fresh:true}), state=b.read().state;
  const card=b.$("#cards").children.find(el=>el.dataset.id===id);
  const start=state.teams[0].gold;
  b.touch(card,[[245,425],[75,214]]);
  b.touch(card,[[245,425]],true);
  assert.equal(b.read().plan,null);
  assert.equal(b.$("#info").hidden,true);
  assert.equal(b.queue.length,0);
  assert.equal(state.teams[0].gold,start);
  assert.equal(b.sim.buyCooldown(state,0,id),0);
  assert.deepEqual(b.drag,[]);
  b.touch(card,[[245,425],[75,214],[245,425]]);
  assert.equal(b.queue.length,1);
  assert.equal(b.queue[0].id,id);
  assert.equal(b.queue[0].position,b.sim.BUILD_MIN);
  assert.equal(b.read().plan,null);
  b.touch(card,[[245,425]]);
  assert.equal(b.queue.length,1);
  assert.equal(state.teams[0].gold,start-b.sim.catalog[id].cost);
});

test("economy comparison persists, uses the guest's perspective and does not alter team state", () => {
  const storage = new Map();
  const solo = battlefield(false,{storage,fresh:true});
  assert.equal(solo.$("#balances").hidden,true);
  solo.action("compareEconomy");
  assert.equal(solo.$("#balances").hidden,false);
  assert.equal(solo.$("#ownIncome").textContent,"+12");
  assert.equal(solo.read().state.time,0);
  const guest=battlefield(true,{storage});
  const { state }=guest.read();
  assert.equal(guest.$("#balances").hidden,false);
  assert.equal(guest.$("#foeGold").textContent,Math.floor(state.economy[0].gold));
  assert.equal(guest.$("#ownRate").textContent,"×"+state.economy[1].rate.toFixed(2));
  assert.equal(state.teams[0].gold,0);
  guest.action("compareEconomy");
  assert.equal(guest.$("#balances").hidden,true);
  assert.deepEqual(guest.room.sent,[]);
});

test("the home manual and two-sided comparison open before any battle is played", () => {
  const b=battlefield();
  const dialog=b.$("#dialog");
  b.action("home");
  b.action("guide");
  assert.match(dialog.innerHTML,/战区/);
  assert.match(dialog.innerHTML,/主力出击.*自爆队跟随.*不会自动冲锋/);
  assert.match(dialog.innerHTML,/坦克后方.*「掩护」.*自爆冲锋/);
  assert.match(dialog.innerHTML,/待命数按编队计/);
  assert.match(dialog.innerHTML,/神风突击机.*机炮可扫射空地目标，包括掠袭机.*50%.*战斗机和轰炸机不受爆炸影响/);
  b.control({manual:"fronts"});
  assert.match(dialog.innerHTML,/主战、重坦或天启向固定塔开炮.*280.*40%/);
  assert.match(dialog.innerHTML,/磁轨炮.*100%、65%、35%.*消耗 2 格/);
  assert.match(dialog.innerHTML,/声波塔.*192.*1\.3 秒/);
  b.control({manual:"base"});
  assert.match(dialog.innerHTML,/合并/);
  b.control({manual:"skills"});
  assert.match(dialog.innerHTML,/磁暴/);
  b.action("compare");
  assert.match(dialog.innerHTML,/主战坦克/);
  assert.match(dialog.innerHTML,/天启坦克/);
  b.control({picker:"1"});
  b.control({group:"inf"});
  b.control({choose:"sapper"});
  assert.match(dialog.innerHTML,/自爆兵/);
  assert.match(dialog.innerHTML,/自爆一次/);
  assert.match(dialog.innerHTML,/原地爆炸/);
  assert.match(dialog.innerHTML,/主战坦克/);
  b.back();
  assert.match(dialog.innerHTML,/作战手册/);
  b.back();
  b.action("review");
  assert.match(dialog.innerHTML,/还没有战报/);
});

test("the comparison distinguishes the ground cannon and independent anti-air gun", () => {
  const b=battlefield();
  b.action("home");
  b.action("compare");
  b.control({picker:"1"});
  b.control({group:"fleet"});
  b.control({choose:"fortress"});
  const html=b.$("#dialog").innerHTML, gun=b.sim.catalog.fortress.secondary;
  assert.match(html,/主炮只对地/);
  assert.match(html,/独立副炮/);
  assert.ok(html.includes("仅对空　射程 "+gun.range));
  assert.ok(html.includes(gun.damage+"　"+gun.reload+"s"));
  b.control({picker:"1"});
  b.control({choose:"bastion"});
  assert.doesNotMatch(b.$("#dialog").innerHTML,/独立副炮/);
  assert.match(b.$("#dialog").innerHTML,/地 168 \/ 空 370/);
});

test("weapon comparisons and held cards agree on bursts, salvos, passes and secondary effects", () => {
  const menu=battlefield(), field=battlefield();
  menu.action("home");
  menu.action("compare");
  for(const [id,expected] of Object.entries({
    apocalypse:["92 × 2 发","连射间隔 0.16秒","每管独立装填 2.45秒","前四发 0 / 0.16 / 2.45 / 2.61秒"],
    bastion:["39 × 3 发","连射间隔 0.13秒","末发后装填 1.4秒","地 168 / 空 370"],
    volley:["37 × 5 发","连射间隔 0.08秒","首发起每轮 3.9秒"],
    battery:["41 × 5 发","连射间隔 0.08秒","首发起每轮 3.55秒"],
    rail:["穿透 3 格","100% / 65% / 35%","天启各耗 2 格"],
    breaker:["穿透 3 格","100% / 65% / 35%","天启各耗 2 格"],
    bomber:["64 × 6 枚 / 架次","投弹间隔 0.1秒","离场整备 5秒"],
    fighter:["连射间隔 0.12秒","离场整备 4.2秒"],
    kamikaze:["空地","连射间隔 0.12秒","撞击 220 / 被击落 110","机炮对空 52 / 爆炸 95"],
    carrier:["载机 10 × 32 耐久 · 兵力 3","返舰回满耐久","地 32 / 空 8 × 3","机炮 0.1 秒"],
    bunker:["连射间隔 0.1秒"],tower:["连射间隔 0.1秒"],
    flakTower:["连射间隔 0.1秒","掠袭 175"],flak:["地 247 / 空 348","掠袭 220"],
    laser:["连续锁定最高 3 倍"],tesla:["连锁至多 3 个","每跳 75%"],
    prism:["折射 2 路 + 步兵 2 路"],prismTank:["折射 2 路 + 步兵 2 路"],
    medic:["治疗 16","治疗间隔 1秒"],support:["治疗 32","治疗间隔 1秒"],
  })) {
    menu.control({picker:"1"});
    menu.control({choose:id});
    for(const html of [field.holdInfo(id),menu.$("#dialog").innerHTML]) {
      for(const text of expected) assert.ok(html.includes(text),id+" missing "+text+" in "+html);
      assert.doesNotMatch(html,/undefined|NaN/);
      if(id==="bomber") assert.doesNotMatch(html,/12\.5|末发后装填/);
      if(id==="apocalypse") assert.doesNotMatch(html,/末发后装填/);
      if(id==="kamikaze") assert.doesNotMatch(html,/自爆一次|贴塔|离场整备|坦克可掩护/);
      if(id==="bastion") assert.doesNotMatch(html,/每管独立装填/);
      if(id==="battery"||id==="volley") assert.doesNotMatch(html,/末发后装填/);
    }
  }
  for (const id of ["kamikaze","fighter","bomber"]) {
    assert.ok(field.holdInfo(id).includes("移速 "+field.sim.catalog[id].speed));
  }
  const fortress=field.holdInfo("fortress");
  assert.match(fortress,/主炮 · 仅对地.*单发伤害 113.*射击间隔 2\.4秒/);
  assert.match(fortress,/独立副炮 · 仅对空.*单发伤害 4.*连射间隔 0\.13秒/);
  assert.match(field.holdInfo("ram"),/自爆伤害 300/);
  assert.equal(field.queue.length,0);
});

test("reports keep the latest five games, allow chart scrubbing and escape event text", () => {
  const storage=new Map();
  const b=battlefield(false,{storage,fresh:true});
  const dialog=b.$("#dialog");
  for(let i=0;i<6;i++){
    if(i)b.action("solo");
    b.action("attack");
    const {state}=b.read();
    b.advance(18);
    state.milestones.push({side:2,time:15,text:"<em>决战</em>"});
    state.teams[1].hp=0;
    state.winner=0;
    b.read();
  }
  assert.equal(JSON.parse(storage.get("nightfront.reports.v1")).length,5);
  b.action("review");
  assert.match(dialog.innerHTML,/累计收入/);
  b.control({analysis:"events"});
  assert.ok(!dialog.innerHTML.includes("<em>决战</em>"));
  assert.match(dialog.innerHTML,/战场.*&lt;em&gt;决战/);
  b.control({moment:"15"});
  assert.match(b.$("#readTime").textContent,/00:15/);
  b.control({axis:"army"});
  assert.match(b.$("#readTime").textContent,/兵力/);
  b.touch(b.$("#trendGraph"),[[91,200],[0,200]]);
  assert.match(b.$("#readTime").textContent,/00:00/);
  b.control({analysis:"roster"});
  assert.match(dialog.innerHTML,/兵种表现/);
  b.control({offset:"1"});
  assert.match(dialog.innerHTML,/2 \/ 5/);
  b.back();
  assert.match(dialog.innerHTML,/战斗胜利/);
  const reopened=battlefield(false,{storage,fresh:true});
  reopened.action("home");
  reopened.action("review");
  assert.match(reopened.$("#dialog").innerHTML,/1 \/ 5/);
});

test("the simulator logs one game-only sample per minute and the final outcome", () => {
  const b=battlefield(false,{fresh:true});
  b.read();
  assert.deepEqual(b.logs,[]);
  b.action("attack");
  const {state}=b.read();
  b.read();
  b.advance(60);
  b.read();
  state.teams[1].hp=0;
  state.winner=0;
  b.read();
  b.action("review");
  b.back();
  assert.equal(b.logs.length,3);
  const samples=b.logs.map(row=>JSON.parse(row.replace(/^\[NF\] /,"")));
  assert.deepEqual(samples.map(r=>r.time),[0,60,60]);
  assert.equal(samples.at(-1).winner,0);
  assert.deepEqual(Object.keys(samples[0].teams[0]),["income","rate","army","line","hp"]);
});

test("all five difficulty buttons select the simulation profile and its hint before the first order", () => {
  const storage = new Map();
  const { $, read, touch, difficulties } = battlefield(false, { storage, fresh: true });
  const buttons = $("#difficulties").children;
  assert.deepEqual(buttons.map(b => b.textContent), ["简单", "中等", "困难", "精英", "噩梦", "自定义"]);
  assert.equal($("#ready").hidden, false);
  assert.equal(read().state.difficulty, 1);
  assert.ok(buttons[1].classList.contains("active"));
  assert.equal($("#difficultyHint").textContent, difficulties[1].hint);
  const hints = new Set();
  for (let i = 0; i < difficulties.length; i++) {
    touch(buttons[i], [[300 + i * 80, 140]]);
    const { state } = read();
    assert.equal(state.difficulty, i);
    assert.equal(state.time, 0);
    assert.ok(state.ai);
    assert.equal($("#ready").hidden, false);
    assert.equal(storage.get("difficulty"), String(i));
    assert.equal($("#difficultyHint").textContent, difficulties[i].hint);
    assert.ok(difficulties[i].hint.trim());
    hints.add(difficulties[i].hint);
    buttons.forEach((b, j) => {
      assert.equal(b.classList.contains("active"), i === j);
      assert.equal(b.getAttribute("aria-pressed"), String(i === j));
    });
  }
  assert.equal(hints.size, 5);
  const restart = battlefield(false, { storage, fresh: true });
  assert.equal(restart.read().state.difficulty, 4);
  assert.equal(restart.$("#difficultyHint").textContent, difficulties[4].hint);
});

test("legacy levels retain their numeric meaning and invalid settings fall back to medium", () => {
  for (const [stored, level] of [["0", 0], ["1", 1], ["2", 2], ["3", 3], ["5", 1], ["", 1], ["bad", 1]]) {
    const storage = new Map([["difficulty", stored]]);
    const { $, read } = battlefield(false, { storage, fresh: true });
    assert.equal(read().state.difficulty, level);
    assert.ok($("#difficulties").children[level].classList.contains("active"));
  }
});

test("the first order starts immediately, locks the level and keeps it in pause, results and replay", () => {
  const storage = new Map();
  const { $, read, touch, action, back } = battlefield(false, { storage, fresh: true });
  const buttons = $("#difficulties").children;
  touch(buttons[3], [[580, 140]]);
  action("attack");
  assert.equal($("#ready").hidden, true);
  const { state } = read();
  assert.ok(state.units.filter(u => !u.side).every(u => !u.holding));
  touch(buttons[0], [[340, 140]]);
  assert.equal(read().state, state);
  assert.ok(state.time > 0 && state.difficulty === 3);
  assert.equal(storage.get("difficulty"), "3");
  action("pause");
  assert.match($("#dialog").innerHTML, /战斗暂停.*精英/);
  back();
  state.teams[1].hp = 0;
  state.winner = 0;
  read();
  assert.match($("#dialog").innerHTML, /战斗胜利.*精英/);
  action("solo");
  assert.equal($("#ready").hidden, false);
  assert.equal(read().state.difficulty, 3);
  assert.ok(buttons[3].classList.contains("active"));
});

test("LAN matches neither display nor modify the solo difficulty", () => {
  const storage = new Map([["difficulty", "4"]]);
  const { $, touch, action, room, back } = battlefield(true, { storage });
  assert.equal($("#ready").hidden, true);
  touch($("#difficulties").children[0], [[340, 140]]);
  assert.equal(storage.get("difficulty"), "4");
  assert.deepEqual(room.sent, []);
  action("pause");
  assert.match($("#dialog").innerHTML, /联机对战/);
  assert.doesNotMatch($("#dialog").innerHTML, /难度|噩梦/);
  back();
  room.finish();
  assert.match($("#dialog").innerHTML, /战斗胜利/);
  assert.doesNotMatch($("#dialog").innerHTML, /难度|噩梦/);
});

test("a LAN guest accepts two full rifle armies, cancels inspection, then sells and rebuilds a mirrored mine", () => {
  const { $, action, touch, field, mine, room, read } = battlefield(true);
  const { state, side } = read();
  assert.equal(side, 1);
  assert.equal(state.units.length, room.fullCount);
  const mines = state.units.filter(u => u.side === side && u.id === "mine");
  assert.equal(mines.length, 9);
  const { uid, slot } = mines[4];
  const point = [slot - 50, 220];
  touch(field, [point]);
  assert.equal($("#inspect").hidden, false);
  action("cancel");
  assert.equal($("#inspect").hidden, true);
  assert.equal(room.sent.length, 0);
  touch(field, [point]);
  action("sell");
  assert.deepEqual(room.sent, [{ type: "sell", uid }]);
  assert.equal(read().state.units.length, room.fullCount, "guest waits for host confirmation");
  room.sync();
  assert.equal(read().state.units.length, room.fullCount - 1);
  touch(mine, [[120, 435], point]);
  assert.equal(read().plan,null);
  assert.equal(room.sent.length, 1);
  touch(mine, [[120, 435]]);
  assert.deepEqual(room.sent[1], { type: "buy", id: "mine" });
  room.sync();
  assert.equal(read().state.teams[1].queue[0].position, slot);
  room.complete();
  const final = read().state;
  assert.equal(final.units.length, room.fullCount);
  assert.equal(final.teams[1].income, state.teams[1].income);
  assert.ok(final.units.some(u => u.side === 1 && u.id === "mine" && u.slot === slot && u.uid !== uid));
});

test("tapping a fort inspects it, swiping from it pans the field and closes inspection", () => {
  const { $, touch, field, drag, queue, wall } = battlefield();
  touch(field, [[300, 220]]);
  assert.equal($("#inspect").hidden, false);
  touch(field, [[300, 220], [246, 221], [150, 220]]);
  assert.ok(drag.length && drag.every(dx => dx < 0));
  assert.equal($("#inspect").hidden, true);
  assert.equal(queue.length, 0);
  assert.equal(wall.x, 350);
});

function overlappingBase() {
  const field = battlefield();
  // A mine at 389 shares 21 world units with the existing wall centred on 350.
  assert.equal(field.sim.command(field.read().state,0,{type:"buy",id:"mine",position:389}),"");
  assert.equal(field.queue[0].position, 389);
  field.advance(field.queue[0].time);
  field.building = field.read().state.units.find(u => u.side === 0 && u.id === "mine");
  assert.ok(field.building);
  return field;
}

test("building drags snap close to the neighbour on either side and leave open positions alone", () => {
  for (const [drop, expected] of [[377,389],[395,389],[407,407],[324,311],[305,311],[350,null]]) {
    const { bunker, touch, queue } = battlefield();
    touch(bunker, [[120,435], [drop-50,220]]);
    assert.equal(queue[0]?.position ?? null, expected, "dropped at " + drop);
  }
});

test("the nearest building opens first, repeated taps and the panel switch update the exact sale", () => {
  const { $, touch, action, field, wall, building, zoom, read } = overlappingBase();
  touch(field, [[326, 220]]);
  assert.equal(read().selected, building.uid);
  assert.equal($("#inspect strong").textContent, "矿场 · 右侧");
  assert.match($("#inspect small").textContent, /金\/秒/);
  assert.equal($("#inspect .gold").textContent, "拆除 +95");
  assert.equal($("#cycleBuilding").hidden, false);
  assert.equal($("#cycleBuilding").textContent, "切换 2/2");
  touch(field, [[327, 222]]);
  assert.equal(read().selected, wall.uid);
  assert.equal($("#inspect strong").textContent, "路障 · 左侧");
  assert.equal($("#inspect .gold").textContent, "拆除 +40");
  assert.equal($("#cycleBuilding").textContent, "切换 1/2");
  assert.equal(zoom.length, 0);
  action("cycleBuilding");
  assert.equal(read().selected, building.uid);
  const before = read().state.teams[0].gold;
  action("sell");
  const { state, selected } = read();
  assert.equal(selected, null);
  assert.equal(state.teams[0].gold, before + 95);
  assert.ok(state.units.includes(wall) && !state.units.includes(building));
  touch(field, [[326, 220]]);
  assert.equal(read().selected, wall.uid);
  assert.equal($("#cycleBuilding").hidden, true);
});

test("a mirrored guest cycles three identical mines in screen order across LAN updates", () => {
  const { $, action, touch, field, room, read, zoom } = battlefield(true);
  const mines = read().state.units.filter(u => u.side === 1 && u.id === "mine");
  const point = [mines[4].slot - 50, 220];
  for (const index of [4, 5, 3, 4, 5]) {
    touch(field, [point]);
    assert.equal(read().selected, mines[index].uid);
    assert.equal($("#cycleBuilding").textContent, "切换 " + (index - 2) + "/3");
    room.sync();
  }
  assert.equal($("#inspect strong").textContent, "矿场 · 右侧");
  assert.equal(zoom.length, 0);
  action("sell");
  assert.deepEqual(room.sent, [{ type: "sell", uid: mines[5].uid }]);
  room.sync();
  const ids = read().state.units.map(u => u.uid);
  assert.ok(!ids.includes(mines[5].uid) && ids.includes(mines[4].uid) && ids.includes(mines[3].uid));
});

test("a building lost between guest inspection and sale never redirects the order to a neighbour", () => {
  const { $, action, touch, field, room, read } = battlefield(true);
  const mines = read().state.units.filter(u => u.side === 1 && u.id === "mine");
  touch(field, [[mines[4].slot - 50, 220]]);
  assert.equal(read().selected, mines[4].uid);
  room.lose(mines[4].uid);
  action("sell");
  assert.deepEqual(room.sent, []);
  assert.equal($("#inspect").hidden, true);
  assert.equal(read().selected, null);
});

test("changing the tap position prefers the nearest centre and a lone fort still allows double-tap zoom", () => {
  const { touch, field, read, wall, building, zoom } = overlappingBase();
  for (const [x, uid] of [[301, wall.uid], [316, wall.uid], [337, building.uid]]) {
    touch(field, [[x, 220]]);
    assert.equal(read().selected, uid);
  }
  assert.deepEqual(zoom, []);
  touch(field, [[280, 220]]);
  touch(field, [[282, 221]]);
  assert.equal(zoom.length, 1);
  assert.equal(read().selected, null);
});

test("panning and a squad move over a shared footprint keep their usual gestures", () => {
  const { $, touch, action, field, read, worldAt, troops, drag } = overlappingBase();
  touch(field, [[326, 220]]);
  touch(field, [[326, 220], [280, 220]]);
  assert.equal($("#inspect").hidden, true);
  assert.ok(drag.length);
  action("select");
  const x = troops[0].x - worldAt(0);
  touch(field, [[x - 60, 110], [x + 60, 255]]);
  assert.deepEqual([...read().squad.ids], [troops[0].uid]);
  touch(field, [[376 - worldAt(0), 220]]);
  assert.equal(troops[0].destination, 376);
  assert.equal($("#inspect").hidden, true);
});

test("a swipe returning to its origin cannot inspect or prime a double tap", () => {
  const { $, touch, field, drag, zoom } = battlefield();
  touch(field, [[300, 220], [170, 221], [300, 220]]);
  assert.ok(drag.some(dx => dx < 0));
  assert.equal($("#inspect").hidden, true);
  touch(field, [[300, 220]]);
  assert.equal(zoom.length, 0);
  assert.equal($("#inspect").hidden, false);
});

test("rapid taps zoom only when close together in both axes", () => {
  const { touch, field, zoom } = battlefield();
  for (const point of [[150, 110], [700, 110], [700, 240]]) touch(field, [point]);
  assert.equal(zoom.length, 0);
  touch(field, [[702, 242]]);
  assert.equal(zoom.length, 1);
  assert.ok(Math.abs(zoom[0] - .7) < .01);
});

test("swipes from empty terrain and existing walls pan without ordering or losing the preview", () => {
  const { $, touch, bunker, field, drag, zoom, queue, read, wall, action, worldAt } = battlefield();
  touch(bunker, [[120, 435]]);
  assert.equal($("#placement").hidden, false);
  const site = read().plan.position;
  assert.ok(Number.isFinite(site) && Math.abs(site - wall.x) > 36);
  touch(field, [[300, 220], [401, 216]]);
  touch(field, [[925, 180], [570, 178], [65, 181]]);
  assert.ok(drag.some(dx => dx < 0) && drag.some(dx => dx > 0));
  assert.equal(queue.length, 0);
  assert.equal(zoom.length, 0);
  assert.equal(read().plan.position, site);
  assert.equal($("#locateSite").hidden, false);
  assert.equal(wall.x, 350);
  action("locateSite");
  assert.ok(worldAt(0) <= site && site <= worldAt(1000));
  assert.equal(read().plan.position, site);
  assert.equal(queue.length, 0);
});

test("dragging a preview preserves the finger offset and releases exactly one order", () => {
  const { touch, bunker, field, drag, queue, read } = battlefield();
  touch(bunker, [[120, 435]]);
  const centerX = read().plan.position - 50;
  // Grab 18 CSS pixels to the right of center. Releasing at 618 puts the ghost at 600.
  touch(field, [[centerX + 18, 220], [618, 224]]);
  assert.equal(drag.length, 0);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].position, 650);
});

for (const direct of [false, true]) {
  test((direct ? "dragging from the card" : "tapping the card and then the field") +
    " builds once at the camera-relative site", () => {
    const { $, touch, bunker, field, drag, queue } = battlefield();
    if (direct) touch(bunker, [[120, 435], [135, 395], [500, 260], [605, 220]]);
    else {
      touch(bunker, [[120, 435]]);
      touch(field, [[605, 220]]);
    }
    assert.equal(queue.length, 1);
    assert.equal(queue[0].id, "bunker");
    assert.equal(queue[0].position, 655);
    assert.equal($("#placement").hidden, true);
    assert.equal(drag.length, 0);
  });
}

test("pointer cancellation and Android back discard placement without a stale order", () => {
  const { $, touch, bunker, field, queue, back } = battlefield();
  touch(bunker, [[120, 435], [605, 220]], true);
  assert.equal($("#placement").hidden, true);
  touch(bunker, [[120, 435]]);
  back();
  assert.equal($("#placement").hidden, true);
  touch(field, [[605, 220]]);
  assert.equal(queue.length, 0);
});

function buyCharge(b,id) {
  b.control({tab:b.sim.catalog[id].group});
  const card=b.$("#cards").children.find(c=>c.dataset.id===id);
  assert.ok(card);
  b.touch(card,[[520,420]]);
  return card;
}

test("charge counts completed groups only, independent of purchase cooldown and regular attack", () => {
  const b=battlefield(false,{fresh:true});
  const {state}=b.read(), button=b.$("#charge");
  const press=()=>b.touch(button,[[910,370]]);
  const ready=n=>{
    assert.equal(button.disabled,n===0);
    assert.equal(b.$("#chargeCount").textContent,n);
    assert.equal(b.sim.chargeCount(state,0),n);
  };
  ready(0);
  press();
  assert.equal(b.$("#ready").hidden,false);
  assert.equal(b.read().state.time,0);
  const card=buyCharge(b,"sapper");
  assert.equal(b.$("#ready").hidden,true);
  assert.ok(card.classList.contains("cooling"));
  ready(0);
  b.advance(b.sim.catalog.sapper.time);
  b.read();
  assert.ok(card.classList.contains("cooling"));
  ready(1);
  assert.equal(b.$("#reserve b").textContent,3);
  buyCharge(b,"ram");
  b.advance(b.sim.catalog.ram.time);
  b.read();
  ready(2);
  assert.equal(b.$("#armyCount").textContent,"5/120");
  b.action("attack");
  assert.equal(b.$("#reserve b").textContent,0);
  assert.ok(b.$("#attack").classList.contains("idle"));
  ready(2);
  assert.equal(b.$("#chargeState").textContent,"跟随");
  const units=state.units.filter(u=>!u.side && b.sim.catalog[u.id].suicide);
  assert.equal(units.length,4);
  assert.ok(units.every(u=>u.holding));
  b.touch(button,[[910,370]],true);
  ready(2);
  press();
  assert.ok(units.every(u=>!u.holding));
  assert.equal(b.$("#chargeState").textContent,"待命");
  ready(0);
  const energy=state.teams[0].energy;
  press();
  assert.equal(state.teams[0].energy,energy);
  b.action("home");
  b.action("solo");
  assert.equal(button.disabled,true);
  assert.equal(b.$("#chargeCount").textContent,0);
});

test("box orders send a single explosive squad and a guarded squad rejoins the charge pool", () => {
  const b=battlefield(false,{fresh:true,boxUnit:"sapper"});
  const {state}=b.read();
  buyCharge(b,"sapper");
  buyCharge(b,"ram");
  b.advance(6);
  b.read();
  const members=state.units.filter(u=>u.side===0&&u.id==="sapper");
  const choose=()=>{
    b.action("select");
    const x=members[0].x-b.worldAt(0);
    b.touch(b.field,[[x-12,145],[x+12,235]]);
    assert.equal(b.read().squad.ids.length,3);
  };
  choose();
  b.touch(b.field,[[410,216]]);
  assert.equal(b.$("#chargeCount").textContent,1);
  b.advance(7);
  b.read();
  assert.ok(members.every(u=>u.guard));
  assert.equal(b.$("#chargeCount").textContent,2);
  choose();
  b.action("advance");
  assert.ok(members.every(u=>!u.guard && !u.holding));
  assert.equal(b.$("#chargeCount").textContent,1);
  assert.equal(b.$("#reserve b").textContent,3);
  b.action("charge");
  assert.equal(b.$("#chargeCount").textContent,0);
  assert.equal(b.$("#reserve b").textContent,3);
});

test("guest charge is sent once, uses the guest army, and waits for the host snapshot", () => {
  const b=battlefield(true);
  const {host,sent,sync}=b.room;
  const button=b.$("#charge");
  const press=()=>b.touch(button,[[910,370]]);
  host.units=[];
  assert.equal(b.sim.command(host,0,{type:"buy",id:"ram"}),"");
  b.sim.step(host,4);
  sync();
  b.read();
  assert.equal(button.disabled,true);
  press();
  assert.deepEqual(sent,[]);
  buyCharge(b,"sapper");
  assert.deepEqual(sent,[{type:"buy",id:"sapper"}]);
  b.sim.step(host,3);
  sync();
  b.read();
  assert.equal(b.$("#chargeCount").textContent,1);
  assert.equal(button.disabled,false);
  press();
  assert.equal(button.disabled,true);
  press();
  assert.deepEqual(sent,[{type:"buy",id:"sapper"},{type:"charge"}]);
  assert.equal(b.sim.chargeCount(host,0),1);
  assert.equal(b.sim.chargeCount(host,1),0);
  sync();
  assert.equal(b.$("#chargeCount").textContent,0);
  assert.equal(button.disabled,true);
  buyCharge(b,"ram");
  b.sim.step(host,4);
  sync();
  b.read();
  assert.equal(button.disabled,false);
  b.room.finish();
  assert.equal(button.disabled,true);
});

test("retreat uses the current line and a guest cannot give orders to the host army", () => {
  const b=battlefield("host",{fresh:true});
  const {state}=b.read();
  b.action("attack");
  b.advance(5);
  b.action("select");
  b.action("retreat");
  assert.equal(b.$("#selectLabel").textContent,"选择");
  assert.equal(b.$("#retreatLine").textContent,"撤向一线");
  assert.equal(b.$("#retreat").disabled,true);
  for(const u of state.units.filter(u=>b.sim.catalog[u.id].speed))assert.equal(!!u.retreating,!u.side);
  b.action("attack");
  b.room.receive({type:"retreat"});
  for(const u of state.units.filter(u=>b.sim.catalog[u.id].speed))assert.equal(!!u.retreating,!!u.side);
  state.units=state.units.filter(u=>!(u.line===1 && !u.side));
  b.advance(.3);
  b.read();
  assert.equal(b.$("#retreatLine").textContent,"回到二线");
});

test("guest retreat sends one command and the scouting prompt jumps to the mirrored mark", () => {
  const b=battlefield(true);
  const {host,sent,sync}=b.room;
  const zone=b.sim.GAPS[0];
  host.teams[0].line=2;
  host.teams[1].scouting[0]=zone.ticks/3;
  sync();
  b.action("retreat");
  b.action("retreat");
  assert.deepEqual(sent,[{type:"retreat"}]);
  sync();
  assert.equal(b.$("#retreat").disabled,true);
  assert.equal(b.$("#scouting").hidden,false);
  assert.match(b.$("#scouting b").textContent,/二线/);
  assert.match(b.$("#routeStay").textContent,/还需 30 秒/);
  assert.match(b.$("#routeDepth").textContent,/0% \/ 60%/);
  b.action("scouting");
  assert.equal(b.worldAt(500),zone.mark);
  host.teams[1].scouting[0]=zone.ticks;
  host.teams[1].scoutReach[0]=29;
  host.time+=.2;
  sync();
  b.read();
  assert.equal(b.$("#scouting").hidden,false);
  assert.match(b.$("#routeDepth").textContent,/29% \/ 60%/);
  assert.equal(b.$("#routeStay").classList.contains("met"),true);
  assert.equal(b.$("#routeDepth").classList.contains("met"),false);
  host.teams[1].scoutReach[0]=60;
  host.time+=.2;
  sync();
  b.read();
  assert.equal(b.$("#scouting").hidden,true);
  assert.match(b.$("#toast").textContent,/二线.*探明/);
});

test("a leading scout can reach the advance marker while time is still owed",()=>{
  const b=battlefield("host",{fresh:true}), {state}=b.read();
  state.teams[1].line=2;
  state.teams[0].scoutReach[0]=60;
  b.advance(.2);
  b.read();
  assert.equal(b.$("#scouting").hidden,false);
  assert.equal(b.$("#routeDepth").classList.contains("met"),true);
  assert.equal(b.$("#routeStay").classList.contains("met"),false);
  assert.match(b.$("#routeStay").textContent,/还需 45 秒/);
});

test("room owner accepts a guest charge without deploying the owner's units", () => {
  const b=battlefield("host",{fresh:true});
  const {state}=b.read();
  for(const side of [0,1])assert.equal(b.sim.command(state,side,{type:"buy",id:"ram"}),"");
  b.advance(4);
  b.read();
  assert.equal(b.sim.chargeCount(state,1),1);
  b.room.receive({type:"charge"});
  assert.equal(b.sim.chargeCount(state,1),0);
  assert.equal(b.sim.chargeCount(state,0),1);
  b.room.receive({type:"charge"});
  assert.equal(b.room.sent.at(-1).type,"error");
  assert.match(b.room.sent.at(-1).error,/待命/);
});

test("the selection button toggles its label and cancels without giving orders", () => {
  const { $, action, read, troops } = battlefield();
  action("select");
  assert.equal($("#selectLabel").textContent, "取消选择");
  action("select");
  assert.equal($("#selectLabel").textContent, "选择");
  assert.equal(read().squad, null);
  assert.ok(troops.every(u => u.holding));
});

for (const move of [true, false]) {
  test("box selection survives panning before " + (move ? "a move order" : "an attack order"), () => {
    const { touch, action, field, drag, read, troops, worldAt } = battlefield();
    action("select");
    touch(field, [[200, 110], [550, 255]]);
    assert.equal(drag.length, 0);
    assert.deepEqual([...read().squad.ids], [troops[0].uid]);
    touch(field, [[730, 180], [500, 181]]);
    assert.ok(drag.some(dx => dx < 0));
    assert.deepEqual([...read().squad.ids], [troops[0].uid]);
    if (move) touch(field, [[700, 200]]);
    else action("advance");
    assert.equal(troops[0].destination, move ? worldAt(700) : undefined);
    assert.equal(troops[0].holding, false);
    assert.ok(troops.slice(1).every(u => u.holding));
  });
}

for(const [pick,attacker] of [["assault",0],["defend",1]]){
  test("siege "+pick+" synchronizes both lobby seats, MCP, timeout result and review",async()=>{
    const h=localSeat("host","map"),g=localSeat(true,"map");
    h.action("maps");h.action(pick);
    h.room.open();g.room.open();
    transfer(h,g);
    for(const [i,b] of [h,g].entries()){
      assert.match(b.$("#dialog").innerHTML,i===attacker?/限时进攻/:/限时防守/);
      delegate(b);
      assert.equal((await b.mcp.call("observe")).mission.role,i===attacker?"attack":"defend");
      await b.mcp.call("ready",{ready:true});
    }
    transfer(g,h);transfer(h,g);
    for(const [i,b] of [h,g].entries()){
      const obs=await b.mcp.call("observe");
      assert.equal(obs.remaining,900);
      assert.equal(obs.yourHQ,i===attacker?null:7600);
      assert.equal(b.state.attacker,attacker);
    }
    h.state.tick=900*30-1;
    h.state.time=h.state.tick/30;
    h.wait(100);transfer(h,g);
    for(const [i,b] of [h,g].entries()){
      assert.match(b.$("#dialog").innerHTML,i===attacker?/进攻超时/:/守住基地/);
      assert.equal(b.$("#clock").textContent,"00:00");
      b.action("review");
      assert.match(b.$("#dialog").innerHTML,i===attacker?/限时进攻/:/限时防守/);
    }
  });

  test("solo "+pick+" persists through difficulty and rematch, classic resets",()=>{
    const b=battlefield(false,{fresh:true});
    b.action("home");b.action("maps");b.action(pick);b.action("solo");
    b.touch(b.$("#difficulties").children[3],[[333,140]]);
    const {state}=b.read();
    assert.equal(state.attacker,attacker);
    assert.equal(b.$("#clock").textContent,"15:00");
    b.touch(b.$("#cards").children.find(c=>c.dataset.id==="mine"),[[100,420]]);
    state.teams[1-attacker].hp=0;
    b.read();
    assert.match(b.$("#dialog").innerHTML,attacker?/防守失败/:/攻破基地/);
    b.action("solo");
    assert.equal(b.read().state.attacker,attacker);
    b.action("home");b.action("maps");b.action("classic");b.action("solo");
    assert.equal(b.read().state.attacker,undefined);
    assert.equal(b.$("#clock").textContent,"00:00");
  });
}

for(const name of ["swap","escort","pursuit"])test(name+" host, guest and MCP agree on role and victory",async()=>{
  const h=localSeat("host","map"),g=localSeat(true,"map");
  h.action("maps");h.action(name);
  h.room.open();g.room.open();transfer(h,g);
  for(const b of [h,g]){
    delegate(b);
    const info=(await b.mcp.call("observe")).mission;
    assert.equal(info.variant,name);
    assert.equal(info.attackBonuses.seconds,name==="swap"?480:240);
    await b.mcp.call("ready",{ready:true});
  }
  transfer(g,h);transfer(h,g);
  if(name==="swap"){
    h.state.teams[1].hp=0;
    h.wait(180);transfer(h,g);
    const changed=await g.mcp.call("observe");
    assert.equal(changed.role,"attack");
    assert.deepEqual([...changed.playable],[10400,15600]);
    assert.equal(changed.sectors.length,5);
    assert.equal(changed.buildRange[0],10630);
    assert.deepEqual([...(await h.mcp.call("observe")).playable],[0,5200]);
    h.state.tick=479*30+29;h.state.time=h.state.tick/30;
  }else{
    h.state.sent=h.state.rescued=2;
  }
  h.wait(180);transfer(h,g);
  for(const b of [h,g]){
    const view=await b.mcp.call("observe");
    assert.equal(view.phase,"finished");
    assert.equal(view.variant,name);
    b.action("review");
    assert.match(b.$("#dialog").innerHTML,/攻守换边赛|断后护送|断后追击/);
  }
});

test("relay lobby, MCP, guest view and battle report agree",async()=>{
  const h=localSeat("host","map"),g=localSeat(true,"map");
  h.action("maps");h.action("relay");
  h.room.open();g.room.open();transfer(h,g);
  for(const b of [h,g]){
    assert.match(b.$("#dialog").innerHTML,/中继站争夺/);
    delegate(b);
    assert.equal((await b.mcp.call("observe")).mission.role,"relay");
    await b.mcp.call("ready",{ready:true});
  }
  transfer(g,h);transfer(h,g);
  h.state.relay.score=[14,8];
  h.wait(180);transfer(h,g);
  for(const [i,b] of [h,g].entries()){
    const o=await b.mcp.call("observe");
    assert.equal(o.relay.remaining,480);
    assert.deepEqual([...o.relay.score],i?[8,14]:[14,8]);
    assert.equal(o.relay.center,7800);
  }
  h.state.tick=480*30-1;h.state.time=h.state.tick/30;
  h.wait(100);transfer(h,g);
  for(const b of [h,g]){
    assert.match(b.$("#dialog").innerHTML,/中继站争夺/);
    assert.equal((await b.mcp.call("observe")).phase,"finished");
    b.action("review");
    assert.match(b.$("#dialog").innerHTML,/中继站争夺/);
  }
});

test("horizontal swipes scroll production without a purchase or tower placement",()=>{
  const b=battlefield(false);
  const box=b.$("#cards");
  box.clientWidth=375;box.scrollWidth=560;
  for(const tab of ["inf","turret","special"]){
    b.control({tab});
    const card=box.children[0];
    b.touch(card,[[300,430],[224,428],[185,416],[150,410]]);
    assert.equal(box.scrollLeft,150);
    assert.equal(b.read().state.teams[0].queue.length,0);
    assert.equal(b.$("#placement").hidden,true);
  }
  b.control({tab:"inf"});
  assert.equal(box.scrollLeft,0);
  b.touch(box.children[0],[[203,435],[204,433]]);
  assert.equal(b.read().state.teams[0].queue[0].id,"rifle");
});

test("assist chapter remembers its page and in-match help returns to skill settings",()=>{
  const b=battlefield(false,{fresh:true}),{$,action,tutorial}=b;
  tutorial.create=()=>()=>{};
  action("home");action("tutorial");action("lessonAssist");
  assert.equal($(".lessonProgress strong").textContent,"01 / 03");
  action("lessonNext");action("lessonTactics");action("lessonAssist");
  assert.equal($(".lessonProgress strong").textContent,"02 / 03");
  assert.equal($('[data-action="lessonRoster"]').hidden,true);
  action("back");action("solo");action("assist");action("autoSkill");action("autoToggle");
  const panel=$("#dialog").innerHTML;
  action("assistHelp");
  assert.match($("#dialog").innerHTML,/第一个技能重试/);
  b.back();
  assert.equal($("#dialog").innerHTML,panel);
});

test("guest retries first auto skill after host rejects the cast",()=>{
  const h=enterRoom("host"),g=enterRoom(true);
  transfer(h,g);g.action("ready");transfer(g,h);h.action("ready");transfer(h,g);
  g.state.teams[1].energy=100;
  h.state.teams[1].energy=0;
  g.action("assist");g.action("autoSkill");g.action("autoToggle");g.back();
  g.wait(50);
  assert.equal(g.room.sent.at(-1)?.id,"shield");
  transfer(g,h);
  assert.equal(h.room.sent.at(-1)?.autoCast,1);
  transfer(h,g);
  g.state.time+=1;
  g.wait(50);
  assert.equal(g.room.sent.at(-1)?.id,"shield");
  assert.equal(g.room.sent.at(-1)?.autoCast,2);
});

test("solo assist defaults to 110 on old saves, persists cap but not enabled state",()=>{
  const storage=new Map([["nightfront.assist",JSON.stringify({buy:[{min:500,ids:["carrier"]}]})]]);
  const {document,action,$}=battlefield(false,{fresh:true,storage});
  action("assist");
  const dialog=()=>$("#dialog").innerHTML;
  assert.match(dialog(),/data-army-limit[^>]*max="120" value="110"/);
  for(const [valueAsNumber,expected] of [[0,1],[130,120],[NaN,110],[98.5,98]]){
    const target={dataset:{armyLimit:""},valueAsNumber};
    document.fire({type:"change",target});
    assert.equal(target.value,expected);
  }
  action("autoToggle");
  action("autoSkill");
  assert.doesNotMatch(dialog(),/data-army-limit/);
  const next=battlefield(false,{fresh:true,storage});
  next.action("assist");
  assert.match(next.$("#dialog").innerHTML,/data-army-limit[^>]*value="98"/);
  assert.match(next.$("#dialog").innerHTML,/已关闭/);
  assert.deepEqual(JSON.parse(storage.get("nightfront.assist")).buy[0].ids,["carrier"]);
});

test("assist remembers unblurred thresholds, empty rows and skill values across restarts",()=>{
  const storage=new Map(),b=battlefield(false,{fresh:true,storage});
  b.action("assist");
  const edit=(minimum,value,assistKey="buy")=>b.document.fire({type:"input",target:{dataset:{minimum,assistKey},value}});
  edit("0","1500");edit("1","1000");edit("2","1500");
  b.control({remove:"0-1"});b.control({remove:"0-0"});
  edit("2","");
  b.action("autoSkill");
  edit("0","75","skill");edit("1","50","skill");edit("2","810");
  const next=battlefield(false,{fresh:true,storage});
  next.action("assist");
  const dialog=()=>next.$("#dialog").innerHTML;
  assert.match(dialog(),/data-minimum="0"[^>]*value="1500"/);
  assert.match(dialog(),/data-minimum="1"[^>]*value="1000"/);
  assert.match(dialog(),/data-minimum="2"[^>]*value="1500"/);
  next.action("autoSkill");
  assert.match(dialog(),/data-minimum="0"[^>]*value="75"/);
  assert.match(dialog(),/data-minimum="1"[^>]*value="50"/);
  assert.match(dialog(),/data-minimum="2"[^>]*value="0"/);
});

test("assist picker edits one slot at a time without native selects",()=>{
  const storage=new Map();
  const b=battlefield(false,{fresh:true,storage}),{$,action,control}=b;
  const dialog=()=>$("#dialog").innerHTML;
  const config=()=>JSON.parse(storage.get("nightfront.assist"));
  action("home");action("solo");action("assist");
  assert.doesNotMatch(dialog(),/<select/);
  control({slot:"0-2"});
  assert.match(dialog(),/data-assist-pick="rifle"/);
  assert.match(dialog(),/data-assist-pick="psychic"/);
  control({assistGroup:"elite"});
  assert.doesNotMatch(dialog(),/data-assist-pick="psychic"/);
  control({assistGroup:"fleet"});
  assert.match(dialog(),/data-assist-pick="zeppelin"/);
  assert.doesNotMatch(dialog(),/data-assist-pick="rifle"/);
  control({assistPick:"zeppelin"});
  assert.deepEqual(config().buy[0],{min:850,ids:["apocalypse","fortress","zeppelin"]});
  control({slot:"0-2"});
  b.back();
  assert.doesNotMatch(dialog(),/data-assist-pick/);
  control({remove:"0-2"});
  assert.deepEqual(config().buy[0].ids,["apocalypse","fortress"]);
  action("autoSkill");control({slot:"1-0"});
  assert.match(dialog(),/data-assist-pick="haste"/);
  control({assistPick:"haste"});
  assert.deepEqual(config().skill[1].ids,["haste"]);
});

test("update requires consent before transfer and a separate install action",()=>{
  for(const choice of ["later","back","downloadUpdate"]){
    const {game,$,action,logs}=battlefield(false,{updateTest:true});
    const calls=()=>logs.filter(s=>/^(check|download|cancel|install)/.test(s));
    game.nightfrontRelease("1.14.0",400000);
    assert.match($("#dialog").innerHTML,/立即更新/);
    assert.deepEqual(calls(),["check"]);
    action(choice);
    if(choice!=="downloadUpdate"){
      assert.deepEqual(calls(),["check"]);
      assert.equal($("#overlay").hidden,true);
      continue;
    }
    assert.deepEqual(calls(),["check","download 1.14.0"]);
    const stale=game.nightfrontProgress;
    stale("download",200000,400000);
    assert.match($("#updateStatus").textContent,/50%/);
    action("back");
    stale("ready");
    assert.equal($("#overlay").hidden,true);
    assert.equal(calls().at(-1),"cancel");
  }
  const {game,$,action,logs}=battlefield(false,{updateTest:true});
  game.nightfrontRelease("1.14.0",400000);
  action("downloadUpdate");
  game.nightfrontProgress("invalid");
  assert.match($("#dialog").innerHTML,/重新下载/);
  action("downloadUpdate");
  game.nightfrontProgress("ready");
  assert.match($("#dialog").innerHTML,/确认安装/);
  assert.equal(logs.includes("install"),false);
  action("installUpdate");
  assert.equal(logs.at(-1),"install");
});

test("custom solo selects offline, restores the same difficulty, and orders after going live",()=>{
  const { $,read,touch,action }=battlefield(false,{fresh:true});
  const buttons=$("#difficulties").children;
  touch(buttons[5],[[335,140]]);
  assert.match($("#dialog").innerHTML,/aiHost/);
  action("useScout");
  assert.match(read().state.customAI,/Scout/);
  touch(buttons[1],[[335,140]]);
  assert.equal(read().state.customAI,undefined);
  action("customAI");
  action("useScout");
  action("attack");
  assert.ok(read().state.teams[1].gold<500);
  action("pause");
  assert.match($("#dialog").innerHTML,/Scout/);
});

test("dragging a cruise missile from either seat locks one point and spends once",()=>{
  for(const guest of [false,true]){
    const b=battlefield(guest);
    if(guest)b.room.host.teams[1].energy=90;
    repairPanel(b);
    const button=b.$("#spells").children.find(x=>x.dataset.spell==="cruise");
    b.touch(button,[[615,450],[220,210]]);
    if(guest){
      assert.equal(b.room.sent.length,1);
      assert.equal(b.room.sent[0].id,"cruise");
      b.room.sync();
    }
    const {state}=b.read();
    assert.equal(state.teams[+guest].energy,10);
    assert.equal(state.cruises.length,1);
    assert.equal(state.cruises[0].side,+guest);
  }
});
