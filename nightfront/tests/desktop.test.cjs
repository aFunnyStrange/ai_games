const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const read = file => fs.readFileSync(path.join(__dirname, "../app/src/main/assets", file), "utf8");
const html = read("index.html");
const scripts = ["tactics.js", "sim.js", "tutorial.js", "desktop.js", "game.js"].map(file =>
  new vm.Script(read(file), {filename: file}));

// Exercise both the key dispatcher and the game handlers. Stub only presentation,
// hit testing and browser services; orders still go through the real simulator.
function desktop(storage = new Map(), services = {}) {
  const nodes = new Map(), orders = [], panning = [];
  const events={},pending=new Map(),timers=new Map();
  let state,hit,now=100,ready=false,nextId=1,offset=0;
  function frame(ms) {
    now+=ms;
    const callbacks=Array.from(pending.values());
    pending.clear();
    for(const cb of callbacks)cb(now);
    for(const [id,{at,cb}] of timers)if(at<=now){timers.delete(id);cb();}
  }
  function $(selector) {
    if (!nodes.has(selector)) nodes.set(selector, element());
    return nodes.get(selector);
  }
  function element(tag) {
    const classes = new Set(), events = {}, attributes=new Map();
    return {
      isConnected:true,value:"",focus(){this.focused=true;},select(){this.selected=true;},
      dataset: {}, hidden: true, children: [], style: {setProperty() {}}, offsetWidth: 100,
      classList: {add: k => classes.add(k), remove: k => classes.delete(k), contains: k => classes.has(k),
        toggle: (k, flag) => flag ? classes.add(k) : classes.delete(k)},
      querySelector: $, append(child) {this.children.push(child);child.parentElement=this;}, replaceChildren() {this.children = [];},
      setAttribute(k,v) {attributes.set(k,v);}, getAttribute(k) {return attributes.get(k);}, insertAdjacentHTML() {},
      setPointerCapture(id) {if(id===0x7ffffffe)throw Error("cannot capture a virtual pointer");},
      closest(sel) {return (tag==="button" && sel==="button" || this.dataset.id && sel==="[data-id]")?this:null;},
      contains(node) {return node===this;},
      dispatchEvent(e) {
        e.target=this;
        for(let n=this;n;n=n.parentElement) {
          n["on"+e.type]?.(e);
          n.emit(e.type,e);
        }
        document.emit(e.type,e);
      },
      getBoundingClientRect: () => ({left: 0, width: 100, height: 50}),
      addEventListener(type, fn) {(events[type] ??= []).push(fn);},
      emit(type, e) {for (const fn of events[type] || []) fn(e);},
    };
  }
  const panels = {};
  const toggle=element("button");
  toggle.dataset.action="keyMouse";
  panels['[data-action="keyMouse"]']=[toggle];
  hit=$("#field");
  panels["#match [data-action]"] = [];
  for (const [tag, action] of html.matchAll(/<button[^>]*data-action="([^"]+)"[^>]*>/g)) {
    const id = tag.match(/\bid="([^"]+)"/)?.[1];
    if (!id) continue;
    const button = $("#" + id);
    button.dataset.action = action;
    panels["#match [data-action]"].push(button);
  }
  for (const name of ["tab", "sector"]) {
    const buttons = new RegExp('<button data-' + name + '="([^"]+)">(?:<span></span>)?([^<]+)', "g");
    panels["[data-" + name + "]"] = Array.from(html.matchAll(buttons),
      ([, value, textContent]) => Object.assign(element(), {dataset: {[name]: value}, textContent}));
  }
  const document = Object.assign(element(), {
    body: element(), createElement: element, querySelector: $, elementFromPoint:()=>hit,
    querySelectorAll: key => key === ".card" || key === "#cards .card" ? $("#cards").children :
      key === "[data-spell]" ? $("#spells").children : panels[key] || [],
  });
  const game = vm.createContext({
    ...services,
    document, innerWidth: 1000, innerHeight: 500, performance: {now: () => now},
    setTimeout(cb,delay) {timers.set(nextId,{cb,at:now+delay});return nextId++;}, clearTimeout(id) {timers.delete(id);},
    requestAnimationFrame(cb) {if(ready || services.WebPeer)pending.set(nextId,cb);return nextId++;},cancelAnimationFrame(id){pending.delete(id);},
    PointerEvent:class {constructor(type,args){Object.assign(this,args,{type,isTrusted:false});}},
    getComputedStyle:node=>node.style,
    addEventListener(type, fn) {events[type]=fn;},
    localStorage: {getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v))},
    Sfx: {play() {}, unlock() {}, enabled: () => false},
    Renderer: {
      frame(s) {state = s;}, center() {}, magnify() {}, icon() {}, drag(dx) {panning.push(dx);},
      // Separate the initial troops by ten pixels to allow precise test selections.
      worldAt: x => x+offset, hitSite:()=>false, pickBuildings:()=>[],
      pickUnit: (s, side, x, y, enemy) => !enemy && s.units.find(u => u.uid * 10 === x),
      inBox: (s, side, box) => s.units.filter(u => u.side === side &&
        u.uid * 10 >= box.x1 && u.uid * 10 <= box.x2).map(u => u.uid),
    },
  });
  game.window = game;
  for (const script of scripts) script.runInContext(game);
  ready=true;
  game.Tutorial.create = () => () => {};
  const command = game.Sim.command;
  game.Sim.command = (s, side, order) => {
    orders.push(structuredClone(order));
    return command(s, side, order);
  };
  function press(code, options = {}) {
    let handled = false;
    events.keydown({code, preventDefault() {handled = true;}, ...options});
    return handled;
  }
  const lift=(code,options={})=>events.keyup({code,preventDefault(){},...options});
  const tap=(code,options={})=>{press(code,options);lift(code,options);};
  const point=()=>$("#keyCursor").style.transform.match(/-?[0-9.]+(?=px)/g).map(Number);
  function click(dataset) {
    document.emit("click", {target: {closest: () => ({dataset})}});
  }
  function mouse(x, {button = 0, ctrlKey = false, end = x} = {}) {
    const e = {isPrimary: true, pointerType: "mouse", pointerId: 8, button, ctrlKey, clientX: x, clientY: 200};
    $("#field").onpointerdown(e);
    $("#field").onpointerup({...e, clientX: end, clientY: end === x ? 200 : 300});
  }
  return {$, Sim:game.Sim,press,lift,tap,point,click,mouse,orders,panning,frame,toggle,events,
    lanEvent:game.lanEvent,
    hostRoom(){
      const sent=[];
      game.Room={desktop:true,host(){},close(){},send(text){sent.push(JSON.parse(text));}};
      click({action:"lan"});
      click({action:"host"});
      game.lanEvent("connected","");
      return {sent,receive:msg=>game.lanEvent("message",JSON.stringify(msg))};
    },
    hit(node){hit=node;},button(data){return Object.assign(element("button"),{dataset:data});},
    get state(){return state;},offset(dx){offset=dx;},start(){click({action:"solo"});return state;}};
}

