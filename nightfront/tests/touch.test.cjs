const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const scripts = ["tactics.js", "sim.js", "game.js"].map(file =>
  new vm.Script(fs.readFileSync(path.join(__dirname, "../app/src/main/assets", file), "utf8"), { filename: file }));

// Run the real game handlers without a browser. Rendering and elapsed time are controlled
// here, but card generation, purchase checks, selection and game state belong to the game.
function battlefield(guest = false, { storage = new Map(), fresh = false } = {}) {
  const nodes = new Map(), drag = [], zoom = [];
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
      querySelector: $, getBoundingClientRect: () => ({ width: 100, height: 50 }),
      setPointerCapture() {}, setAttribute: (k, v) => attributes.set(k, v),
      getAttribute: k => attributes.get(k), insertAdjacentHTML() {},
      addEventListener(type, handler) { (handlers[type] ??= []).push(handler); },
      fire(e) {
        this["on" + e.type]?.(e);
        for (const fn of handlers[e.type] || []) fn(e);
      },
    };
  }
  const field = $("#field");
  const worldAt = x => x + offset;
  const pan = x => { offset = Math.max(0, Math.min(1700, x)); };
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
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) },
    requestAnimationFrame(fn) { frame = fn; }, setTimeout() {}, clearTimeout() {},
    Sfx: { play() {}, unlock() {}, enabled: () => false },
    Renderer: {
      icon() {}, frame(s, side, t, selected, plan, squad, preview) {
        state = s; view = { state, side, selected, plan, squad, preview };
      },
      drag(dx) { drag.push(dx); pan(offset - dx); }, center: x => pan(x - 500),
      magnify: x => zoom.push(x), worldAt, hitSite, pickBuildings,
      inBox(s, side, box) {
        const tank = s.units.find(u => u.side === side && u.id === "tank");
        return worldAt(box.x1) <= tank.x && worldAt(box.x2) >= tank.x && box.y1 < 220 && box.y2 > 220
          ? [tank.uid] : [];
      },
      pickUnit: () => null,
    },
  });
  game.window = game;
  for (const script of scripts) script.runInContext(game);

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
  let room;
  if (guest) room = joinFullMatch(game, action);
  else {
    action("solo");
    if (!fresh) {
      assert.equal(game.Sim.command(state, 0, { type: "buy", id: "wall", position: 350 }), "");
      game.Sim.step(state, game.Sim.catalog.wall.time);
    }
  }
  assert.equal($("#match").hidden, false, $("#reason").textContent);
  zoom.length = 0;
  const mine = $("#cards").children.find(b => b.dataset.id === "mine");
  const read = () => { frame(now += 17); return view; };
  return { $, drag, zoom, touch, action, field, mine, room, queue: state.teams[0].queue, back: game.goBack,
    read, worldAt, advance: seconds => game.Sim.step(state, seconds), difficulties: game.Sim.difficulties,
    troops: state.units.slice(0, 3), wall: state.units.find(u => u.id === "wall") };
}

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
  // Keep both armies still and span the map so playerView naturally includes all 162 entities.
  for (const team of host.teams) {
    team.cooldown = 999;
    for (let i = 0; i < 24; i++) {
      const squadId = host.nextUid;
      for (let j = 0; j < 3; j++) host.units.push({
        ...rifle, uid: host.nextUid++, squadId, side: team.side, x: 160 + (i * 3 + j) * 33,
        cooldown: 999, guard: true, holding: false,
      });
    }
    assert.equal(sim.armyCount(host, team.side), sim.MAX_ARMY);
  }
  sim.updateVision(host);
  assert.equal(sim.playerView(host, 1).units.length, 162);
  const sent = [], address = "192.168.4.1";
  const sync = () => game.lanEvent("message", JSON.stringify({ type: "state", s: sim.playerView(host, 1) }));
  game.Room = {
    close() {}, join(ip) { assert.equal(ip, address); },
    send(text) {
      const order = JSON.parse(text);
      sent.push(order);
      assert.equal(sim.command(host, 1, order), "");
    },
  };
  action("lan");
  action("join");
  for (const digit of address) action(null, digit);
  action("connect");
  game.lanEvent("connected", address);
  sync();
  return { sent, sync, complete() { sim.step(host, mine.time); sync(); },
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

test("all five difficulty buttons select the simulation profile and its hint before the first order", () => {
  const storage = new Map();
  const { $, read, touch, difficulties } = battlefield(false, { storage, fresh: true });
  const buttons = $("#difficulties").children;
  assert.deepEqual(buttons.map(b => b.textContent), ["简单", "中等", "困难", "精英", "噩梦"]);
  assert.equal($("#ready").hidden, false);
  assert.equal(read().state.difficulty, 1);
  assert.ok(buttons[1].classList.contains("active"));
  assert.equal($("#difficultyHint").textContent, difficulties[1].hint);
  const hints = new Set();
  for (let i = 0; i < buttons.length; i++) {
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

test("a LAN guest accepts 162 units, cancels inspection, then sells and rebuilds a mirrored mine", () => {
  const { $, action, touch, field, mine, room, read, back } = battlefield(true);
  const { state, side } = read();
  assert.equal(side, 1);
  assert.equal(state.units.length, 162);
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
  assert.equal(read().state.units.length, 162, "guest waits for host confirmation");
  room.sync();
  assert.equal(read().state.units.length, 161);
  touch(mine, [[120, 435]]);
  assert.equal(read().plan.position, slot);
  back();
  assert.equal(room.sent.length, 1);
  touch(mine, [[120, 435], point]);
  assert.deepEqual(room.sent[1], { type: "buy", id: "mine", position: slot });
  room.sync();
  assert.equal(read().state.teams[1].queue[0].position, slot);
  room.complete();
  const final = read().state;
  assert.equal(final.units.length, 162);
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
  field.touch(field.mine, [[120, 435], [339, 220]]);
  assert.equal(field.queue[0].position, 389);
  field.advance(field.queue[0].time);
  field.building = field.read().state.units.find(u => u.side === 0 && u.id === "mine");
  assert.ok(field.building);
  return field;
}

test("building drags snap close to the neighbour on either side and leave open positions alone", () => {
  for (const [drop, expected] of [[377,389],[395,389],[407,407],[324,311],[305,311],[350,null]]) {
    const { mine, touch, queue } = battlefield();
    touch(mine, [[120,435], [drop-50,220]]);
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
  const { $, touch, mine, field, drag, zoom, queue, read, wall, action, worldAt } = battlefield();
  touch(mine, [[120, 435]]);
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
  const { touch, mine, field, drag, queue, read } = battlefield();
  touch(mine, [[120, 435]]);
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
    const { $, touch, mine, field, drag, queue } = battlefield();
    if (direct) touch(mine, [[120, 435], [135, 395], [500, 260], [605, 220]]);
    else {
      touch(mine, [[120, 435]]);
      touch(field, [[605, 220]]);
    }
    assert.equal(queue.length, 1);
    assert.equal(queue[0].id, "mine");
    assert.equal(queue[0].position, 655);
    assert.equal($("#placement").hidden, true);
    assert.equal(drag.length, 0);
  });
}

test("pointer cancellation and Android back discard placement without a stale order", () => {
  const { $, touch, mine, field, queue, back } = battlefield();
  touch(mine, [[120, 435], [605, 220]], true);
  assert.equal($("#placement").hidden, true);
  touch(mine, [[120, 435]]);
  back();
  assert.equal($("#placement").hidden, true);
  touch(field, [[605, 220]]);
  assert.equal(queue.length, 0);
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