test("the Android bridge leaves keyboard mouse input disabled",()=>{
  const env=vm.createContext({Room:{desktop:false}});
  env.window=env;
  vm.runInContext(read("desktop.js"),env);
  assert.equal(env.Desktop,undefined);
});

function webRoom(host,clipboard) {
  const calls=[],sent=[];
  const WebPeer={desktop:true,host(){calls.push("host");},close(){calls.push("close");},
    join(code){calls.push(["join",code]);},answer(code){calls.push(["answer",code]);},
    send(text){sent.push(JSON.parse(text));}};
  const g=desktop(new Map(),{WebPeer,navigator:{clipboard}});
  const action=action=>g.click({action});
  action("lan");
  assert.match(g.$("#dialog").innerHTML,/浏览器直连/);
  action(host?"host":"join");
  return {...g,action,calls,sent,WebPeer,receive:m=>g.lanEvent("message",JSON.stringify(m))};
}

test("standalone browsers exchange codes at their own pace and then use the normal ready lobby",async()=>{
  let copied="";
  const h=webRoom(true,{async writeText(value){copied=value;}}),g=webRoom(false);
  assert.deepEqual(h.calls,["close","host"]);
  assert.equal(h.$("#peerIn").disabled,true);
  h.lanEvent("offer","NF10.O.test");
  assert.equal(h.$("#peerIn").disabled,false);
  h.action("copyCode");
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(copied,"NF10.O.test");
  assert.equal(h.$('[data-action="copyCode"]').textContent,"已复制");
  g.action("submitCode");
  assert.match(g.$("#peerStatus").textContent,/先粘贴/);
  g.$("#peerIn").value=" "+copied+"\n";
  g.action("submitCode");
  g.action("submitCode");
  assert.deepEqual(g.calls,["close",["join",copied]]);
  g.lanEvent("answer","NF10.A.test");
  g.action("copyCode");
  assert.equal(g.$("#peerOut").selected,true);
  assert.match(g.$("#peerStatus").textContent,/Ctrl\+C/);
  for(const browser of [h,g]){
    browser.frame(60000);
    assert.equal(browser.$("#match").hidden,true);
    assert.deepEqual(browser.sent,[]);
    assert.equal(browser.calls.length,2);
  }
  h.$("#peerIn").value=g.$("#peerOut").value;
  h.action("submitCode");
  assert.deepEqual(h.calls.at(-1),["answer","NF10.A.test"]);
  h.lanEvent("connected","");
  g.lanEvent("connected","");
  g.receive(h.sent.shift());
  g.action("ready");
  while(g.sent.length)h.receive(g.sent.shift());
  h.action("ready");
  h.sent.forEach(g.receive);
  assert.equal(g.$("#match").hidden,false);
  assert.equal(h.$("#match").hidden,false);
});

test("browser room text fields retain native editing and Escape closes the peer",()=>{
  const g=webRoom(false), target={tagName:"TEXTAREA"};
  assert.equal(g.press("KeyV",{target,ctrlKey:true}),false);
  assert.equal(g.press("F3",{target}),false);
  assert.equal(g.press("ArrowLeft",{target}),false);
  g.$("#peerIn").value="NF10.O.test";
  g.action("submitCode");
  assert.equal(g.press("Escape",{target}),true);
  assert.equal(g.calls.at(-1),"close");
  g.lanEvent("answer","late");
  assert.equal(g.$("#peerOut").value,"");
  assert.match(g.$("#dialog").innerHTML,/浏览器直连/);
});

test("browser connection errors and a missing first lobby can be retried",()=>{
  for(const connected of [true,false]) {
    const g=webRoom(false);
    g.$("#peerIn").value="NF10.O.test";
    g.action("submitCode");
    if(connected){
      g.lanEvent("answer","NF10.A.test");
      g.lanEvent("connected","");
      g.frame(8000);
      assert.match(g.$("#reason").textContent,/超时/);
    }else{
      g.lanEvent("error","邀请码或回执无效，请双方重新创建连接。");
      assert.match(g.$("#reason").textContent,/邀请码/);
    }
    assert.equal(g.calls.at(-1),"close");
    g.action("join");
    assert.equal(g.$("#peerIn").disabled,false);
  }
});

test("a browser send failure can close a room during ready or combat",()=>{
  for(const combat of [false,true]){
    const h=webRoom(true);
    h.lanEvent("connected","");
    h.receive({type:"ready",ready:true});
    if(combat)h.action("ready");
    h.WebPeer.send=()=>h.lanEvent("closed","传输拥堵，请重新连接");
    if(combat)h.frame(100);
    else h.action("ready");
    assert.equal(h.$("#match").hidden,true);
    assert.match(h.$("#reason").textContent,/传输拥堵/);
  }
});

test("native IP room takes priority over WebPeer and a missing bridge suggests the standalone HTML",()=>{
  const g=desktop(new Map(),{WebPeer:{desktop:true},Room:{desktop:true,close(){}}});
  g.click({action:"lan"});
  g.click({action:"join"});
  assert.match(g.$("#dialog").innerHTML,/房主的局域网地址/);
  const missing=desktop();
  missing.click({action:"lan"});
  assert.match(missing.$("#dialog").innerHTML,/独立 HTML/);
});

test("keyboard pointer can ready and unready in the LAN lobby before battle controls activate",()=>{
  const g=desktop(), room=g.hostRoom();
  g.tap("F3");
  g.hit(g.button({action:"ready"}));
  g.tap("Enter");
  assert.deepEqual(room.sent.at(-1),{type:"lobby",ready:[true,false]});
  g.tap("Enter");
  assert.deepEqual(room.sent.at(-1),{type:"lobby",ready:[false,false]});
  g.tap("Digit1");
  g.tap("KeyA");
  assert.equal(g.$("#match").hidden,true);
  assert.deepEqual(g.orders,[]);
  room.receive({type:"ready",ready:true});
  g.tap("Enter");
  assert.equal(g.$("#match").hidden,false);
  assert.equal(room.sent.at(-1).type,"state");
  assert.equal(room.sent.at(-1).s.time,0);
});

test("keyboard pointer opens a game from the menu and pans independently of the cursor",()=>{
  const g=desktop();
  assert.equal(g.toggle.hidden,false);
  assert.equal(g.toggle.dataset.hotkey,"F3");
  assert.equal(g.$("#keyCursor").hidden,true);
  g.tap("F3");
  assert.equal(g.toggle.getAttribute("aria-pressed"),"true");
  assert.deepEqual(g.point(),[500,250]);
  g.hit(g.button({action:"solo"}));
  g.press("Enter");
  assert.equal(g.state,undefined);
  assert.equal(g.$("#keyCursor").dataset.button,"left");
  g.lift("Enter");
  assert.equal(g.$("#match").hidden,false);
  g.hit(g.$("#field"));
  g.tap("ArrowRight");
  assert.deepEqual(g.point(),[505,250]);
  g.tap("BracketRight");
  g.tap("BracketLeft");
  assert.deepEqual(g.panning,[-100,100]);
  g.tap("F3");
  assert.equal(g.$("#keyCursor").hidden,true);
  g.press("ArrowRight");
  g.frame(120);
  assert.ok(g.panning.at(-1)<0 && g.panning.at(-1)>-100);
  g.lift("ArrowRight");
  const count=g.panning.length;
  g.frame(100);
  assert.equal(g.panning.length,count);
});

test("held direction keys move diagonally, clamp at the viewport and release cleanly",()=>{
  const g=desktop();
  g.click({action:"keyMouse"});
  g.press("ArrowLeft",{shiftKey:true});g.press("ArrowDown",{shiftKey:true});
  g.frame(100);
  const [x,y]=g.point();
  assert.ok(x<480 && y>270);
  assert.equal(Math.round(500-x),Math.round(y-250));
  for(let i=0;i<20;i++)g.frame(50);
  assert.deepEqual(g.point(),[0,499]);
  g.lift("ArrowLeft");g.lift("ArrowDown");
  g.tap("ArrowRight",{ctrlKey:true});
  g.tap("ArrowUp",{ctrlKey:true});
  assert.deepEqual(g.point(),[1,498]);
  g.press("ArrowRight");g.events.blur();g.frame(100);
  assert.deepEqual(g.point(),[6,498]);
  g.events.pointermove({type:"pointermove",isTrusted:true,movementX:1});
  assert.equal(g.$("#keyCursor").hidden,true);
});

test("keyboard drag boxes, Ctrl-selects and releases right click exactly once",()=>{
  const g=desktop();
  const troops=g.start().units.filter(u=>!u.side);
  const tank=troops.find(u=>u.id==="tank").uid;
  const rifle=troops.find(u=>u.id==="rifle").uid;
  g.tap("F3");
  const to=x=>{
    const dx=x-g.point()[0];
    for(let i=0;i<Math.abs(dx)/5;i++)g.tap(dx<0?"ArrowLeft":"ArrowRight");
  };
  to(tank*10-5);
  g.press("Enter");to(tank*10+5);g.lift("Enter");
  assert.equal(g.$("#squad").hidden,false);
  to(rifle*10);g.tap("Enter",{ctrlKey:true});
  to(tank*10);g.press("Enter",{ctrlKey:true});g.lift("Enter");
  g.press("Backslash");to(165);g.lift("Backslash");
  assert.equal(g.panning.reduce((a,b)=>a+b,0),165-tank*10);
  assert.equal(g.orders.length,0);
  to(350);g.press("Backslash");g.press("Backslash",{repeat:true});g.lift("Backslash");
  assert.deepEqual(g.orders,[{type:"move",ids:[rifle],position:350}]);
});

test("virtual purchase, long press, placement, focus loss and targeted skill use the actual pointer handlers",()=>{
  const g=desktop();
  const team=g.start().teams[0];
  g.tap("F3");
  const card=id=>g.$("#cards").children.find(b=>b.dataset.id===id);
  const wall=card("wall");
  g.hit(wall);
  g.press("Enter");g.frame(400);
  assert.equal(g.$("#info").hidden,false);
  g.lift("Enter");
  assert.equal(g.orders.length,0);
  g.press("Enter");
  g.hit(g.$("#field"));
  g.tap("ArrowUp",{shiftKey:true});
  assert.equal(g.$("#placement").hidden,false);
  g.events.blur();g.lift("Enter");
  assert.equal(g.$("#placement").hidden,true);
  assert.equal(g.orders.length,0);
  g.hit(wall);g.tap("Enter");
  g.hit(g.$("#field"));g.tap("Backslash");
  assert.equal(g.$("#placement").hidden,true);
  g.hit(wall);g.press("Enter");g.hit(g.$("#field"));
  g.tap("ArrowUp",{shiftKey:true});g.lift("Enter");
  assert.deepEqual(g.orders,[{type:"buy",id:"wall",position:500}]);
  team.energy=100;
  g.offset(g.Sim.front(g.state,0)-500);
  g.tap("KeyG");
  const shield=g.$("#spells").children.find(b=>b.dataset.spell==="shield");
  g.hit(shield);g.press("Enter");g.hit(g.$("#field"));g.tap("ArrowRight");
  g.lift("Enter");
  assert.equal(team.energy,35);
  assert.deepEqual(g.orders.at(-1),{type:"skill",id:"shield",position:g.Sim.front(g.state,0)+5});
  g.hit(card("mine"));g.press("Enter");
  g.events.pointerdown({isTrusted:true,type:"pointerdown"});g.lift("Enter");
  assert.equal(g.orders.length,2);
  assert.equal(g.$("#keyCursor").hidden,true);
});

test("keyboard mouse scrolls the hovered list and supports custom chords without overwriting prior settings",()=>{
  const bad=desktop(new Map([["nightfront.keys.v1",JSON.stringify({keyMouse:["KeyK"],"pointer.left":{}})]]));
  assert.equal(bad.toggle.dataset.hotkey,"F3");
  bad.tap("F3");bad.tap("ArrowLeft");
  assert.deepEqual(bad.point(),[495,250]);
  const storage=new Map([["nightfront.keys.v1",JSON.stringify({attack:"F3",sell:"Enter"})]]);
  const g=desktop(storage);
  assert.equal(g.toggle.dataset.hotkey,"Shift+F3");
  g.tap("F1");g.click({keypage:"5"});
  assert.match(g.$("#keyRows").innerHTML,/data-bind="pointer.secondary"/);
  assert.match(g.$("#keyRows").innerHTML,/Numpad0/);
  g.tap("F3",{shiftKey:true});
  const list=g.$("#keyRows");
  Object.assign(list,{scrollHeight:840,clientHeight:200,scrollTop:0});
  list.style.overflowY="auto";g.hit(list);g.tap("PageDown");
  assert.equal(list.scrollTop,140);
  g.click({bind:"pointer.primary"});
  g.tap("F3");
  assert.match(g.$("#keyHelp").textContent,/此键已用于/);
  g.tap("KeyU",{shiftKey:true});
  g.click({bind:"pointer.down"});g.tap("Numpad2");
  const next=desktop(storage);
  next.tap("F3",{shiftKey:true});next.hit(next.button({action:"solo"}));
  next.press("KeyU",{shiftKey:true});next.lift("KeyU");
  assert.equal(next.$("#match").hidden,false);
  next.tap("Numpad2");
  assert.deepEqual(next.point(),[500,255]);
  next.tap("F3");
  assert.equal(next.orders[0].type,"attack");
});

test("F2 opens solo settings from home or play without shadowing old bindings", () => {
  const g=desktop();
  assert.ok(g.press("F2"));
  assert.match(g.$("#dialog").innerHTML,/无限金币/);
  g.press("Escape");g.start();
  assert.ok(g.press("F2"));
  assert.match(g.$("#dialog").innerHTML,/无冷却/);
  g.press("Escape");
  assert.match(g.$("#dialog").innerHTML,/战斗暂停/);
  const old=desktop(new Map([["nightfront.keys.v1",JSON.stringify({attack:"F2"})]]));
  old.start();old.press("F2");
  assert.equal(old.orders[0].type,"attack");
  assert.ok(old.press("F2",{shiftKey:true}));
  assert.match(old.$("#dialog").innerHTML,/无限金币/);
});

test("custom chords survive restart, reject conflicts and reset to the default card slot", () => {
  const storage = new Map(), chord = {ctrlKey: true, shiftKey: true};
  const settings = desktop(storage);
  assert.equal(settings.press("F1"), true);
  settings.click({keypage: "4"});
  assert.match(settings.$("#keyRows").innerHTML, /data-bind="buy.fighter"/);
  settings.click({bind: "buy.fighter"});
  settings.press("KeyF"); // Already bound to attack. Editing must stay active.
  assert.match(settings.$("#keyRows").innerHTML, /class="recording"/);
  settings.press("KeyJ", chord);

  const g = desktop(storage);
  g.start();
  assert.equal(g.press("KeyJ", {shiftKey: true}), false);
  g.press("KeyJ", {...chord, repeat: true});
  assert.equal(g.orders.length, 0);
  g.press("KeyJ", chord);
  assert.deepEqual(g.orders, [{type: "buy", id: "fighter"}]);
  g.press("KeyO");
  const fighter = g.$("#cards").children.find(b => b.dataset.id === "fighter");
  assert.equal(fighter.dataset.hotkey, "Ctrl+Shift+J");
  g.press("F1");
  g.click({resetkeys: "1"});
  assert.match(fighter.dataset.hotkey, /^[1-8]$/);
  const after = desktop(storage);
  after.start();
  assert.equal(after.press("KeyJ", chord), false);
});

test("number keys follow production and skill panels, never leaking through pause", () => {
  const g = desktop();
  const team = g.start().teams[0];
  g.press("KeyT");
  const first = g.$("#cards").children[0];
  assert.equal(first.dataset.id, "rifle");
  g.press("Digit1");
  assert.equal(team.queue[0].id, "rifle");
  team.energy = 100;
  g.press("KeyG");
  assert.equal(g.$("#skills").hidden, false);
  g.press("Digit2");
  assert.deepEqual(g.orders.at(-1), {type: "skill", id: "drop"});
  assert.equal(g.$("#skills").hidden, true);
  g.press("KeyP");
  g.press("Digit1");
  g.press("KeyF");
  assert.equal(g.orders.length, 2);
  g.press("KeyP");
  g.press("ArrowRight", {repeat: true});
  assert.deepEqual(g.panning, [-100]);
});

test("tutorial arrows turn pages and combat keys stay inactive", () => {
  const g = desktop();
  g.click({action: "tutorial"});
  const step = g.$(".lessonText h3");
  const first = step.textContent;
  g.press("ArrowRight");
  assert.notEqual(step.textContent, first);
  assert.equal(g.press("KeyK"), false);
  g.press("ArrowLeft");
  assert.equal(step.textContent, first);
  assert.equal(g.panning.length, 0);
});

test("infantry keeps earlier shortcuts and adds Psion on Shift+3",()=>{
  const g=desktop();
  g.start();
  g.press("KeyT");
  const cards=g.$("#cards").children;
  assert.equal(cards.length,13);
  assert.equal(cards[11].dataset.id,"engineer");
  assert.deepEqual(Array.from(cards.slice(8),b=>b.dataset.hotkey),["9","0","Shift+1","Shift+2","Shift+3"]);
  assert.equal(cards[12].dataset.id,"psychic");
  g.press("Digit3",{shiftKey:true});
  assert.equal(g.orders.at(-1).id,"psychic");
});

test("ground support follows the six guns and both defense tabs fit the number row",()=>{
  const g=desktop();
  g.start();
  for(const [key,ids] of [
    ["KeyW",["tower","flame","cannon","mortar","tesla","battery","frost","sonic","acid"]],
    ["KeyE",["missile","sam","laser","rail","flakTower","prism","antitank","jammer","harpoon","interceptor"]]
  ]){
    g.press(key);
    const cards=g.$("#cards").children;
    assert.deepEqual(Array.from(cards,b=>b.dataset.id),ids);
    assert.deepEqual(Array.from(cards,b=>b.dataset.hotkey),ids.map((_,i)=>String((i+1)%10)));
  }
});

function trainWing(g) {
  const s = g.start();
  assert.equal(g.$("#raid").disabled, true);
  g.press("KeyK");
  assert.equal(g.orders.length, 0);
  g.press("KeyO");
  for (const id of ["fighter", "bomber"]) {
    const card = g.$("#cards").children.find(b => b.dataset.id === id);
    g.press("Digit" + card.dataset.hotkey);
    assert.equal(s.teams[0].queue[0].id, id);
    g.Sim.step(s, g.Sim.catalog[id].time);
  }
  g.press("KeyE");
  assert.ok(g.$("#cards").children.some(b => b.dataset.id === "prism"));
  assert.equal(g.Sim.raidReady(s, 0).length, 2);
  assert.equal(Number(g.$("#raidCount").textContent), 2);
  return s;
}

test("the raid timing hint estimates the approach to the next known line and never launches a jet",()=>{
  for(const seconds of [15,2]){
    const g=desktop(),s=trainWing(g),sim=g.Sim;
    const target=sim.WIDTH-sim.LINES[0];
    const tank=s.units.find(u=>!u.side && u.id==="tank");
    const bomber=sim.raidReady(s,0).find(u=>u.id==="bomber");
    const flight=(target-bomber.x)/sim.catalog.bomber.speed;
    tank.x=target-sim.catalog.tank.range-(seconds+flight)*sim.catalog.tank.speed;
    g.press("KeyF");
    assert.equal(g.$("#raidState").textContent,seconds===2?"建议起飞":"待命");
    assert.equal(sim.raidReady(s,0).length,2);
  }
});

test("F sends the main army and K releases only standby fighters and bombers", () => {
  const g = desktop();
  const s = trainWing(g);
  const tank = s.units.find(u => !u.side && u.id === "tank");
  assert.equal(g.$("#raid").dataset.hotkey, "K");
  g.press("KeyF");
  assert.deepEqual(g.orders.at(-1), {type: "attack", wave: "main"});
  assert.equal(tank.holding, false);
  assert.equal(g.Sim.raidReady(s, 0).length, 2);
  assert.equal(g.$("#raid").disabled, false);
  g.press("KeyK");
  assert.deepEqual(g.orders.at(-1), {type: "attack", wave: "raid"});
  assert.equal(g.Sim.raidReady(s, 0).length, 0);
  assert.equal(g.$("#raid").disabled, true);
  assert.equal(g.$("#raidState").textContent,"等待护航");
  assert.equal(Number(g.$("#raidCount").textContent), 1);
  g.press("KeyK");
  assert.equal(g.orders.filter(o => o.wave === "raid").length, 1);
  // Bombers can wait briefly for the fighter escort to take the lead.
  g.Sim.step(s, 4.5);
  for (const id of ["fighter", "bomber"]) {
    const jet = s.units.find(u => !u.side && u.id === id);
    assert.equal(jet.holding, false);
    assert.ok(!jet.raidWait);
  }
});

test("existing K bindings keep priority and Shift+K can be remapped for raids", () => {
  const storage = new Map([["nightfront.keys.v1", JSON.stringify({"tab.inf": "KeyK"})]]);
  const g = desktop(storage);
  const s = trainWing(g);
  assert.equal(g.$("#raid").dataset.hotkey, "Shift+K");
  g.press("KeyK");
  assert.equal(g.$("#cards").children[0].dataset.id, "rifle");
  assert.equal(g.Sim.raidReady(s, 0).length, 2);
  g.press("KeyK", {shiftKey: true});
  assert.deepEqual(g.orders.at(-1), {type: "attack", wave: "raid"});
  assert.ok(s.units.find(u => !u.side && u.id === "tank").holding);
  g.press("F1");
  assert.match(g.$("#keyRows").innerHTML, /data-bind="raid"/);
  g.click({bind: "raid"});
  g.press("KeyR", {altKey: true});
  const after = desktop(storage);
  trainWing(after);
  assert.equal(after.$("#raid").dataset.hotkey, "Alt+R");
  assert.equal(after.press("KeyK", {shiftKey: true}), false);
  after.press("KeyR", {altKey: true});
  assert.deepEqual(after.orders.at(-1), {type: "attack", wave: "raid"});
});

test("left drag selects, Ctrl-click adds and removes, right drag pans without issuing orders", () => {
  const g = desktop();
  const troops = g.start().units.filter(u => !u.side);
  const tank = troops.find(u => u.id === "tank").uid;
  const rifle = troops.find(u => u.id === "rifle").uid;
  g.mouse(tank * 10 - 4, {end: tank * 10 + 4});
  assert.equal(g.$("#squad").hidden, false);
  g.mouse(rifle * 10, {ctrlKey: true});
  g.mouse(tank * 10, {ctrlKey: true});
  g.mouse(200, {button: 2, end: 250});
  assert.deepEqual(g.panning, [50]);
  assert.equal(g.orders.length, 0);
  g.mouse(350, {button: 2});
  assert.deepEqual(g.orders, [{type: "move", ids: [rifle], position: 350}]);
});
